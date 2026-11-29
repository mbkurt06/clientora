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
 p:=filepath.Join(t.TempDir(),"focus.json");f:=focusCommand{"test",[]string{"https://example.org/"},false}
 if e:=privateJSON(p,f);e!=nil{t.Fatal(e)};b,e:=os.ReadFile(p);var got focusCommand;if e!=nil||json.Unmarshal(b,&got)!=nil||got.ID!=f.ID||len(got.URLs)!=1{t.Fatal("focus command")}
 st,e:=os.Stat(p);if e!=nil||time.Since(st.ModTime())>time.Minute{t.Fatal("timestamp")}
}
