package main
import("archive/zip";"encoding/json";"errors";"io";"os";"path/filepath";"strings")
func viewerXPI(path string)(string,error){
 if strings.ToLower(filepath.Ext(path))!=".xpi"{return "",errors.New("Eine signierte XPI-Datei ist erforderlich")}
 st,e:=os.Stat(path);if e!=nil||!st.Mode().IsRegular()||st.Size()>16*1024*1024{return "",errors.New("Ungültige XPI-Datei")}
 z,e:=zip.OpenReader(path);if e!=nil{return "",e};defer z.Close()
 var manifest []byte;signature:=false
 for _,f:=range z.File{
  if f.Name=="manifest.json"{if f.UncompressedSize64>65536{return "",errors.New("Manifest zu groß")};r,e:=f.Open();if e!=nil{return "",e};manifest,e=io.ReadAll(io.LimitReader(r,65537));r.Close();if e!=nil{return "",e}}
  if strings.EqualFold(f.Name,"META-INF/mozilla.rsa")||strings.EqualFold(f.Name,"META-INF/cose.sig"){signature=true}
 }
 var m struct{Version string `json:"version"`;Browser struct{Gecko struct{ID string `json:"id"`} `json:"gecko"`} `json:"browser_specific_settings"`}
 if json.Unmarshal(manifest,&m)!=nil||m.Browser.Gecko.ID!=viewerID||!signature||m.Version==""||len(m.Version)>80||strings.ContainsAny(m.Version,"/\\:"){return "",errors.New("Nicht das signierte Clientora-Kundenpanel")}
 // Presence of signature files is only a format check. Firefox verifies
 // the cryptographic Mozilla signature during installation.
 return m.Version,nil
}
