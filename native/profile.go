package main

import (
 "errors"
 "fmt"
 "time"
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
  if part==strings.ToLower(clientID){
   if _,e=os.Lstat(filepath.Join(root,".delete-"+part));e==nil{return "",errors.New("profileDeletePending")}else if !os.IsNotExist(e){return "",e}
  }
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

func firefoxExecutable()(string,error){
 if runtime.GOOS=="darwin"{
  home,e:=os.UserHomeDir();if e!=nil{return "",e}
  for _,base:=range []string{"/Applications",filepath.Join(home,"Applications")}{p:=filepath.Join(base,"Firefox.app","Contents","MacOS","firefox");if st,e:=os.Stat(p);e==nil&&st.Mode().IsRegular(){return p,nil}}
  return "",errors.New("Mozilla Firefox wurde nicht gefunden")
 }
 if runtime.GOOS!="windows"{return "",errors.New("Clientora Profiles unterstützt Windows und macOS")}
 for _,key:=range []string{"ProgramFiles","ProgramFiles(x86)","LOCALAPPDATA"}{if base:=os.Getenv(key);base!=""{for _,p:=range []string{filepath.Join(base,"Mozilla Firefox","firefox.exe"),filepath.Join(base,"Programs","Mozilla Firefox","firefox.exe")}{if st,e:=os.Stat(p);e==nil&&st.Mode().IsRegular(){return p,nil}}}}
 return "",errors.New("Mozilla Firefox wurde nicht gefunden")
}
func firefoxProfileArgs(dir string,urls []string)([]string,error){return firefoxWindowArgs(dir,urls,true)}
// Firefox remote dispatch is local IPC, keyed by the exact canonical profile
// directory. Never use an unqualified -new-window, which can target another customer.
func firefoxWindowArgs(dir string,urls []string,newInstance bool)([]string,error){
 if !filepath.IsAbs(dir){return nil,errors.New("Profilpfad muss absolut sein")}
 safe,e:=profileURLs(urls);if e!=nil{return nil,e}
 args:=[]string{"-profile",dir};if newInstance{args=append([]string{"-new-instance"},args...)}
 if len(safe)==0{return append(args,"-new-window","about:newtab"),nil}
 args=append(args,"-new-window",safe[0]);for _,u:=range safe[1:]{args=append(args,"-new-tab",u)}
 return args,nil
}
func openProfile(c config,q request)error{
 if c.Origin!=firefoxID||!markerRE.MatchString(q.ClientID)||len(q.Parts)!=2{return errors.New("Ungültiger Kunde")}
 check:=q;check.Action="openFolder";if _,e:=resolve(c,check);e!=nil{return e}
 exe,e:=firefoxExecutable();if e!=nil{return e}
 dir,e:=profileDir(filepath.Dir(appDir()),q.Marker,q.ClientID);if e!=nil{return e}
 locked:=profileLockActive(dir)
 if locked&&runtime.GOOS!="darwin"{return errors.New("Firefox-Profil bereits geöffnet. Kundenpanel verbinden oder vorhandenes Fenster verwenden.")}
 args,e:=firefoxWindowArgs(dir,q.URLs,runtime.GOOS!="darwin");if e!=nil{return e}
 if !locked{if e=initializeCustomerToolbar(dir);e!=nil{return e}}
 // Firefox owns the profile lock. Never delete or bypass it.
 // A fresh process must not inherit Firefox restart/profile or another
 // customer's launch ticket from its parent.
 cmd:=exec.Command(exe,args...);cmd.Stdin=nil;cmd.Stdout=nil;cmd.Stderr=nil
 var ticket launchTicket
 if !locked{var err error;ticket,err=prepareLaunchTicket(c,q);if err!=nil{return err}}
 cmd.Env=profileLaunchEnv(os.Environ(),ticket.Nonce)
 // Refuse deletion while a new Firefox process is still acquiring its lock.
 h,e:=checkedHub(c,q);if e!=nil{return e}
 if e=privateWrite(filepath.Join(h,"launch-started"),[]byte("starting"));e!=nil{return e}
 if e=cmd.Start();e!=nil{_ = os.Remove(filepath.Join(h,"launch-started"));return e}
 if ticket.Nonce!=""{ticket.PID=cmd.Process.Pid;_ = saveLaunchTicket(ticket)}
 // Observe early failures instead of silently reporting a successful Start().
 done:=make(chan error,1);go func(){done<-cmd.Wait()}()
 wait:=1500*time.Millisecond
 if locked&&runtime.GOOS=="darwin"{wait=8*time.Second}
 select{
 case e:=<-done:
  if e!=nil{return fmt.Errorf("Firefox konnte das Kundenfenster nicht öffnen: %w",e)}
  return nil
 case <-time.After(wait):
  if locked&&runtime.GOOS=="darwin"&&profileLockActive(dir){return errors.New("Firefox hat den Fensterbefehl noch nicht bestätigt. Bitte prüfen, ob das Kundenfenster sichtbar ist.")}
  return nil
 }
}

func profileLaunchEnv(env []string,nonce string)[]string{
 out:=[]string{}
 for _,line:=range env{
  key:=strings.ToUpper(strings.SplitN(line,"=",2)[0])
  if strings.HasPrefix(key,"XRE_")||strings.HasPrefix(key,"MOZ_CRASHREPORTER_")||key=="MOZ_APP_SILENT_START"||key=="MOZ_LAUNCHED_CHILD"||key=="MOZ_NO_REMOTE"||key=="MOZ_NEW_INSTANCE"||key=="CLIENTORA_LAUNCH_TICKET"{continue}
  out=append(out,line)
 }
 if nonce!=""{out=append(out,"CLIENTORA_LAUNCH_TICKET="+nonce)}
 return out
}
