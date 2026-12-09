package main

import (
 "errors"
 "encoding/json"
 "net/url"
 "os"
 "os/exec"
 "path/filepath"
 "runtime"
 "strings"
)

// No profile from the normal browser is copied. Profile directories live in
// the local application directory, not in the customer documents/cloud folder.
func profileDir(base, marker, clientID string) (string,error) {
 if !markerRE.MatchString(marker)||!markerRE.MatchString(clientID){return "",errors.New("Ungültige Profilkennung")}
 root,e:=filepath.Abs(base);if e!=nil{return "",e}
 if e=os.MkdirAll(root,0700);e!=nil{return "",e}
 root,e=filepath.EvalSymlinks(root);if e!=nil{return "",e}
 for _,part:=range []string{"BrowserProfiles",strings.ToLower(marker),strings.ToLower(clientID)}{
  p:=filepath.Join(root,part)
  if e=os.Mkdir(p,0700);e!=nil&&!os.IsExist(e){return "",e}
  info,e:=os.Lstat(p);if e!=nil{return "",e}
  if !info.IsDir()||info.Mode()&os.ModeSymlink!=0{return "",errors.New("Profilordner ist keine lokale Verzeichnisstruktur")}
  resolved,e:=filepath.EvalSymlinks(p);if e!=nil||!samePath(resolved,p){return "",errors.New("Profilordner darf keine Verknüpfung sein")}
  root=p
 }
 return root,nil
}

func profileURLs(values []string)([]string,error){
 if len(values)>200{return nil,errors.New("Zu viele Webseiten (maximal 200)")}
 seen:=map[string]bool{};out:=[]string{}
 for _,raw:=range values{
  if len(raw)>8192||strings.ContainsAny(raw,"\r\n\x00"){return nil,errors.New("Ungültige Webseite")}
  u,e:=url.Parse(raw);if e!=nil||u.Hostname()==""||u.User!=nil||(u.Scheme!="https"&&u.Scheme!="http")||u.Opaque!=""{return nil,errors.New("Nur HTTP(S)-Webseiten ohne Zugangsdaten erlaubt")}
  if !seen[raw]{out=append(out,raw);seen[raw]=true}
 }
 return out,nil
}

func chromeExecutable()(string,error){
 var paths []string
 switch runtime.GOOS{
 case "darwin":
  home,_:=os.UserHomeDir()
  paths=[]string{"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",filepath.Join(home,"Applications","Google Chrome.app","Contents","MacOS","Google Chrome")}
 case "windows":
  for _,key:=range []string{"ProgramFiles","ProgramFiles(x86)","LOCALAPPDATA"}{if p:=os.Getenv(key);p!=""{paths=append(paths,filepath.Join(p,"Google","Chrome","Application","chrome.exe"))}}
 case "linux":
  for _,name:=range []string{"google-chrome","google-chrome-stable"}{if p,e:=exec.LookPath(name);e==nil{paths=append(paths,p)}}
 }
 for _,p:=range paths{if info,e:=os.Stat(p);e==nil&&info.Mode().IsRegular(){return p,nil}}
 return "",errors.New("Google Chrome wurde nicht gefunden")
}

func firefoxExecutable()(string,error){
 if runtime.GOOS!="windows"{return "",errors.New("Clientora Profiles unterstützt nur Windows")}
 for _,key:=range []string{"ProgramFiles","ProgramFiles(x86)","LOCALAPPDATA"}{if base:=os.Getenv(key);base!=""{for _,p:=range []string{filepath.Join(base,"Mozilla Firefox","firefox.exe"),filepath.Join(base,"Programs","Mozilla Firefox","firefox.exe")}{if st,e:=os.Stat(p);e==nil&&st.Mode().IsRegular(){return p,nil}}}}
 return "",errors.New("Mozilla Firefox wurde nicht gefunden")
}
func firefoxProfileArgs(dir string,urls []string)([]string,error){
 if !filepath.IsAbs(dir){return nil,errors.New("Profilpfad muss absolut sein")}
 safe,e:=profileURLs(urls);if e!=nil{return nil,e}
 args:=[]string{"-no-remote","-profile",dir}
 if len(safe)==0{return append(args,"-url","about:blank"),nil}
 for _,u:=range safe{args=append(args,"-url",u)}
 return args,nil
}
func openProfile(c config,q request)error{
 if c.Origin!=firefoxID||!markerRE.MatchString(q.ClientID)||len(q.Parts)!=2{return errors.New("Ungültiger Kunde")}
 check:=q;check.Action="openFolder";if _,e:=resolve(c,check);e!=nil{return e}
 exe,e:=firefoxExecutable();if e!=nil{return e}
 dir,e:=profileDir(filepath.Dir(appDir()),q.Marker,q.ClientID);if e!=nil{return e}
 if profileLockActive(dir){return errors.New("Firefox-Profil bereits geöffnet. Kundenpanel verbinden oder vorhandenes Fenster verwenden.")}
 args,e:=firefoxProfileArgs(dir,q.URLs);if e!=nil{return e}
 // Firefox owns the profile lock. Never delete or bypass it.
 cmd:=exec.Command(exe,args...);cmd.Stdin=nil;cmd.Stdout=nil;cmd.Stderr=nil
 if e=cmd.Start();e!=nil{return e};return cmd.Process.Release()
}
func registerProfileHost(dir,origin,helper string)error{
 if !strings.HasPrefix(origin,"chrome-extension://")||!idRE.MatchString(strings.TrimSuffix(strings.TrimPrefix(origin,"chrome-extension://"),"/"))||!filepath.IsAbs(helper){return errors.New("Ungültiger Helper")}
 md:=filepath.Join(dir,"NativeMessagingHosts");if e:=os.Mkdir(md,0700);e!=nil&&!os.IsExist(e){return e}
 info,e:=os.Lstat(md);if e!=nil||!info.IsDir()||info.Mode()&os.ModeSymlink!=0{return errors.New("Ungültiger Manifest-Ordner")}
 raw,e:=json.Marshal(map[string]any{"name":hostName,"description":"Clientora local customer bridge","path":helper,"type":"stdio","allowed_origins":[]string{origin}});if e!=nil{return e}
 return privateWrite(filepath.Join(md,hostName+".json"),raw)
}
