package main
import("testing";"path/filepath";"strings";"encoding/xml";"bytes";"io")
func TestMacPolicy(t *testing.T){p:=filepath.Join(t.TempDir(),"panel signed & test.xpi");raw,e:=viewerMobileConfig(p);if e!=nil{t.Fatal(e)};d:=xml.NewDecoder(bytes.NewReader(raw));for{_,e=d.Token();if e==io.EOF{break};if e!=nil{t.Fatal(e)}};s:=string(raw);for _,v:=range []string{viewerID,"file:///","%20","&amp;","normal_installed","mcx_preference_settings","<string>User</string>"}{if !strings.Contains(s,v){t.Fatal(v)}};if strings.Contains(s,firefoxID){t.Fatal("manager must not be global")};if _,e=viewerMobileConfig("relative.xpi");e==nil{t.Fatal("relative path accepted")}}
func TestMacMainRegistration(t *testing.T){dir:=filepath.Join(t.TempDir(),"MainProfile");ok,e:=registeredMainProfile([]byte("[Profile0]\nName=Clientora-Main\nIsRelative=0\nPath="+dir+"\n"),dir);if !ok||e!=nil{t.Fatal(ok,e)}}

func TestManagerLauncherScript(t *testing.T){
 exe:="/Applications/Firefox.app/Contents/MacOS/firefox";dir:=filepath.Join(t.TempDir(),"Clientora Main")
 s:=managerLauncherScript(exe,dir)
 for _,want:=range []string{"quoted form of",exe,dir," -profile ","-new-window about:newtab"}{if !strings.Contains(s,want){t.Fatal(want,s)}}
 if strings.Contains(s,"-new-instance")||strings.Contains(s,"-no-remote"){t.Fatal("remote routing disabled")}
}
