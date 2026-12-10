package main

import (
 "encoding/json"
 "errors"
 "net/url"
 "os"
 "os/exec"
 "path/filepath"
 "strings"
 "syscall"
)

const mainProfileName = "Clientora-Main"
func mainProfileDirectory()(string,error){
 dir:=filepath.Join(filepath.Dir(appDir()),"MainProfile")
 if e:=os.MkdirAll(dir,0700);e!=nil{return "",e}
 dir,e:=filepath.Abs(dir);if e!=nil{return "",e}
 actual,e:=filepath.EvalSymlinks(dir);if e!=nil||!samePath(actual,dir){return "",errors.New("Ungültiger Hauptprofilordner")}
 return dir,nil
}
func setupMainProfile()error{
 exe,e:=firefoxExecutable();if e!=nil{return e}
 // Use Firefox itself to register the profile. No edits to profiles.ini,
 // installs.ini, selectable profile databases or existing browser shortcuts.
 running,e:=ps("if(Get-Process firefox -ErrorAction SilentlyContinue){ Write-Output 'running' } else { Write-Output 'closed' }");if e!=nil||running!="closed"{return errors.New("Bitte alle Firefox-Fenster schließen und Setup erneut öffnen.")}
 dir,e:=mainProfileDirectory();if e!=nil{return e}
 iniPath:=filepath.Join(os.Getenv("APPDATA"),"Mozilla","Firefox","profiles.ini")
 ini,e:=os.ReadFile(iniPath);if e!=nil&&!os.IsNotExist(e){return e}
 found,e:=registeredMainProfile(ini,dir);if e!=nil{return e}
 if !found{
  cmd:=exec.Command(exe,"-no-remote","-CreateProfile",mainProfileName+" "+dir);cmd.SysProcAttr=&syscall.SysProcAttr{HideWindow:true}
  if e=cmd.Run();e!=nil{return e}
  ini,e=os.ReadFile(iniPath);if e!=nil{return e}
  found,e=registeredMainProfile(ini,dir);if e!=nil{return e}
  if !found{return errors.New("Firefox hat das Profil nicht registriert")}
 }
 // A new, explicitly named shortcut, not an overwrite of Firefox's own link.
 _,e=ps("$desktop=[Environment]::GetFolderPath('Desktop'); $p=Join-Path $desktop 'Clientora Main.lnk'; $s=(New-Object -ComObject WScript.Shell).CreateShortcut($p); $a='-profile '+[char]34+$env:CLIENTORA_ARG_1+[char]34; if((Test-Path $p) -and ($s.TargetPath -ne $env:CLIENTORA_ARG_0 -or $s.Arguments -ne $a)){exit 1}; $s.TargetPath=$env:CLIENTORA_ARG_0; $s.Arguments=$a; $s.Description='Clientora Main'; $s.Save(); Write-Output OK",exe,dir)
 if e!=nil{return e}
 // Firefox's own supported default-selection UI; user confirms the selection.
 return launchMainProfile(exe,dir)
}
func registeredMainProfile(ini []byte,dir string)(bool,error){
 found:=false
 for _,block:=range strings.Split(strings.ReplaceAll(string(ini),"\r\n","\n"),"["){
  vals:=map[string]string{};for _,line:=range strings.Split(block,"\n"){kv:=strings.SplitN(line,"=",2);if len(kv)==2{vals[kv[0]]=kv[1]}}
  if vals["Name"]==mainProfileName{
   if vals["IsRelative"]!="0"||!samePath(filepath.Clean(vals["Path"]),dir)||found{return false,errors.New("Der Profilname existiert bereits mit anderem Pfad")}
   found=true
  }
 }
 return found,nil
}
func launchMainProfile(exe,dir string)error{
 cmd:=exec.Command(exe,"-profile",dir,"-url","about:profiles");if e:=cmd.Start();e!=nil{return e};return cmd.Process.Release()
}
func viewerPolicy(path string)(string,error){
 if !filepath.IsAbs(path){return "",errors.New("Absoluter XPI-Pfad erforderlich")}
 u:=url.URL{Scheme:"file",Path:"/"+filepath.ToSlash(path)}
 raw,e:=json.Marshal(map[string]any{viewerID:map[string]string{"installation_mode":"normal_installed","install_url":u.String()}})
 return string(raw),e
}
func setupViewerPolicy()error{
 path,e:=ps("$d=New-Object System.Windows.Forms.OpenFileDialog; $d.Filter='Mozilla signed add-on (*.xpi)|*.xpi'; if($d.ShowDialog() -ne 'OK'){exit 1}; Write-Output $d.FileName");if e!=nil{return e}
 _,e=viewerXPI(path);if e!=nil{return e}
 // Retain a unique immutable package. Never rename an unsigned ZIP.
 raw,e:=os.ReadFile(path);if e!=nil{return e}
 hash,e:=randomHex(16);if e!=nil{return e}
 dir:=filepath.Join(appDir(),"SignedPanel");if e=os.MkdirAll(dir,0700);e!=nil{return e}
 target:=filepath.Join(dir,hash+".xpi");if e=privateWrite(target,raw);e!=nil{return e}
 policy,e:=viewerPolicy(target);if e!=nil{return e}
 // Refuse to override an existing policy (machine or user, value or subkey).
 // Install only the viewer, never the central manager globally. Firefox
 // still verifies signatures, and optional permissions/pairing need consent.
 _,e=ps("$u='HKCU:\\Software\\Policies\\Mozilla\\Firefox'; $m='HKLM:\\Software\\Policies\\Mozilla\\Firefox'; foreach($k in @($u,$m)){if(Test-Path (Join-Path $k 'ExtensionSettings')){exit 1}; if(Test-Path $k){$v=Get-ItemProperty $k -ErrorAction Stop; if($v.PSObject.Properties.Name -contains 'ExtensionSettings'){exit 1}}}; New-Item $u -Force | Out-Null; New-ItemProperty -Path $u -Name ExtensionSettings -PropertyType MultiString -Value @($env:CLIENTORA_ARG_0) -ErrorAction Stop | Out-Null; Write-Output OK",policy)
 if e!=nil{_ = os.Remove(target);return errors.New("Vorhandene Firefox-Unternehmensrichtlinie oder Zugriff verweigert. Keine Richtlinie überschrieben.")}
 alert("Clientora Kundenpanel","Installationsrichtlinie gesetzt. Firefox neu starten und about:policies prüfen. Das signierte Kundenpanel wird in allen Profilen dieses Windows-Kontos installiert; nur gekoppelte Profile erhalten Kundendaten.")
 return nil
}

// Windows setup already creates the exact-profile Clientora Main shortcut.
func offerManagerLauncher()error{return nil}

func readManagedPanelPolicy(dir string)(string,error){
 raw,e:=ps("$ErrorActionPreference='Stop'; $u='HKCU:\\Software\\Policies\\Mozilla\\Firefox'; $m='HKLM:\\Software\\Policies\\Mozilla\\Firefox'; if((Test-Path (Join-Path $u 'ExtensionSettings')) -or (Test-Path (Join-Path $m 'ExtensionSettings'))){exit 1}; if((Test-Path $m) -and ((Get-ItemProperty $m).PSObject.Properties.Name -contains 'ExtensionSettings')){exit 1}; if((Test-Path $u) -and ((Get-ItemProperty $u).PSObject.Properties.Name -contains 'ExtensionSettings')){[string]::Join('',(Get-ItemProperty $u).ExtensionSettings)}else{Write-Output 'NONE'}")
 if e!=nil{return "",errors.New("Vorhandene Firefox-Richtlinie nicht eindeutig; keine Änderungen vorgenommen")}
 if raw=="NONE"{return "",nil}
 return checkPanelPolicy([]byte(raw),dir)
}
func activateManagedPanelPolicy(target,current string)(bool,error){
 latest,e:=readManagedPanelPolicy(filepath.Dir(target));if e!=nil||latest!=current{return false,errors.New("Firefox-Richtlinie geändert; erneut prüfen")}
 policy,e:=viewerPolicy(target);if e!=nil{return false,e}
 // Compare-and-set exact old URL before altering only the dedicated user policy.
 _,e=ps("$ErrorActionPreference='Stop'; $u='HKCU:\\Software\\Policies\\Mozilla\\Firefox'; $m='HKLM:\\Software\\Policies\\Mozilla\\Firefox'; if((Test-Path (Join-Path $u 'ExtensionSettings')) -or (Test-Path (Join-Path $m 'ExtensionSettings'))){exit 1}; if((Test-Path $m) -and ((Get-ItemProperty $m).PSObject.Properties.Name -contains 'ExtensionSettings')){exit 1}; $has=(Test-Path $u) -and ((Get-ItemProperty $u).PSObject.Properties.Name -contains 'ExtensionSettings'); if($has){$old=([string]::Join('',(Get-ItemProperty $u).ExtensionSettings)|ConvertFrom-Json); $props=@($old.PSObject.Properties); if($props.Count -ne 1 -or $props[0].Name -ne '"+viewerID+"'){exit 1}; $p=$props[0].Value; if($p.installation_mode -ne 'normal_installed' -or $p.install_url -cne $env:CLIENTORA_ARG_1){exit 1}; foreach($field in $p.PSObject.Properties){if($field.Name -notin @('installation_mode','install_url','updates_disabled') -or ($field.Name -eq 'updates_disabled' -and $field.Value -ne $false)){exit 1}}}elseif($env:CLIENTORA_ARG_1){exit 1}; New-Item $u -Force|Out-Null; New-ItemProperty -Path $u -Name ExtensionSettings -PropertyType MultiString -Value @($env:CLIENTORA_ARG_0) -Force | Out-Null; Write-Output OK",policy,current)
 if e!=nil{return false,errors.New("Firefox-Richtlinie konnte nicht sicher aktualisiert werden")};return false,nil
}
