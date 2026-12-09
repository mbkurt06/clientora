package main
import("testing";"os";"path/filepath")
func TestFirefoxRootBoundaries(t *testing.T){
 root:=t.TempDir();if e:=os.Mkdir(filepath.Join(root,"Kunden"),0700);e!=nil{t.Fatal(e)}
 c:=config{Root:root,Origin:firefoxID}
 for _,p:=range [][]string{{".."},{"Kunden",".."},{"Sicherungen","/tmp"},{"other"}}{if _,e:=ffPath(c,p,true);e==nil{t.Fatal("escaped root",p)}}
 if _,e:=ffPath(c,[]string{"Kunden","test"},true);e!=nil{t.Fatal(e)}
 if _,e:=firefoxFile(c,request{Action:"fsRemove",Parts:[]string{"Kunden"}});e==nil{t.Fatal("root deletion allowed")}
}
