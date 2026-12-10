package main
import("os";"path/filepath";"testing")
func TestUpdateVersions(t *testing.T){if !newerUpdate("0.2.10","0.2.9")||newerUpdate("0.2.3","0.2.3")||newerUpdate("../x","0.2.0"){t.Fatal("version comparison")}}
func TestPanelInventory(t *testing.T){
 base:=t.TempDir();main:=filepath.Join(base,"MainProfile");if e:=os.MkdirAll(main,0700);e!=nil{t.Fatal(e)}
 if e:=os.WriteFile(filepath.Join(main,"extensions.json"),[]byte(`{"addons":[{"id":"clientora-profile-panel@clientora.local","version":"0.2.3","active":true}]}`),0600);e!=nil{t.Fatal(e)}
 personal:=filepath.Join(base,"Personal");_ = os.MkdirAll(personal,0700);_ = os.WriteFile(filepath.Join(personal,"extensions.json"),[]byte(`{"addons":[{"id":"clientora-profile-panel@clientora.local","version":"9.9.9","active":true}]}`),0600)
 p:=installedPanels(base);if p.Total!=1||p.Versions["0.2.3"]!=1||p.Versions["9.9.9"]!=0{t.Fatal(p)}
 marker:="11111111-1111-1111-1111-111111111111";cid:="22222222-2222-2222-2222-222222222222"
 customer:=filepath.Join(base,"BrowserProfiles",marker,cid);if e:=os.MkdirAll(customer,0700);e!=nil{t.Fatal(e)}
 if e:=os.WriteFile(filepath.Join(customer,"extensions.json"),[]byte(`{"addons":[{"id":"clientora-profile-panel@clientora.local","version":"0.2.1","active":true,"applyBackgroundUpdates":0}]}`),0600);e!=nil{t.Fatal(e)}
 p=installedPanels(base);if p.Total!=2||len(p.Profiles)!=2||!p.Profiles[0].Main||p.Profiles[1].ClientID!=cid||p.Profiles[1].Version!="0.2.1"||p.Profiles[1].BackgroundUpdates==nil||*p.Profiles[1].BackgroundUpdates!=0{t.Fatal(p)}
 if e:=updateJSON("https://example.invalid",new(any));e==nil{t.Fatal("arbitrary URL accepted")}
}
