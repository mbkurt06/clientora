package main
import("encoding/json";"path/filepath";"testing")
func TestPanelPolicyValidation(t *testing.T){
 dir:=t.TempDir();local:=panelFileURL(filepath.Join(dir,"Clientora-panel.xpi"))
 for _,u:=range []string{local,updateFeed+"panel.xpi",updateRepo+"/download/profiles-panel-v0.2.6/Clientora-panel-0.2.6.xpi"}{
  b,_:=json.Marshal(map[string]any{viewerID:map[string]any{"installation_mode":"normal_installed","install_url":u,"updates_disabled":false}})
  if got,e:=checkPanelPolicy(b,dir);e!=nil||got!=u{t.Fatal(got,e)}
 }
 for _,u:=range []string{"https://example.invalid/panel.xpi",panelFileURL(filepath.Join(filepath.Dir(dir),"other.xpi")),updateRepo+"/download/profiles-panel-v0.2.6/wrong.xpi"}{if knownPanelPolicyURL(u,dir){t.Fatal(u)}}
 b,_:=json.Marshal(map[string]any{viewerID:map[string]string{"installation_mode":"normal_installed","install_url":local},"unrelated@test":map[string]string{"installation_mode":"allowed"}})
 if _,e:=checkPanelPolicy(b,dir);e==nil{t.Fatal("unrelated policy accepted")}
 if verifyPanelHash([]byte("test"),"sha256:9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08")!=nil{t.Fatal("valid digest rejected")}
 if verifyPanelHash([]byte("changed"),"sha256:9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08")==nil{t.Fatal("changed package accepted")}
}
