package main

// Read-only update discovery. No remote code, arbitrary URL or command execution.
import (
 "encoding/json"
 "errors"
 "fmt"
 "io"
 "net/http"
 "os"
 "path/filepath"
 "regexp"
 "runtime"
 "strconv"
 "strings"
 "sync"
 "time"
)
const updateRepo="https://github.com/mbkurt06/clientora/releases"
const updateFeed="https://raw.githubusercontent.com/mbkurt06/clientora/profiles-updates/"
var updateVersionRE=regexp.MustCompile(`^[0-9]{1,6}\.[0-9]{1,6}\.[0-9]{1,6}$`)
type updateItem struct {Hash string `json:"hash,omitempty"`; Version string `json:"version,omitempty"`; URL string `json:"url,omitempty"`; Error string `json:"error,omitempty"`}
type panelProfileStatus struct {ClientID string `json:"clientId,omitempty"`; Marker string `json:"marker,omitempty"`; Main bool `json:"main,omitempty"`; Version string `json:"version,omitempty"`; RecordedVersion string `json:"recordedVersion,omitempty"`; PackageVersion string `json:"packageVersion,omitempty"`; Status string `json:"status"`; BackgroundUpdates *int `json:"backgroundUpdates,omitempty"`}
type panelInventory struct {Profiles []panelProfileStatus `json:"profiles"`; Versions map[string]int `json:"versions"`; Missing int `json:"missing"`; Unknown int `json:"unknown"`; Total int `json:"total"`}
type updateInfo struct {Manager updateItem `json:"manager"`; Panel updateItem `json:"panel"`; Helper updateItem `json:"helper"`; InstalledHelper string `json:"installedHelper"`; CanSelfUpdate bool `json:"canSelfUpdate"`; Panels panelInventory `json:"panels"`; LocalPanelInventory bool `json:"localPanelInventory"`}
func newerUpdate(a,b string)bool{
 if !updateVersionRE.MatchString(a){return false};if !updateVersionRE.MatchString(b){return true}
 x,y:=strings.Split(a,"."),strings.Split(b,".")
 for i:=0;i<3;i++{u,_:=strconv.Atoi(x[i]);v,_:=strconv.Atoi(y[i]);if u!=v{return u>v}}
 return false
}
func updateJSON(url string,target any)error{
 // Exact URLs only. Refuse redirects, credentials and arbitrary hosts.
 switch url{case updateFeed+"manager.json",updateFeed+"panel.json","https://api.github.com/repos/mbkurt06/clientora/releases?per_page=30":default:return errors.New("Invalid update URL")}
 client:=&http.Client{Timeout:12*time.Second,CheckRedirect:func(*http.Request,[]*http.Request)error{return errors.New("Update redirect refused")}}
 req,e:=http.NewRequest(http.MethodGet,url,nil);if e!=nil{return e}
 req.Header.Set("Accept","application/json");req.Header.Set("User-Agent","Clientora-Update-Status");req.Header.Set("Cache-Control","no-cache")
 res,e:=client.Do(req);if e!=nil{return e};defer res.Body.Close()
 if res.StatusCode!=200{return fmt.Errorf("HTTP %d",res.StatusCode)}
 raw,e:=io.ReadAll(io.LimitReader(res.Body,4*1024*1024+1));if e!=nil{return e};if len(raw)>4*1024*1024{return errors.New("Update response too large")}
 return json.Unmarshal(raw,target)
}
func addonUpdate(component,guid string)updateItem{
 var feed struct {Addons map[string]struct{Updates []struct{Version string `json:"version"`; Link string `json:"update_link"`; Hash string `json:"update_hash"`} `json:"updates"`} `json:"addons"`}
 if e:=updateJSON(updateFeed+component+".json",&feed);e!=nil{return updateItem{Error:e.Error()}}
 best:=updateItem{}
 for _,u:=range feed.Addons[guid].Updates{
  if !newerUpdate(u.Version,best.Version){continue}
  want:=updateRepo+"/download/profiles-"+component+"-v"+u.Version+"/Clientora-"+component+"-"+u.Version+".xpi"
  if u.Link!=want||!regexp.MustCompile(`^sha256:[a-f0-9]{64}$`).MatchString(u.Hash){continue}
  best=updateItem{Version:u.Version,URL:want,Hash:u.Hash}
 }
 if best.Version==""{best.Error="No verified update record"};return best
}
func helperUpdateInfo()updateItem{
 var releases []struct {Tag string `json:"tag_name"`; Draft bool `json:"draft"`; Assets []struct{Name string `json:"name"`; URL string `json:"browser_download_url"`; State string `json:"state"`} `json:"assets"`}
 if e:=updateJSON("https://api.github.com/repos/mbkurt06/clientora/releases?per_page=30",&releases);e!=nil{return updateItem{Error:e.Error()}}
 platform:="";switch runtime.GOOS{case "darwin":platform="macOS";case "windows":platform="Windows";default:return updateItem{Error:"Unsupported platform"}}
 best:=updateItem{}
 for _,r:=range releases{
  v:=strings.TrimPrefix(r.Tag,"profiles-helper-v");if r.Draft||v==r.Tag||!newerUpdate(v,best.Version){continue}
  name:="Clientora-Helper-"+platform+"-"+v+".zip";want:=updateRepo+"/download/"+r.Tag+"/"+name
  for _,a:=range r.Assets{if a.Name==name&&a.URL==want&&a.State=="uploaded"{best=updateItem{Version:v,URL:want};break}}
 }
 if best.Version==""{best.Error="No Helper release found"};return best
}
func realDirectory(path string)bool{st,e:=os.Lstat(path);return e==nil&&st.IsDir()&&st.Mode()&os.ModeSymlink==0}
// Read the actual installed package only within the owned profile. The shared
// SignedPanel staging package is deliberately NOT evidence of installation.
func installedPanelPackage(dir string)string{
 ext:=filepath.Join(dir,"extensions");if !realDirectory(ext){return ""}
 actual,e:=filepath.EvalSymlinks(ext);if e!=nil||!samePath(actual,ext){return ""}
 file:=filepath.Join(ext,viewerID+".xpi");st,e:=os.Lstat(file)
 if e!=nil||!st.Mode().IsRegular()||st.Size()>panelMaxBytes{return ""}
 v,e:=viewerXPI(file);if e!=nil||!updateVersionRE.MatchString(v){return ""};return v
}
func inspectPanel(dir string,p *panelInventory,detail panelProfileStatus){
 p.Total++
 detail.Status="unknown"
 detail.PackageVersion=installedPanelPackage(dir)
 detail.Version=detail.PackageVersion
 if detail.PackageVersion!=""{detail.Status="pending"}
 // Summaries use the installed package version if available, but a mismatch
 // never claims that Firefox has activated that version.
 defer func(){
  switch detail.Status{
  case "active":p.Versions[detail.Version]++
  case "pending":p.Versions[detail.Version]++;p.Unknown++
  case "missing","disabled":p.Missing++
  default:p.Unknown++
  }
  p.Profiles=append(p.Profiles,detail)
 }()
 file:=filepath.Join(dir,"extensions.json");st,e:=os.Lstat(file)
 if e!=nil||!st.Mode().IsRegular()||st.Size()>16*1024*1024{return}
 f,e:=os.Open(file);if e!=nil{return};defer f.Close()
 var db struct{Addons []struct{ID string `json:"id"`; Version string `json:"version"`; Active bool `json:"active"`; ApplyBackgroundUpdates *int `json:"applyBackgroundUpdates"`} `json:"addons"`}
 if e=json.NewDecoder(io.LimitReader(f,16*1024*1024)).Decode(&db);e!=nil||db.Addons==nil{return}
 found:=false
 for _,a:=range db.Addons{if a.ID==viewerID{
  if found{detail.Status="unknown";return};found=true
  detail.BackgroundUpdates=a.ApplyBackgroundUpdates
  if updateVersionRE.MatchString(a.Version){detail.RecordedVersion=a.Version}
  if detail.PackageVersion==""{detail.Version=detail.RecordedVersion}
  if detail.PackageVersion!=""&&detail.RecordedVersion!=detail.PackageVersion{detail.Status="pending";continue}
  if a.Active&&detail.Version!=""{detail.Status="active"}else if !a.Active{detail.Status="disabled"}
 }}
 if !found{if detail.PackageVersion!=""{detail.Status="pending"}else{detail.Status="missing"}}
}
func installedPanels(base string)panelInventory{
 p:=panelInventory{Versions:map[string]int{},Profiles:[]panelProfileStatus{}}
 // Only Clientora-owned directory tree; never enumerate personal Firefox profiles.
 if !realDirectory(base){return p}
 canonical,e:=filepath.EvalSymlinks(base);if e!=nil{return p};base=canonical
 main:=filepath.Join(base,"MainProfile");if realDirectory(main){inspectPanel(main,&p,panelProfileStatus{Main:true})}
 root:=filepath.Join(base,"BrowserProfiles");if !realDirectory(root){return p}
 markers,_:=os.ReadDir(root)
 for _,m:=range markers{path:=filepath.Join(root,m.Name());if !markerRE.MatchString(m.Name())||!realDirectory(path){continue}
  clients,_:=os.ReadDir(path)
  for _,c:=range clients{dir:=filepath.Join(path,c.Name());if markerRE.MatchString(c.Name())&&realDirectory(dir){if p.Total>=1000{return p};inspectPanel(dir,&p,panelProfileStatus{Marker:m.Name(),ClientID:c.Name()})}}
 }
 return p
}
func updateStatus()(json.RawMessage,error){
 out:=updateInfo{InstalledHelper:helperVersion,CanSelfUpdate:helperUpdateEnabled(),Panels:installedPanels(filepath.Dir(appDir())),LocalPanelInventory:true}
 var wg sync.WaitGroup;wg.Add(3)
 go func(){defer wg.Done();out.Manager=addonUpdate("manager",firefoxID)}()
 go func(){defer wg.Done();out.Panel=addonUpdate("panel",viewerID)}()
 go func(){defer wg.Done();out.Helper=helperUpdateInfo()}()
 wg.Wait();return jsonResult(out)
}
