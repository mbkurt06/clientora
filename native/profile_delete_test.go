package main
import("os";"path/filepath";"testing")
func TestDeleteOwnedProfile(t *testing.T){
 base:=t.TempDir();marker:="12345678-1234-1234-1234-123456789abc";a:="11111111-1111-1111-1111-111111111111";b:="22222222-2222-2222-2222-222222222222"
 p,e:=profileDir(base,marker,a);if e!=nil{t.Fatal(e)};other,e:=profileDir(base,marker,b);if e!=nil{t.Fatal(e)}
 main:=filepath.Join(base,"MainProfile");docs:=filepath.Join(base,"Documents")
 for _,dir:=range []string{main,docs}{if e=os.MkdirAll(dir,0700);e!=nil{t.Fatal(e)}}
 for _,dir:=range []string{p,other,main,docs}{if e=os.WriteFile(filepath.Join(dir,"keep"),[]byte("data"),0600);e!=nil{t.Fatal(e)}}
 if e=deleteOwnedProfile(base,marker,a,func(string)bool{return true});e==nil{t.Fatal("active profile removed")}
 if _,e=os.Stat(filepath.Join(p,"keep"));e!=nil{t.Fatal(e)}
 if e=deleteOwnedProfile(base,marker,a,func(string)bool{return false});e!=nil{t.Fatal(e)}
 if _,e=os.Stat(p);!os.IsNotExist(e){t.Fatal("profile still exists",e)}
 for _,dir:=range []string{other,main,docs}{if _,e=os.Stat(filepath.Join(dir,"keep"));e!=nil{t.Fatal("unrelated directory affected",e)}}
 if e=deleteOwnedProfile(base,marker,a,func(string)bool{return false});e!=nil{t.Fatal("retry",e)}
 if e=deleteOwnedProfile(base,marker,"../MainProfile",func(string)bool{return false});e==nil{t.Fatal("invalid id accepted")}
}
func TestDeleteProfileLink(t *testing.T){
 base:=t.TempDir();marker:="12345678-1234-1234-1234-123456789abc";a:="11111111-1111-1111-1111-111111111111"
 p,e:=profileDir(base,marker,a);if e!=nil{t.Fatal(e)}
 main:=filepath.Join(base,"MainProfile");if e=os.Mkdir(main,0700);e!=nil{t.Fatal(e)}
 if e=os.Remove(p);e!=nil{t.Fatal(e)};if e=os.Symlink(main,p);e!=nil{t.Skip("symlink not available")}
 if e=deleteOwnedProfile(base,marker,a,func(string)bool{return false});e==nil{t.Fatal("link accepted")}
 if _,e=os.Stat(main);e!=nil{t.Fatal("main affected",e)}
}
