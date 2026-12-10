package main
import ("encoding/json";"errors";"fmt";"io";"os";"path/filepath")
var errCancel=errors.New("Abgebrochen")
func existsDir(p string)bool{s,e:=os.Stat(p);return e==nil&&s.IsDir()}
func rootFolder(chosen string)(string,error){
 p,e:=filepath.Abs(chosen);if e!=nil{return "",e};p,e=filepath.EvalSymlinks(p);if e!=nil{return "",e}
 if !existsDir(p){return "",errors.New("Bitte einen vorhandenen Ordner wählen.")}
 if _,e:=os.Stat(filepath.Join(p,"manifest.json"));e==nil{return "",errors.New("Bitte den Datenordner wählen, nicht den Quellcodeordner.")}
 if filepath.Base(p)!="Clientora"{p=filepath.Join(p,"Clientora")}
 if _,e:=os.Stat(filepath.Join(p,"manifest.json"));e==nil{return "",errors.New("Bitte den Datenordner wählen, nicht den Quellcodeordner.")}
 if e=os.MkdirAll(p,0700);e!=nil{return "",e}
 for _,pair:=range [][2]string{{"Kunden","Musteriler"},{"Sicherungen","Yedekler"}}{if !existsDir(filepath.Join(p,pair[1])){if e=os.MkdirAll(filepath.Join(p,pair[0]),0700);e!=nil{return "",e}}}
 return filepath.EvalSymlinks(p)
}
func writeJSON(path string,v any)error{b,e:=json.MarshalIndent(v,"","  ");if e!=nil{return e};return os.WriteFile(path,b,0600)}
func installHelper(c config)error{
 dir:=appDir();if e:=os.MkdirAll(dir,0700);e!=nil{return e}
 target:=filepath.Join(dir,helperName());source,e:=os.Executable();if e!=nil{return e}
 if a,_:=filepath.EvalSymlinks(source);!samePath(a,target){
  src,e:=os.Open(source);if e!=nil{return e};defer src.Close()
  tmp,e:=os.CreateTemp(dir,"helper-*");if e!=nil{return e};name:=tmp.Name();defer os.Remove(name)
  _,e=io.Copy(tmp,src);ce:=tmp.Close();if e!=nil{return e};if ce!=nil{return ce};if e=os.Chmod(name,0700);e!=nil{return e}
  if e=replaceExecutable(name,target);e!=nil{return e}
 }
 if c.Origin==firefoxID{return installFirefoxManifest(c,target)}
 if e=writeJSON(filepath.Join(dir,"config.json"),c);e!=nil{return e}
 md:=manifestDir();if e=os.MkdirAll(md,0700);e!=nil{return e};path:=filepath.Join(md,hostName+".json")
 if e=writeJSON(path,map[string]any{"name":hostName,"description":"Clientora – lokale Dokumente öffnen","path":target,"type":"stdio","allowed_origins":[]string{c.Origin}});e!=nil{return e}
 return registerManifest(path)
}
func setup()error{return setupFirefox()}

func setupFirefox()error{
 old,_:=readConfig(filepath.Join(appDir(),"firefox-config.json"))
 if old.Origin==firefoxID&&existsDir(old.Root){
  if !confirmStep("Clientora – Helper Update",fmt.Sprintf("Helper auf %s aktualisieren? Datenordner, Firefox-Profile und bestehende Installationsrichtlinie bleiben erhalten. Bitte Firefox vorher vollständig schließen.",helperVersion)){return errCancel}
  if e:=installHelper(old);e!=nil{return e}
  if e:=offerManagerLauncher();e!=nil{alert("Clientora Manager",e.Error())}
  alert("Clientora – Firefox","Helper "+helperVersion+" aktualisiert. Firefox wieder öffnen.")
  return nil
 }
 chosen,e:=chooseFolder(old.Root);if e!=nil{return e}
 root,e:=filepath.Abs(chosen);if e!=nil{return e}
 // Use a separate test folder by default; never silently share Chrome data.
 if filepath.Base(root)!="Clientora-Firefox-Profiles"{root=filepath.Join(root,"Clientora-Firefox-Profiles")}
 if !confirmStep("Clientora – Firefox",fmt.Sprintf("Separater Firefox-Datenordner:\n%s\n\nVorhandene Firefox- und Clientora-Daten bleiben unverändert.",root)){return errCancel}
 if e=os.MkdirAll(root,0700);e!=nil{return e}
 root,e=filepath.EvalSymlinks(root);if e!=nil{return e}
 for _,n:=range []string{"Kunden","Sicherungen"}{if e=os.MkdirAll(filepath.Join(root,n),0700);e!=nil{return e}}
 if e=installHelper(config{Root:root,Origin:firefoxID});e!=nil{return e}
 if confirmStep("Clientora Main","Clientora-Main-Profil erstellen? Firefox muss dafür vollständig geschlossen sein. Bestehende Profile werden nicht geändert.") {
  if e=setupMainProfile();e!=nil{alert("Clientora Main",e.Error())}else if e=offerManagerLauncher();e!=nil{alert("Clientora Manager",e.Error())}
 }
 if confirmStep("Clientora Kundenpanel","Das signierte Kundenpanel automatisch in ALLEN Firefox-Profilen dieses Kontos installieren (auch vorhandene)? Die Erweiterung kann deaktiviert werden. Kundenverbindung nur mit gültigem Verbindungscode. Auf macOS muss das Konfigurationsprofil bestätigt werden.") {
  if e=setupViewerPolicy();e!=nil{alert("Clientora Kundenpanel",e.Error())}
 }
 alert("Clientora – Firefox","Profil-Helfer verbunden. Clientora Profiles nur im Hauptprofil installieren. In about:profiles das Clientora-Main-Profil als Standard festlegen. Vorhandene Installationen bleiben unverändert.")
 return nil
}
func installFirefoxManifest(c config,target string)error{
 if e:=writeJSON(filepath.Join(appDir(),"firefox-config.json"),c);e!=nil{return e}
 md:=firefoxManifestDir();if e:=os.MkdirAll(md,0700);e!=nil{return e}
 path:=filepath.Join(md,hostName+".json")
 if e:=writeJSON(path,map[string]any{"name":hostName,"description":"Clientora Firefox – lokaler Dateizugriff","path":target,"type":"stdio","allowed_extensions":[]string{firefoxID}});e!=nil{return e}
 if e:=registerFirefoxManifest(path);e!=nil{return e}
 viewerPath:=filepath.Join(md,viewerHostName+".json")
 if e:=writeJSON(viewerPath,map[string]any{"name":viewerHostName,"description":"Clientora – scoped customer viewer","path":target,"type":"stdio","allowed_extensions":[]string{viewerID}});e!=nil{return e}
 return registerViewerManifest(viewerPath)
}
