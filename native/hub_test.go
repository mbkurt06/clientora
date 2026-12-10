package main
import("testing";"path/filepath";"os";"time";"encoding/json")
func TestPrivateSnapshot(t *testing.T){
 p:=filepath.Join(t.TempDir(),"snapshot.json")
 for _,v:=range []string{"one","two"}{if e:=privateWrite(p,[]byte(v));e!=nil{t.Fatal(e)};b,e:=os.ReadFile(p);if e!=nil||string(b)!=v{t.Fatal(string(b),e)}}
}
func TestTokenHash(t *testing.T){
 a,e:=randomHex(32);if e!=nil{t.Fatal(e)};b,e:=randomHex(32);if e!=nil||a==b{t.Fatal("random tokens")}
 x,e:=tokenHash(a);y,_:=tokenHash(b);if e!=nil||len(x)!=64||x==y||x==a{t.Fatal("token hash")};if _,e=tokenHash("../foo");e==nil{t.Fatal("invalid token")}
}
func TestFocusCommand(t *testing.T){
 p:=filepath.Join(t.TempDir(),"focus.json");f:=focusCommand{ID:"test",URLs:[]string{"https://example.org/"},ExpiresAt:time.Now().Add(time.Second).UnixMilli()}
 if e:=privateJSON(p,f);e!=nil{t.Fatal(e)};b,e:=os.ReadFile(p);var got focusCommand;if e!=nil||json.Unmarshal(b,&got)!=nil||got.ID!=f.ID||len(got.URLs)!=1{t.Fatal("focus command")}
 st,e:=os.Stat(p);if e!=nil||time.Since(st.ModTime())>time.Minute{t.Fatal("timestamp")}
}

func TestPendingFocusReplaysUntilAcknowledged(t *testing.T){
 d:=t.TempDir();now:=time.Now().UnixMilli()
 f:=focusCommand{ID:"request",ExpiresAt:now+1000}
 if e:=privateJSON(filepath.Join(d,"focus.json"),f);e!=nil{t.Fatal(e)}
 for i:=0;i<2;i++{if got,ok:=pendingFocus(d,now);!ok||got.ID!=f.ID{t.Fatal("pending request lost")}}
 if _,ok:=pendingFocus(d,now+1000);ok{t.Fatal("expired request accepted")}
 if e:=privateWrite(filepath.Join(d,"focus-ack"),[]byte("other"));e!=nil{t.Fatal(e)}
 if _,ok:=pendingFocus(d,now);!ok{t.Fatal("unrelated acknowledgement consumed request")}
 if e:=privateWrite(filepath.Join(d,"focus-ack"),[]byte(f.ID));e!=nil{t.Fatal(e)}
 if _,ok:=pendingFocus(d,now);ok{t.Fatal("acknowledged request replayed")}
}
func TestWaitProfileReady(t *testing.T){
 calls:=0
 focused,ready:=waitProfileReady(func()bool{calls++;return calls<3},func()bool{return false},time.Second,time.Millisecond)
 if focused||!ready||calls<3{t.Fatal("closing profile did not become ready")}
 focused,ready=waitProfileReady(func()bool{return true},func()bool{return true},time.Second,time.Millisecond)
 if !focused||!ready{t.Fatal("acknowledged focus failed")}
 focused,ready=waitProfileReady(func()bool{return true},func()bool{return false},5*time.Millisecond,time.Millisecond)
 if focused||ready{t.Fatal("locked profile incorrectly reported ready")}
}
