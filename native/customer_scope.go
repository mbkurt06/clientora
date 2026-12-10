package main
import("encoding/json";"errors";"os";"path/filepath";"strings";"time";"regexp")
var editID=regexp.MustCompile("^[a-f0-9]{32}$")
type editRequest struct {ID string `json:"id"`; Created int64 `json:"created"`; Kind string `json:"kind,omitempty"`; Operation string `json:"operation,omitempty"`; ItemID string `json:"itemId,omitempty"`; Base json.RawMessage `json:"base"`; Patch json.RawMessage `json:"patch"`}
type editResult struct {ID string `json:"id"`; Status string `json:"status"`}
func jsonResult(v any)(json.RawMessage,error){b,e:=json.Marshal(v);return json.RawMessage(b),e}
func scopedBinding(token string)(hubBinding,string,error){
 var b hubBinding
 d,e:=tokenDir(token);if e!=nil{return b,"",e}
 h,e:=tokenHash(token);if e!=nil{return b,"",e};root,e:=hubRoot();if e!=nil{return b,"",e}
 raw,e:=os.ReadFile(filepath.Join(root,"token-"+h+".json"));if e!=nil{return b,"",e}
 if e=json.Unmarshal(raw,&b);e!=nil||len(b.Parts)!=2{return b,"",errors.New("Verbindung erneut erstellen")}
 return b,d,nil
}
func scopedConfig()(config,error){c,e:=readConfig(filepath.Join(appDir(),"firefox-config.json"));if e==nil&&c.Origin!=firefoxID{e=errors.New("Ungültige Konfiguration")};return c,e}
func scopedParts(b hubBinding,rel []string)([]string,error){
 if len(b.Parts)!=2||len(rel)>60{return nil,errors.New("Ungültiger Kundenpfad")}
 // Only the customer's documents tree, never arbitrary roots or backups.
 out:=append(append([]string{},b.Parts...),"Dokumente")
 for _,p:=range rel{if !safePart(p)||strings.HasPrefix(p,"."){return nil,errors.New("Ungültiger Dokumentpfad")};out=append(out,p)}
 return out,nil
}
func viewerScoped(q request)(json.RawMessage,error){
 b,d,e:=scopedBinding(q.Token);if e!=nil{return nil,e}
 if _,e=hubGet(q.Token);e!=nil{return nil,e}
 c,e:=scopedConfig();if e!=nil{return nil,e}
 if _,e=resolve(c,request{Action:"openFolder",Marker:b.Marker,Parts:b.Parts});e!=nil{return nil,e}
 hash,_:=tokenHash(q.Token);pending:=filepath.Join(d,"edit-"+hash+".json");result:=filepath.Join(d,"result-"+hash+".json")
 switch q.Action{
 case "customerFileCreate","customerUploadBegin","customerUploadChunk","customerUploadCommit","customerUploadAbort":
  return customerFileWrite(c,b,q)
 case "customerList","customerOpen","customerOpenFolder","customerMkdir":
  parts,e:=scopedParts(b,q.Parts);if e!=nil{return nil,e}
  if q.Action=="customerOpenFolder"{
   p,e:=resolve(c,request{Action:"openFolder",Marker:b.Marker,Parts:parts});if e!=nil{return nil,e}
   if _,e=hubGet(q.Token);e!=nil{return nil,e};return nil,openLocal(p,true)
  }
  if q.Action=="customerMkdir"{
   if len(q.Parts)==0{return nil,errors.New("Ordnername erforderlich")}
   p,e:=ffPath(c,parts,true);if e!=nil{return nil,e}
   if _,e=hubGet(q.Token);e!=nil{return nil,e};return nil,os.Mkdir(p,0700)
  }
  if q.Action=="customerOpen"{
   if len(q.Parts)==0{return nil,errors.New("Datei erforderlich")}
   p,e:=resolve(c,request{Action:"openFile",Marker:b.Marker,Parts:parts});if e!=nil{return nil,e}
   if _,e=hubGet(q.Token);e!=nil{return nil,e};return nil,openLocal(p,false)
  }
  p,e:=resolve(c,request{Action:"openFolder",Marker:b.Marker,Parts:parts});if e!=nil{return nil,e}
  list,e:=os.ReadDir(p);if e!=nil{return nil,e};if len(list)>1000{return nil,errors.New("Zu viele Dateien")}
  out:=[]ffInfo{};for _,x:=range list{if !safePart(x.Name())||strings.HasPrefix(x.Name(),"."){continue};target,e:=ffPath(c,append(append([]string{},parts...),x.Name()),false);if e!=nil{continue};v,e:=ffStat(target);if e==nil&&(v.Kind=="directory"||allowed[strings.ToLower(filepath.Ext(v.Name))]){out=append(out,v)}}
  return jsonResult(out)
 case "customerEdit","customerCollectionEdit":
  var req editRequest
  if len(q.Snapshot)>18000||json.Unmarshal(q.Snapshot,&req)!=nil||!editID.MatchString(req.ID)||len(req.Base)==0||len(req.Patch)==0{return nil,errors.New("Ungültige Änderung")}
  if (q.Action=="customerCollectionEdit")!=(req.Kind!=""){return nil,errors.New("Ungültige Änderung")}
  if req.Kind=="details"{if req.Operation!="update"||req.ItemID!=""{return nil,errors.New("Ungültige Änderung")}}else if req.Kind!=""{
   switch req.Kind{case "tasks","notes","documents","sites","credentials":default:return nil,errors.New("Ungültiger Kundenbereich")}
   switch req.Operation{case "add","assign":if req.ItemID!=""{return nil,errors.New("Ungültiger Eintrag")};case "update","remove","move","librarySave":if !markerRE.MatchString(req.ItemID){return nil,errors.New("Ungültiger Eintrag")};default:return nil,errors.New("Ungültige Änderung")}
   if (req.Operation=="move"||req.Operation=="assign"||req.Operation=="librarySave")&&req.Kind!="sites"{return nil,errors.New("Ungültige Änderung")}
  }else if req.Operation!=""||req.ItemID!=""{return nil,errors.New("Ungültige Änderung")}
  req.Created=time.Now().UnixMilli()
  raw,e:=json.Marshal(req);if e!=nil{return nil,e}
  // One pending edit per pairing. The manager validates the field allowlist and current value.
  file,e:=os.OpenFile(pending,os.O_CREATE|os.O_EXCL|os.O_WRONLY,0600);if e!=nil{return nil,errors.New("Eine Änderung wartet noch auf das Hauptprofil")}
  _,e=file.Write(raw);ce:=file.Close();if e==nil{e=ce};if e!=nil{_ = os.Remove(pending);return nil,e};return jsonResult(editResult{req.ID,"pending"})
 case "customerEditStatus":
  raw,e:=os.ReadFile(result);if os.IsNotExist(e){return jsonResult(nil)};if e!=nil{return nil,e};return json.RawMessage(raw),nil
 }
 return nil,errors.New("Ungültige Aktion")
}
func managerEdit(c config,q request)(json.RawMessage,error){
 b,d,e:=scopedBinding(q.Token);if e!=nil{return nil,e}
 if b.ClientID!=q.ClientID||b.Marker!=q.Marker||len(q.Parts)!=2||q.Parts[0]!=b.Parts[0]||q.Parts[1]!=b.Parts[1]{return nil,errors.New("Kundenverbindung stimmt nicht")}
 if _,e=checkedHub(c,q);e!=nil{return nil,e}
 hash,_:=tokenHash(q.Token);pending:=filepath.Join(d,"edit-"+hash+".json")
 raw,e:=os.ReadFile(pending);if os.IsNotExist(e){return jsonResult(nil)};if e!=nil{return nil,e}
 var req editRequest;if len(raw)>18000||json.Unmarshal(raw,&req)!=nil||!editID.MatchString(req.ID){return nil,errors.New("Ungültige Änderung")}
 if q.Action=="customerEditRead"{return json.RawMessage(raw),nil}
 var result editResult;if json.Unmarshal(q.Snapshot,&result)!=nil||result.ID!=req.ID||(result.Status!="saved"&&result.Status!="conflict"&&result.Status!="rejected"){return nil,errors.New("Ungültige Bestätigung")}
 if e=privateJSON(filepath.Join(d,"result-"+hash+".json"),result);e!=nil{return nil,e};return nil,os.Remove(pending)
}
