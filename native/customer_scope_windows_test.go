package main
import("encoding/json";"os";"path/filepath";"strings";"testing";"time")
func TestCustomerScopeEndToEnd(t *testing.T){
 base:=t.TempDir();t.Setenv("LOCALAPPDATA",base)
 root:=filepath.Join(base,"data");marker:="12345678-1234-1234-1234-123456789abc"
 aid:="11111111-1111-1111-1111-111111111111";bid:="22222222-2222-2222-2222-222222222222"
 for _,f:=range []string{"000001_A","000002_B"}{if e:=os.MkdirAll(filepath.Join(root,"Kunden",f,"Dokumente"),0700);e!=nil{t.Fatal(e)}}
 if e:=os.WriteFile(filepath.Join(root,".clientora-filemanager-id"),[]byte(marker),0600);e!=nil{t.Fatal(e)}
 for _,x:=range []struct{dir,file string}{{"000001_A","A.pdf"},{"000002_B","B.pdf"},{"000001_A","bad.exe"}}{if e:=os.WriteFile(filepath.Join(root,"Kunden",x.dir,"Dokumente",x.file),[]byte("test"),0600);e!=nil{t.Fatal(e)}}
 c:=config{Root:root,Origin:firefoxID};if e:=os.MkdirAll(appDir(),0700);e!=nil{t.Fatal(e)};if e:=writeJSON(filepath.Join(appDir(),"firefox-config.json"),c);e!=nil{t.Fatal(e)}
 pair:=func(id,folder string)request{q:=request{Marker:marker,ClientID:id,Parts:[]string{"Kunden",folder}};token,e:=hubPairCode(c,q);if e!=nil{t.Fatal(e)};q.Token=token;q.Snapshot,_=json.Marshal(map[string]any{"cid":id,"expiresAt":time.Now().Add(time.Minute).UnixMilli()});if e=hubPublish(c,q);e!=nil{t.Fatal(e)};return q}
 a,b:=pair(aid,"000001_A"),pair(bid,"000002_B")
 raw,e:=viewerScoped(request{Action:"customerList",Token:a.Token,ClientID:bid,Root:root});if e!=nil||!strings.Contains(string(raw),"A.pdf")||strings.Contains(string(raw),"B.pdf")||strings.Contains(string(raw),"bad.exe"){t.Fatal(string(raw),e)}
 if _,e=viewerScoped(request{Action:"customerList",Token:a.Token,Parts:[]string{"..","000002_B"}});e==nil{t.Fatal("cross-client traversal")}
 req:=editRequest{ID:strings.Repeat("a",32),Base:json.RawMessage(`{"city":"A"}`),Patch:json.RawMessage(`{"city":"new"}`)};payload,_:=json.Marshal(req)
 if _,e=viewerScoped(request{Action:"customerEdit",Token:a.Token,Snapshot:payload});e!=nil{t.Fatal(e)}
 if _,e=viewerScoped(request{Action:"customerEdit",Token:a.Token,Snapshot:payload});e==nil{t.Fatal("overwritten pending edit")}
 b.Action="customerEditRead";if raw,e=managerEdit(c,b);e!=nil||string(raw)!="null"{t.Fatal("wrong customer edit visible",string(raw),e)}
 a.Action="customerEditRead";if raw,e=managerEdit(c,a);e!=nil||!strings.Contains(string(raw),req.ID){t.Fatal(string(raw),e)}
 a.Action="customerEditAck";a.Snapshot,_=json.Marshal(editResult{req.ID,"saved"});if _,e=managerEdit(c,a);e!=nil{t.Fatal(e)}
 if raw,e=viewerScoped(request{Action:"customerEditStatus",Token:a.Token});e!=nil||!strings.Contains(string(raw),"saved"){t.Fatal(string(raw),e)}
 a.Snapshot,_=json.Marshal(map[string]any{"cid":aid,"archived":true,"expiresAt":time.Now().Add(time.Minute).UnixMilli()});if e=hubPublish(c,a);e!=nil{t.Fatal(e)}
 if _,e=viewerScoped(request{Action:"customerList",Token:a.Token});e==nil{t.Fatal("archived access")}
 old:=b.Token;if _,e=hubPairCode(c,b);e!=nil{t.Fatal(e)};if _,e=viewerScoped(request{Action:"customerList",Token:old});e==nil{t.Fatal("revoked access")}
}
