package main

import(
 "encoding/xml"
 "bytes"
 "encoding/json"
 "errors"
 "fmt"
 "net/url"
 "os"
 "os/exec"
 "path/filepath"
 "strings"
)
const mainProfileName="Clientora-Main"
func mainProfileDirectory()(string,error){
 dir:=filepath.Join(filepath.Dir(appDir()),"MainProfile")
 if e:=os.MkdirAll(dir,0700);e!=nil{return "",e}
 dir,e:=filepath.Abs(dir);if e!=nil{return "",e}
 actual,e:=filepath.EvalSymlinks(dir);if e!=nil||!samePath(actual,dir){return "",errors.New("Ungültiger Hauptprofilordner")}
 return dir,nil
}
func registeredMainProfile(ini []byte,dir string)(bool,error){
 found:=false
 for _,block:=range strings.Split(strings.ReplaceAll(string(ini),"\r\n","\n"),"["){
  vals:=map[string]string{};for _,line:=range strings.Split(block,"\n"){kv:=strings.SplitN(line,"=",2);if len(kv)==2{vals[kv[0]]=kv[1]}}
  if vals["Name"]==mainProfileName{if vals["IsRelative"]!="0"||!samePath(filepath.Clean(vals["Path"]),dir)||found{return false,errors.New("Der Profilname existiert bereits mit anderem Pfad")};found=true}
 };return found,nil
}
func setupMainProfile()error{
 exe,e:=firefoxExecutable();if e!=nil{return e}
 if e=exec.Command("/usr/bin/pgrep","-x","firefox").Run();e==nil{return errors.New("Bitte Firefox vollständig beenden (Cmd+Q).")}else if x,ok:=e.(*exec.ExitError);!ok||x.ExitCode()!=1{return errors.New("Firefox-Prozessstatus nicht verfügbar")}
 dir,e:=mainProfileDirectory();if e!=nil{return e}
 home,e:=os.UserHomeDir();if e!=nil{return e}
 iniPath:=filepath.Join(home,"Library","Application Support","Firefox","profiles.ini")
 ini,e:=os.ReadFile(iniPath);if e!=nil&&!os.IsNotExist(e){return e}
 found,e:=registeredMainProfile(ini,dir);if e!=nil{return e}
 if !found{
  if e=exec.Command(exe,"-no-remote","-CreateProfile",mainProfileName+" "+dir).Run();e!=nil{return e}
  ini,e=os.ReadFile(iniPath);if e!=nil{return e};found,e=registeredMainProfile(ini,dir);if e!=nil{return e};if !found{return errors.New("Firefox hat das Profil nicht registriert")}
 }
 cmd:=exec.Command(exe,"-profile",dir,"-url","about:profiles");if e=cmd.Start();e!=nil{return e};return cmd.Process.Release()
}
func xmlString(s string)string{var b strings.Builder;_ = xml.EscapeText(&b,[]byte(s));return "<string>"+b.String()+"</string>"}
func viewerMobileConfig(path string)([]byte,error){
 if !filepath.IsAbs(path){return nil,errors.New("Absoluter XPI-Pfad erforderlich")}
 u:=url.URL{Scheme:"file",Path:path}
 // Fixed identifiers permit an explicit replacement/removal of this profile only.
 raw:=`<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>PayloadType</key><string>Configuration</string><key>PayloadVersion</key><integer>1</integer>
<key>PayloadIdentifier</key><string>com.clientora.profiles.panel-policy</string>
<key>PayloadUUID</key><string>1EB9009B-8CB2-44C7-B56B-E9C780515637</string>
<key>PayloadDisplayName</key><string>Clientora – Firefox Kundenpanel</string>
<key>PayloadDescription</key><string>Installs the signed customer panel in all Firefox profiles for this macOS user. No customer data or pairing secrets are included.</string>
<key>PayloadScope</key><string>User</string><key>PayloadRemovalDisallowed</key><false/>
<key>PayloadContent</key><array><dict>
<key>PayloadType</key><string>com.apple.ManagedClient.preferences</string><key>PayloadVersion</key><integer>1</integer>
<key>PayloadIdentifier</key><string>com.clientora.profiles.panel-policy.firefox</string>
<key>PayloadUUID</key><string>97F54271-F4A6-466E-9E9B-45701C6C4451</string>
<key>PayloadDisplayName</key><string>Firefox ExtensionSettings</string>
<key>PayloadContent</key><dict><key>org.mozilla.firefox</key><dict><key>Forced</key><array><dict><key>mcx_preference_settings</key><dict>
<key>EnterprisePoliciesEnabled</key><true/>
<key>ExtensionSettings</key><dict><key>`+viewerID+`</key><dict><key>installation_mode</key><string>normal_installed</string><key>install_url</key>`+xmlString(u.String())+`</dict></dict>
</dict></dict></array></dict></dict>
</dict></array></dict></plist>`
 return []byte(raw),nil
}
func setupViewerPolicy()error{
 // Never patch Firefox.app, write a system plist or silently install a profile.
 for _,domain:=range []string{"org.mozilla.firefox","/Library/Preferences/org.mozilla.firefox"}{if exec.Command("/usr/bin/defaults","read",domain,"ExtensionSettings").Run()==nil{return errors.New("Vorhandene ExtensionSettings gefunden. Bitte vorhandene Richtlinie durch Administrator prüfen lassen.")}}
 path,e:=script("POSIX path of (choose file with prompt \"Mozilla-signierte Clientora Kundenpanel XPI auswählen\")");if e!=nil{return e}
 if _,e=viewerXPI(path);e!=nil{return e}
 raw,e:=os.ReadFile(path);if e!=nil{return e}
 dir:=filepath.Join(appDir(),"SignedPanel");if e=os.MkdirAll(dir,0700);e!=nil{return e}
 hash,e:=randomHex(16);if e!=nil{return e};target:=filepath.Join(dir,hash+".xpi");if e=privateWrite(target,raw);e!=nil{return e}
 cfg,e:=viewerMobileConfig(target);if e!=nil{return e}
 profile:=filepath.Join(dir,"Clientora-Panel.mobileconfig");if e=privateWrite(profile,cfg);e!=nil{return e}
 if out,e:=exec.Command("/usr/bin/plutil","-lint",profile).CombinedOutput();e!=nil{return fmt.Errorf("Ungültiges Profil: %s",out)}
 if e=exec.Command("/usr/bin/open",profile).Run();e!=nil{return e}
 alert("Clientora Kundenpanel","In Systemeinstellungen das heruntergeladene Profil prüfen und installieren. Es gilt für alle Firefox-Profile dieses macOS-Benutzers. Firefox danach vollständig neu starten und about:policies prüfen. Kundenkopplung bleibt separat.")
 return nil
}

// Separate local launcher: the ordinary Firefox icon can activate the most
// recently used instance on macOS, regardless of the install-default profile.
// Never rewrite profiles.ini/installs.ini or replace Firefox.app.
func managerLauncherPath()(string,error){
 home,e:=os.UserHomeDir();if e!=nil{return "",e}
 return filepath.Join(home,"Applications","Clientora Manager.app"),nil
}
func registeredManagerDir()(string,error){
 dir,e:=mainProfileDirectory();if e!=nil{return "",e}
 home,e:=os.UserHomeDir();if e!=nil{return "",e}
 raw,e:=os.ReadFile(filepath.Join(home,"Library","Application Support","Firefox","profiles.ini"));if e!=nil{return "",e}
 found,e:=registeredMainProfile(raw,dir);if e!=nil{return "",e};if !found{return "",errors.New("Clientora-Main wurde noch nicht registriert")}
 return dir,nil
}
func appleScriptLiteral(s string)string{return "\""+strings.NewReplacer("\\","\\\\","\"","\\\"","\r","\\r","\n","\\n").Replace(s)+"\""}
func managerLauncherScript(exe,dir string)string{
 return "do shell script (quoted form of "+appleScriptLiteral(exe)+ " & \" -profile \" & quoted form of "+appleScriptLiteral(dir)+" & \" -new-window about:newtab >/dev/null 2>&1 &\")"
}
func offerManagerLauncher()error{
 path,e:=managerLauncherPath();if e!=nil{return e}
 if _,e=os.Lstat(path);e==nil{return nil}else if !os.IsNotExist(e){return e}
 dir,e:=registeredManagerDir();if e!=nil{return e}
 exe,e:=firefoxExecutable();if e!=nil{return e}
 if !confirmStep("Clientora Manager","Ein eigenes Startsymbol für Clientora-Main in Ihrem Programme-Ordner erstellen? Firefox und Ihre anderen Profile bleiben unverändert."){return nil}
 parent:=filepath.Dir(path);if e=os.MkdirAll(parent,0700);e!=nil{return e}
 tmp,e:=os.MkdirTemp(parent,".clientora-launcher-");if e!=nil{return e};defer os.RemoveAll(tmp)
 staged:=filepath.Join(tmp,"Clientora Manager.app")
 if out,e:=exec.Command("/usr/bin/osacompile","-o",staged,"-e",managerLauncherScript(exe,dir)).CombinedOutput();e!=nil{return fmt.Errorf("Startsymbol konnte nicht erstellt werden: %s",out)}
 if _,e=os.Lstat(path);!os.IsNotExist(e){return errors.New("Startsymbol existiert bereits; keine App überschrieben")}
 if e=os.Rename(staged,path);e!=nil{return e}
 alert("Clientora Manager","Startsymbol erstellt: "+path+"\nSie können es ins Dock ziehen. Es öffnet immer das registrierte Hauptprofil.")
 return nil
}

// Read existing policy conservatively. Never replace unrelated enterprise settings.
func readManagedPanelPolicy(dir string)(string,error){
 current:=""
 home,e:=os.UserHomeDir();if e!=nil{return "",e}
 for _,domain:=range []string{"org.mozilla.firefox","/Library/Preferences/org.mozilla.firefox","/Library/Managed Preferences/org.mozilla.firefox",filepath.Join("/Library/Managed Preferences",filepath.Base(home),"org.mozilla.firefox")}{
  raw,e:=exec.Command("/usr/bin/defaults","read",domain,"ExtensionSettings").Output();if e!=nil{continue}
  cmd:=exec.Command("/usr/bin/plutil","-convert","json","-o","-","--","-");cmd.Stdin=bytes.NewReader(raw)
  data,e:=cmd.Output();if e!=nil{return "",errors.New("Vorhandene Firefox-Richtlinie konnte nicht geprüft werden")}
  var settings map[string]map[string]any
  if json.Unmarshal(data,&settings)!=nil{return "",errors.New("Firefox-Richtlinie ungültig")}
  if p:=settings[viewerID];p!=nil{if v,ok:=p["updates_disabled"].(string);ok&&v=="0"{p["updates_disabled"]=false}else if v,ok:=p["updates_disabled"].(float64);ok&&v==0{p["updates_disabled"]=false}}
  normalized,e:=json.Marshal(settings);if e!=nil{return "",e}
  u,e:=checkPanelPolicy(normalized,dir);if e!=nil{return "",e};if current!=""&&current!=u{return "",errors.New("Widersprüchliche Firefox-Richtlinien")};current=u
 }
 return current,nil
}
func activateManagedPanelPolicy(target,current string)(bool,error){
 cfg,e:=viewerMobileConfig(target);if e!=nil{return false,e}
 path:=filepath.Join(filepath.Dir(target),"Clientora-Panel.mobileconfig")
 if e=privateWrite(path,cfg);e!=nil{return false,e}
 if out,e:=exec.Command("/usr/bin/plutil","-lint",path).CombinedOutput();e!=nil{return false,fmt.Errorf("Ungültige Richtlinie: %s",out)}
 // Explicit user approval in macOS Settings. Existing profile identifiers are retained.
 if e=exec.Command("/usr/bin/open",path).Run();e!=nil{return false,e};return true,nil
}
