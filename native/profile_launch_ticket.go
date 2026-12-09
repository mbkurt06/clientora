package main
import("encoding/json";"errors";"os";"path/filepath";"time")
const launchTicketLifetime = 15*time.Minute
type launchTicket struct {Nonce string `json:"nonce"`; PID int `json:"pid"`; Token string `json:"token"`; Marker string `json:"marker"`; ClientID string `json:"clientId"`; Expires int64 `json:"expires"`}
func prepareLaunchTicket(c config,q request)(launchTicket,error){
 if q.Token==""{return launchTicket{},nil}
 if c.Origin!=firefoxID{return launchTicket{},errors.New("Ungültige Hauptprofilverbindung")}
 b,_,e:=scopedBinding(q.Token);if e!=nil{return launchTicket{},e}
 if b.ClientID!=q.ClientID||b.Marker!=q.Marker||len(q.Parts)!=2||b.Parts[0]!=q.Parts[0]||b.Parts[1]!=q.Parts[1]{return launchTicket{},errors.New("Kundenverbindung stimmt nicht")}
 if _,e=hubGet(q.Token);e!=nil{return launchTicket{},e}
 n,e:=randomHex(32);if e!=nil{return launchTicket{},e}
 return launchTicket{Nonce:n,Token:q.Token,Marker:q.Marker,ClientID:q.ClientID,Expires:time.Now().Add(launchTicketLifetime).UnixMilli()},nil
}
func saveLaunchTicket(t launchTicket)error{
 root,e:=hubRoot();if e!=nil{return e}
 // Remove expired bootstrap tickets only; never remove customer profiles.
 files,_:=filepath.Glob(filepath.Join(root,"launch-*.json"))
 for _,p:=range files{if s,e:=os.Lstat(p);e==nil&&s.Mode().IsRegular()&&time.Since(s.ModTime())>launchTicketLifetime{_ = os.Remove(p)}}
 return privateJSON(filepath.Join(root,"launch-"+t.Nonce+".json"),t)
}
func validLaunchTicket(t launchTicket,nonce string,parent int,now int64)bool{
 return t.Nonce==nonce&&parent>1&&t.PID==parent&&t.Expires>now&&markerRE.MatchString(t.Marker)&&markerRE.MatchString(t.ClientID)
}
// The viewer cannot choose a customer ID or ticket. It may claim only the
// single-use nonce inherited from the exact newly launched browser process.
// If Firefox changes process ancestry, or the ticket expires, fail closed.
func claimLaunchTicket()(string,json.RawMessage,error){
 nonce:=os.Getenv("CLIENTORA_LAUNCH_TICKET")
 if _,e:=tokenHash(nonce);e!=nil{return "",nil,errors.New("Keine automatische Kundenverbindung verfügbar")}
 root,e:=hubRoot();if e!=nil{return "",nil,e}
 path:=filepath.Join(root,"launch-"+nonce+".json")
 data,e:=os.ReadFile(path);if e!=nil{return "",nil,errors.New("Keine automatische Kundenverbindung verfügbar")}
 var t launchTicket
 if json.Unmarshal(data,&t)!=nil||!validLaunchTicket(t,nonce,os.Getppid(),time.Now().UnixMilli()){return "",nil,errors.New("Kundenprofil nicht verifiziert")}
 b,_,e:=scopedBinding(t.Token);if e!=nil||b.Marker!=t.Marker||b.ClientID!=t.ClientID{return "",nil,errors.New("Kundenverbindung stimmt nicht")}
 snap,e:=hubGet(t.Token);if e!=nil{return "",nil,e}
 // Rename claims the ticket atomically. Concurrent claimers cannot both win.
 claim,e:=os.CreateTemp(root,".claimed-launch-*");if e!=nil{return "",nil,e};dst:=claim.Name();_ = claim.Close();_ = os.Remove(dst);defer os.Remove(dst)
 if e=os.Rename(path,dst);e!=nil{return "",nil,errors.New("Verbindungscode bereits verwendet")}
 return t.Token,snap,nil
}
