package main
import("os";"path/filepath";"testing";"strings")
func TestProfileIsolation(t *testing.T){
 root:=t.TempDir();marker:="12345678-1234-1234-1234-123456789abc";a:="11111111-1111-1111-1111-111111111111";b:="22222222-2222-2222-2222-222222222222"
 p,e:=profileDir(root,marker,a);if e!=nil{t.Fatal(e)}
 q,e:=profileDir(root,marker,b);if e!=nil||p==q{t.Fatal(q,e)}
 if e=os.WriteFile(filepath.Join(p,"test-cookie"),[]byte("A"),0600);e!=nil{t.Fatal(e)}
 if _,e=os.Stat(filepath.Join(q,"test-cookie"));!os.IsNotExist(e){t.Fatal("customer profile data shared")}
 again,e:=profileDir(root,marker,a);if e!=nil||again!=p{t.Fatal("profile not persistent",e)}
 if _,e=profileDir(root,marker,"../bad");e==nil{t.Fatal("path escape accepted")}
}
func TestProfileURLs(t *testing.T){
 u,e:=profileURLs([]string{"https://example.org/","https://example.org/","https://example.org/path"});if e!=nil||len(u)!=2{t.Fatal(u,e)}
 for _,v:=range []string{"--disable-web-security","file:///tmp/a","javascript:alert(1)","https://user:secret@example.org/","https://"}{if _,e=profileURLs([]string{v});e==nil{t.Fatal("accepted invalid URL",v)}}
}

func TestProfileNativeHost(t *testing.T){
 root:=t.TempDir();origin:="chrome-extension://"+strings.Repeat("a",32)+"/";helper:=filepath.Join(root,"helper")
 if e:=registerProfileHost(root,origin,helper);e!=nil{t.Fatal(e)}
 b,e:=os.ReadFile(filepath.Join(root,"NativeMessagingHosts",hostName+".json"));if e!=nil||!strings.Contains(string(b),origin){t.Fatal("missing registration",e)}
}
