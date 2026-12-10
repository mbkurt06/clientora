package main
import("crypto/sha256";"encoding/hex";"encoding/json";"errors";"fmt";"io";"net/http";"net/url";"os";"path/filepath";"runtime";"strings";"time")

type panelUpdateResult struct {
 Version string `json:"version"`
 PolicyApprovalRequired bool `json:"policyApprovalRequired"`
 RestartRequired bool `json:"restartRequired"`
}
const panelMaxBytes int64=16*1024*1024
func panelFileURL(path string)string{
 p:=filepath.ToSlash(path)
 if runtime.GOOS=="windows"{p="/"+p}
 return (&url.URL{Scheme:"file",Path:p}).String()
}
func knownPanelPolicyURL(raw,localDir string)bool{
 if raw==updateFeed+"panel.xpi"{return true}
 const prefix=updateRepo+"/download/profiles-panel-v"
 if strings.HasPrefix(raw,prefix){
  v:=strings.SplitN(strings.TrimPrefix(raw,prefix),"/",2)[0]
  return updateVersionRE.MatchString(v)&&raw==prefix+v+"/Clientora-panel-"+v+".xpi"
 }
 u,e:=url.Parse(raw);if e!=nil||u.Scheme!="file"||u.Host!=""||u.User!=nil||u.RawQuery!=""||u.Fragment!=""{return false}
 p:=u.Path;if runtime.GOOS=="windows"{p=strings.TrimPrefix(p,"/")}
 p=filepath.FromSlash(p)
 return filepath.IsAbs(p)&&samePath(filepath.Dir(p),localDir)&&strings.HasSuffix(strings.ToLower(filepath.Base(p)),".xpi")&&safePart(filepath.Base(p))
}
func checkPanelPolicy(raw []byte,localDir string)(string,error){
 var m map[string]map[string]any
 if json.Unmarshal(raw,&m)!=nil||len(m)!=1{return "",errors.New("Andere Firefox-Erweiterungsrichtlinie vorhanden; keine Änderungen vorgenommen.")}
 p,ok:=m[viewerID];if !ok||p["installation_mode"]!="normal_installed"{return "",errors.New("Unbekannte Firefox-Erweiterungsrichtlinie")}
 for k,v:=range p{if k!="installation_mode"&&k!="install_url"&&!(k=="updates_disabled"&&v==false){return "",errors.New("Benutzerdefinierte Firefox-Richtlinie; keine Änderungen vorgenommen")}}
 u,ok:=p["install_url"].(string);if !ok||!knownPanelPolicyURL(u,localDir){return "",errors.New("Unbekannte Panel-Installationsquelle")}
 return u,nil
}
func panelDownload(item updateItem)([]byte,error){
 want:=updateRepo+"/download/profiles-panel-v"+item.Version+"/Clientora-panel-"+item.Version+".xpi"
 if !updateVersionRE.MatchString(item.Version)||item.URL!=want||!strings.HasPrefix(item.Hash,"sha256:"){return nil,errors.New("Ungültiges Panel-Update")}
 client:=&http.Client{Timeout:45*time.Second,CheckRedirect:func(r *http.Request,via []*http.Request)error{
 h:=r.URL.Hostname();if len(via)>4||r.URL.Scheme!="https"||r.URL.User!=nil||r.URL.Port()!=""||!(h=="github.com"||h=="release-assets.githubusercontent.com"||h=="objects.githubusercontent.com"||h=="github-releases.githubusercontent.com"){return errors.New("Ungültige Weiterleitung")};return nil}}
 req,e:=http.NewRequest(http.MethodGet,want,nil);if e!=nil{return nil,e};req.Header.Set("User-Agent","Clientora-Panel-Updater")
 resp,e:=client.Do(req);if e!=nil{return nil,e};defer resp.Body.Close()
 if resp.StatusCode!=200{return nil,fmt.Errorf("Panel HTTP %d",resp.StatusCode)}
 raw,e:=io.ReadAll(io.LimitReader(resp.Body,panelMaxBytes+1));if e!=nil{return nil,e}
 if int64(len(raw))>panelMaxBytes{return nil,errors.New("Panel-Datei zu groß")}
 if e=verifyPanelHash(raw,item.Hash);e!=nil{return nil,e};return raw,nil
}
func verifyPanelHash(raw []byte,hash string)error{
 sum:=sha256.Sum256(raw);if "sha256:"+hex.EncodeToString(sum[:])!=hash{return errors.New("Panel-Prüfsumme stimmt nicht überein")};return nil
}
func preparePanelUpdate(want string)(json.RawMessage,error){
 if !updateVersionRE.MatchString(want){return nil,errors.New("Ungültige Version")}
 dir:=filepath.Join(appDir(),"SignedPanel")
 if e:=os.MkdirAll(dir,0700);e!=nil{return nil,e}
 actual,e:=filepath.EvalSymlinks(dir);if e!=nil||!samePath(actual,dir){return nil,errors.New("Ungültiger Panel-Ordner")}
 lock:=filepath.Join(dir,".panel-update-lock");if e=os.Mkdir(lock,0700);e!=nil{return nil,errors.New("Panel-Update läuft bereits")};defer os.Remove(lock)
 item:=addonUpdate("panel",viewerID);if item.Version!=want{return nil,errors.New("Panel-Version geändert oder Update nicht verfügbar; erneut prüfen")}
 for _,p:=range installedPanels(filepath.Dir(appDir())).Profiles{if newerUpdate(p.Version,want)||newerUpdate(p.RecordedVersion,want)||newerUpdate(p.PackageVersion,want){return nil,errors.New("Neueres Panel vorhanden; kein Downgrade")}}
 target:=filepath.Join(dir,"Clientora-panel.xpi")
 if st,e:=os.Lstat(target);e==nil{if !st.Mode().IsRegular(){return nil,errors.New("Ungültiger Panel-Dateipfad")};v,e:=viewerXPI(target);if e!=nil||newerUpdate(v,want){return nil,errors.New("Vorhandenes Panel kann nicht sicher aktualisiert werden")}}else if !os.IsNotExist(e){return nil,e}
 raw,e:=panelDownload(item);if e!=nil{return nil,e}
 f,e:=os.CreateTemp(dir,".panel-*.xpi");if e!=nil{return nil,e};tmp:=f.Name();defer os.Remove(tmp)
 _,e=f.Write(raw);ce:=f.Close();if e!=nil{return nil,e};if ce!=nil{return nil,ce}
 v,e:=viewerXPI(tmp);if e!=nil||v!=want{return nil,errors.New("Panel-ID, Version oder Signaturformat ungültig")}
 // Firefox, not Helper, verifies the Mozilla signature and performs installation.
 // Only replace the shared package, never individual profile files or locks.
 // Policy preflight must succeed before staging the package.
 current,e:=readManagedPanelPolicy(dir);if e!=nil{return nil,e}
 if e=privateWrite(target,raw);e!=nil{return nil,e}
 approval:=false
 if current!=panelFileURL(target){approval,e=activateManagedPanelPolicy(target,current);if e!=nil{return nil,e}}
 return jsonResult(panelUpdateResult{Version:want,PolicyApprovalRequired:approval,RestartRequired:true})
}
