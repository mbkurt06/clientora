package main
import("os";"path/filepath";"testing")
func TestUpdateVersions(t *testing.T){if !newerUpdate("0.2.10","0.2.9")||newerUpdate("0.2.3","0.2.3")||newerUpdate("../x","0.2.0"){t.Fatal("version comparison")}}
func TestPanelInventory(t *testing.T){
 base:=t.TempDir();main:=filepath.Join(base,"MainProfile");if e:=os.MkdirAll(main,0700);e!=nil{t.Fatal(e)}
 if e:=os.WriteFile(filepath.Join(main,"extensions.json"),[]byte(`{"addons":[{"id":"clientora-profile-panel@clientora.local","version":"0.2.3","active":true}]}`),0600);e!=nil{t.Fatal(e)}
 personal:=filepath.Join(base,"Personal");_ = os.MkdirAll(personal,0700);_ = os.WriteFile(filepath.Join(personal,"extensions.json"),[]byte(`{"addons":[{"id":"clientora-profile-panel@clientora.local","version":"9.9.9","active":true}]}`),0600)
 p:=installedPanels(base);if p.Total!=1||p.Versions["0.2.3"]!=1||p.Versions["9.9.9"]!=0{t.Fatal(p)}
 if e:=updateJSON("https://example.invalid",new(any));e==nil{t.Fatal("arbitrary URL accepted")}
}
