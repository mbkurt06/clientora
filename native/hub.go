package main
import(
 "crypto/rand"
 "crypto/sha256"
 "encoding/hex"
 "encoding/json"
 "errors"
 "io"
 "os"
 "path/filepath"
 "strings"
 "runtime"
 "time"
)
type hubBinding struct {Marker string `json:"marker"`; ClientID string `json:"clientId"`; Parts []string `json:"parts"`}
type focusCommand struct {ID string `json:"id"`; URLs []string `json:"urls"`; OpenSite bool `json:"openSite,omitempty"`; ExpiresAt int64 `json:"expiresAt,omitempty"`}
func randomHex(n int)(string,error){b:=make([]byte,n);if _,e:=rand.Read(b);e!=nil{return "",e};return hex.EncodeToString(b),nil}
func tokenHash(token string)(string,error){if len(token)!=64{return "",errors.New("Ungültiger Verbindungscode")};b,e:=hex.DecodeString(token);if e!=nil{return "",errors.New("Ungültiger Verbindungscode")};h:=sha256.Sum256(b);return hex.EncodeToString(h[:]),nil}
func privateWrite(path string,b []byte)error{
 f,e:=os.CreateTemp(filepath.Dir(path),".clientora-*");if e!=nil{return e};tmp:=f.Name();defer os.Remove(tmp)
 if _,e=f.Write(b);e!=nil{f.Close();return e};if e=f.Sync();e!=nil{f.Close();return e};if e=f.Close();e!=nil{return e};return os.Rename(tmp,path)
}
func privateJSON(path string,v any)error{b,e:=json.Marshal(v);if e!=nil{return e};return privateWrite(path,b)}
func hubRoot()(string,error){
 p:=filepath.Join(filepath.Dir(appDir()),"Hub")
 if e:=os.MkdirAll(p,0700);e!=nil{return "",e}
 info,e:=os.Lstat(p);if e!=nil||!info.IsDir()||info.Mode()&os.ModeSymlink!=0{return "",errors.New("Ungültiger Hub-Ordner")};return p,nil
}
func hubDir(marker,cid string)(string,error){
 root,e:=hubRoot();if e!=nil{return "",e}
 if !markerRE.MatchString(marker)||!markerRE.MatchString(cid){return "",errors.New("Ungültige Kundenkennung")}
 for _,n:=range []string{strings.ToLower(marker),strings.ToLower(cid)}{
  root=filepath.Join(root,n);if e=os.Mkdir(root,0700);e!=nil&&!os.IsExist(e){return "",e}
  st,e:=os.Lstat(root);if e!=nil||!st.IsDir()||st.Mode()&os.ModeSymlink!=0{return "",errors.New("Ungültiger Kunden-Hub")}
 };return root,nil
}
func checkedHub(c config,q request)(string,error){
 if len(q.Parts)!=2||!markerRE.MatchString(q.ClientID){return "",errors.New("Ungültiger Kunde")}
 check:=q;check.Action="openFolder";if _,e:=resolve(c,check);e!=nil{return "",e}
 return hubDir(q.Marker,q.ClientID)
}
func hubPublish(c config,q request)error{
 d,e:=checkedHub(c,q);if e!=nil{return e}
 var s struct{CID string `json:"cid"`};if len(q.Snapshot)==0||len(q.Snapshot)>55000||json.Unmarshal(q.Snapshot,&s)!=nil||s.CID!=q.ClientID{return errors.New("Ungültige Kundenansicht")}
 // Only the explicitly scoped view sent by the central extension is saved.
 return privateWrite(filepath.Join(d,"snapshot.json"),q.Snapshot)
}
func hubPairCode(c config,q request)(string,error){
 d,e:=checkedHub(c,q);if e!=nil{return "",e}
 root,e:=hubRoot();if e!=nil{return "",e}
 token,e:=randomHex(32);if e!=nil{return "",e};hash,_:=tokenHash(token)
 // Rotate the existing code, invalidating previous connections on their next check.
 if e=privateJSON(filepath.Join(root,"token-"+hash+".json"),hubBinding{q.Marker,q.ClientID,q.Parts});e!=nil{return "",e}
 if e=privateWrite(filepath.Join(d,"auth"),[]byte(hash));e!=nil{return "",e};_ = os.Remove(filepath.Join(d,"snapshot.json"))
 return token,nil
}
func tokenDir(token string)(string,error){
 hash,e:=tokenHash(token);if e!=nil{return "",e};root,e:=hubRoot();if e!=nil{return "",e}
 b,e:=os.ReadFile(filepath.Join(root,"token-"+hash+".json"));if e!=nil{return "",errors.New("Verbindungscode ungültig oder widerrufen")}
 var binding hubBinding;if e=json.Unmarshal(b,&binding);e!=nil{return "",e}
 d,e:=hubDir(binding.Marker,binding.ClientID);if e!=nil{return "",e}
 expected,e:=os.ReadFile(filepath.Join(d,"auth"));if e!=nil||string(expected)!=hash{return "",errors.New("Verbindungscode widerrufen")};return d,nil
}
func hubGet(token string)(json.RawMessage,error){
 d,e:=tokenDir(token);if e!=nil{return nil,e};b,e:=os.ReadFile(filepath.Join(d,"snapshot.json"));if e!=nil{return nil,e};if len(b)>55000||!json.Valid(b){return nil,errors.New("Ungültige Kundenansicht")};var meta struct{Archived bool `json:"archived"`;ExpiresAt int64 `json:"expiresAt"`};if json.Unmarshal(b,&meta)!=nil||meta.Archived||meta.ExpiresAt<time.Now().UnixMilli(){return nil,errors.New("Kundenansicht abgelaufen oder archiviert; Hauptprofil öffnen")};return json.RawMessage(b),nil
}
// A focus request is short-lived, scoped to an existing customer binding,
// and acknowledged only after Firefox successfully restores or creates a window.
func pendingFocus(d string,now int64)(focusCommand,bool){
 var f focusCommand
 b,e:=os.ReadFile(filepath.Join(d,"focus.json"))
 if e!=nil||json.Unmarshal(b,&f)!=nil||f.ID==""||f.ExpiresAt<=now{return f,false}
 ack,_:=os.ReadFile(filepath.Join(d,"focus-ack"))
 return f,string(ack)!=f.ID
}
func acknowledgeFocus(token,id string)error{
 d,e:=tokenDir(token);if e!=nil{return e}
 if _,e=hubGet(token);e!=nil{return e}
 f,ok:=pendingFocus(d,time.Now().UnixMilli())
 if !ok||f.ID!=id{return errors.New("Fensteranfrage abgelaufen")}
 return privateWrite(filepath.Join(d,"focus-ack"),[]byte(id))
}
// Wait for a temporarily locked profile to finish closing, or for its own
// paired viewer to acknowledge the window request. Never bypass Firefox locks.
func waitProfileReady(locked,acknowledged func()bool,timeout,interval time.Duration)(bool,bool){
 deadline:=time.Now().Add(timeout)
 for{
  if acknowledged(){return true,true}
  if !locked(){return false,true}
  if !time.Now().Before(deadline){return false,false}
  time.Sleep(interval)
 }
}
func focusOrOpen(c config,q request)(bool,error){
 if c.Origin!=firefoxID{return false,errors.New("Ungültiges Hauptprofil")}
 d,e:=checkedHub(c,q);if e!=nil{return false,e}
 urls,e:=profileURLs(q.URLs);if e!=nil{return false,e}
 dir,e:=profileDir(filepath.Dir(appDir()),q.Marker,q.ClientID);if e!=nil{return false,e}
 // macOS closes windows without quitting Firefox. Use its own profile-scoped\n // command-line dispatch even if no Panel is paired or awake. The explicit\n // profile path prevents default-profile routing. Never bypass its lock.\n if runtime.GOOS=="darwin"{return false,openProfile(c,q)}\n if !profileLockActive(dir){return false,openProfile(c,q)}
 // Send even if the viewer is reconnecting. It can pick up the pending
 // request after connection; an old heartbeat is not proof of success.
 id:=""
 if q.Token!=""{
  td,te:=tokenDir(q.Token)
  if te==nil&&samePath(td,d){
   if _,te=hubGet(q.Token);te==nil{
    id,e=randomHex(16);if e!=nil{return false,e}
    if e=privateJSON(filepath.Join(d,"focus.json"),focusCommand{ID:id,URLs:urls,OpenSite:q.OpenSite,ExpiresAt:time.Now().Add(10*time.Second).UnixMilli()});e!=nil{return false,e}
   }
  }
 }
 focused,ready:=waitProfileReady(func()bool{return profileLockActive(dir)},func()bool{
  if id==""{return false};ack,_:=os.ReadFile(filepath.Join(d,"focus-ack"));return string(ack)==id
 },10*time.Second,200*time.Millisecond)
 if focused{return true,nil}
 if ready{return false,openProfile(c,q)}
 return false,errors.New("Firefox-Profil läuft noch, aber das Kundenpanel konnte kein Fenster öffnen. Vorhandenes Kundenfenster öffnen (macOS: Cmd+N) und das Kundenpanel verbinden. Danach erneut versuchen.")
}
func hubWatch(token string,r io.Reader,w io.Writer)error{
 d,e:=tokenDir(token);if e!=nil{return e}
 hash,_:=tokenHash(token);heartbeat:=filepath.Join(d,"live-"+hash)
 defer os.Remove(heartbeat)
 done:=make(chan struct{});go func(){_,_=io.Copy(io.Discard,r);close(done)}()
 var last string
 ticker:=time.NewTicker(time.Second);defer ticker.Stop()
 if e=writeMessage(w,response{OK:true,Version:helperVersion,Connected:true});e!=nil{return e}
 for{
  if _,e=tokenDir(token);e!=nil{return e}
  // Keep the connection alive during a temporary snapshot expiry; no
  // customer data or focus command is delivered until it is fresh again.
  if _,e=hubGet(token);e==nil{
   if e=privateWrite(heartbeat,[]byte("connected"));e!=nil{return e}
   if f,ok:=pendingFocus(d,time.Now().UnixMilli());ok&&f.ID!=last{
    if e=writeMessage(w,response{OK:true,Version:helperVersion,Focus:f.URLs,FocusID:f.ID,OpenSite:f.OpenSite,FocusAck:true});e!=nil{return e};last=f.ID
   }
  }else{_ = os.Remove(heartbeat)}
  select{case <-done:return nil;case <-ticker.C:}
 }
}
