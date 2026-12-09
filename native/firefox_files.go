package main
import("encoding/base64";"encoding/json";"errors";"fmt";"io";"os";"path/filepath";"strings")
const ffChunk=24000
const ffMaxFile=64*1024*1024
type ffInfo struct{Name string `json:"name"`; Kind string `json:"kind"`; Size int64 `json:"size"`; Modified int64 `json:"modified"`}
func ffPath(c config,parts []string,missing bool)(string,error){
 if len(parts)>64{return "",errors.New("Ungültiger Pfad")}
 root,e:=filepath.EvalSymlinks(c.Root);if e!=nil{return "",e};p:=root
 if len(parts)>0&&parts[0]!="Kunden"&&parts[0]!="Vorlagen"&&parts[0]!="Sicherungen"&&!(len(parts)==1&&parts[0]==".clientora-filemanager-id"){return "",errors.New("Ungültiger Datenbereich")}
 for i,n:=range parts{
  if !safePart(n)||strings.HasPrefix(n,".clientora-upload-"){return "",errors.New("Ungültiger Dateiname")}
  p=filepath.Join(p,n);if !inside(root,p){return "",errors.New("Ungültiger Pfad")}
  st,e:=os.Lstat(p);if os.IsNotExist(e)&&missing&&i==len(parts)-1{return p,nil};if e!=nil{return "",e}
  if st.Mode()&os.ModeSymlink!=0||(!st.IsDir()&&!st.Mode().IsRegular()){return "",errors.New("Verknüpfungen nicht erlaubt")}
  actual,e:=filepath.EvalSymlinks(p);if e!=nil||!samePath(actual,p){return "",errors.New("Verknüpfungen nicht erlaubt")}
 }
 return p,nil
}
func ffStat(p string)(ffInfo,error){s,e:=os.Stat(p);if e!=nil{return ffInfo{},e};k:="file";if s.IsDir(){k="directory"}else if !s.Mode().IsRegular(){return ffInfo{},errors.New("Ungültiger Dateityp")};return ffInfo{s.Name(),k,s.Size(),s.ModTime().UnixMilli()},nil}
func ffStage(c config,token string)(string,error){
 if len(token)!=64{return "",errors.New("Ungültiger Upload")};if _,e:=tokenHash(token);e!=nil{return "",e}
 d:=filepath.Join(filepath.Dir(appDir()),"FirefoxUploads");if e:=os.MkdirAll(d,0700);e!=nil{return "",e}
 st,e:=os.Lstat(d);if e!=nil||!st.IsDir()||st.Mode()&os.ModeSymlink!=0{return "",errors.New("Ungültiger Upload-Ordner")}
 return filepath.Join(d,token),nil
}
func firefoxFile(c config,q request)(json.RawMessage,error){
 result:=func(v any)(json.RawMessage,error){b,e:=json.Marshal(v);return json.RawMessage(b),e}
 if q.Action!="fsRoot"&&!samePath(q.Root,c.Root){return nil,errors.New("Datenordner geändert. Zugriff erneut verbinden.")}
 switch q.Action{
 case "fsRoot":return result(map[string]string{"name":filepath.Base(c.Root),"root":c.Root})
 case "fsAbort","fsChunk":
  p,e:=ffStage(c,q.Upload);if e!=nil{return nil,e}
  if q.Action=="fsAbort"{e=os.Remove(p);if os.IsNotExist(e){e=nil};return nil,e}
  b,e:=base64.StdEncoding.DecodeString(q.Chunk);if e!=nil||len(b)>ffChunk||q.Offset<0||q.Offset+int64(len(b))>ffMaxFile{return nil,errors.New("Ungültiger Dateiblock")}
  f,e:=os.OpenFile(p,os.O_WRONLY|os.O_APPEND,0600);if e!=nil{return nil,e};defer f.Close();st,e:=f.Stat();if e!=nil||st.Size()!=q.Offset{return nil,errors.New("Ungültige Upload-Position")};if _,e=f.Write(b);e!=nil{return nil,e};return result(true)
 case "fsBegin":
  p,e:=ffPath(c,q.Parts,true);if e!=nil||len(q.Parts)<2&&!(len(q.Parts)==1&&q.Parts[0]==".clientora-filemanager-id"){return nil,errors.New("Ungültiges Ziel")}
  if st,e:=os.Stat(p);e==nil&&!st.Mode().IsRegular(){return nil,errors.New("Kein Dateiziel")}
  token,e:=randomHex(32);if e!=nil{return nil,e};stage,e:=ffStage(c,token);if e!=nil{return nil,e};f,e:=os.OpenFile(stage,os.O_CREATE|os.O_EXCL|os.O_WRONLY,0600);if e!=nil{return nil,e};if e=f.Close();e!=nil{return nil,e};return result(token)
 }
 p,e:=ffPath(c,q.Parts,q.Create||q.Action=="fsCommit");if e!=nil{return nil,e}
 if len(q.Parts)==0&&q.Action!="fsList"&&q.Action!="fsStat"{return nil,errors.New("Datenordner geschützt")}
 switch q.Action{
 case "fsStat":v,e:=ffStat(p);if e!=nil{return nil,e};return result(v)
 case "fsList":
  entries,e:=os.ReadDir(p);if e!=nil{return nil,e};if len(entries)>1000{return nil,errors.New("Zu viele Dateien im Ordner")};out:=[]ffInfo{}
  for _,entry:=range entries{if strings.HasPrefix(entry.Name(),".clientora-upload-")||entry.Type()&os.ModeSymlink!=0{continue};actual,e:=ffPath(c,append(append([]string{},q.Parts...),entry.Name()),false);if e!=nil{continue};v,e:=ffStat(actual);if e==nil{out=append(out,v)}}
  return result(out)
 case "fsMkdir":
  if q.Create{e=os.Mkdir(p,0700);if e!=nil&&!os.IsExist(e){return nil,e}}
  v,e:=ffStat(p);if e!=nil{return nil,e};if v.Kind!="directory"{return nil,errors.New("Kein Ordner")};return result(v)
 case "fsFile":
  if q.Create{f,e:=os.OpenFile(p,os.O_CREATE|os.O_EXCL|os.O_WRONLY,0600);if e==nil{e=f.Close()};if e!=nil&&!os.IsExist(e){return nil,e}}
  v,e:=ffStat(p);if e!=nil{return nil,e};if v.Kind!="file"{return nil,errors.New("Keine Datei")};return result(v)
 case "fsRead":
  v,e:=ffStat(p);if e!=nil{return nil,e};if v.Kind!="file"||v.Size>ffMaxFile||q.Offset<0||q.Offset>v.Size{return nil,errors.New("Datei zu groß oder ungültig")}
  f,e:=os.Open(p);if e!=nil{return nil,e};defer f.Close();buf:=make([]byte,ffChunk);n,e:=f.ReadAt(buf,q.Offset);if e!=nil&&e!=io.EOF{return nil,e};return result(map[string]any{"chunk":base64.StdEncoding.EncodeToString(buf[:n]),"done":q.Offset+int64(n)>=v.Size})
 case "fsCommit":
  if len(q.Parts)<2&&!(len(q.Parts)==1&&q.Parts[0]==".clientora-filemanager-id"){return nil,errors.New("Datenbereich geschützt")}
  stage,e:=ffStage(c,q.Upload);if e!=nil{return nil,e};src,e:=os.Open(stage);if e!=nil{return nil,e};defer src.Close();st,e:=src.Stat();if e!=nil||st.Size()>ffMaxFile{return nil,errors.New("Ungültiger Upload")}
  // Same-directory temporary file, then replace; no partially written target.
  tmp,e:=os.CreateTemp(filepath.Dir(p),".clientora-upload-");if e!=nil{return nil,e};defer os.Remove(tmp.Name())
  _,e=io.Copy(tmp,src);if e==nil{e=tmp.Sync()};ce:=tmp.Close();if e==nil{e=ce};if e!=nil{return nil,e}
  if _,e=ffPath(c,q.Parts,true);e!=nil{return nil,e}
  if e=os.Rename(tmp.Name(),p);e!=nil{return nil,e};src.Close();_ = os.Remove(stage);return result(true)
 case "fsRemove":
  if len(q.Parts)<3||q.Parts[0]!="Kunden"&&q.Parts[0]!="Vorlagen"{return nil,errors.New("Datenbereich geschützt")}
  // Recursive deletes are deliberately disabled in this test adapter.
  if q.Recursive{return nil,errors.New("Ordner bitte im Dateimanager löschen")}
  return nil,os.Remove(p)
 }
 return nil,fmt.Errorf("Unbekannte Dateiaktion: %s",q.Action)
}
