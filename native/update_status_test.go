package main
import("archive/zip";"os";"path/filepath";"testing")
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

func writeInventoryXPI(t *testing.T,dir,version,id string){
 t.Helper();ext:=filepath.Join(dir,"extensions");if e:=os.MkdirAll(ext,0700);e!=nil{t.Fatal(e)}
 f,e:=os.Create(filepath.Join(ext,viewerID+".xpi"));if e!=nil{t.Fatal(e)}
 z:=zip.NewWriter(f)
 for name,content:=range map[string]string{"manifest.json":`{"version":"`+version+`","browser_specific_settings":{"gecko":{"id":"`+id+`"}}}`,"META-INF/mozilla.rsa":"test signature format only"}{
  w,e:=z.Create(name);if e!=nil{t.Fatal(e)};if _,e=w.Write([]byte(content));e!=nil{t.Fatal(e)}
 }
 if e=z.Close();e!=nil{t.Fatal(e)};if e=f.Close();e!=nil{t.Fatal(e)}
}
func TestPanelInventoryPackageAndMetadata(t *testing.T){
 base:=t.TempDir();main:=filepath.Join(base,"MainProfile");if e:=os.MkdirAll(main,0700);e!=nil{t.Fatal(e)}
 db:=filepath.Join(main,"extensions.json")
 writeDB:=func(v string){t.Helper();if e:=os.WriteFile(db,[]byte(`{"addons":[{"id":"`+viewerID+`","version":"`+v+`","active":true}]}`),0600);e!=nil{t.Fatal(e)}}
 writeDB("0.2.6")
 // A shared staged package must not be interpreted as a profile installation.
 writeInventoryXPI(t,filepath.Join(base,"Native","SignedPanel"),"0.2.7",viewerID)
 p:=installedPanels(base);if p.Profiles[0].Version!="0.2.6"||p.Profiles[0].PackageVersion!=""{t.Fatal(p)}
 writeInventoryXPI(t,main,"0.2.7",viewerID)
 p=installedPanels(base);d:=p.Profiles[0]
 if d.Version!="0.2.7"||d.PackageVersion!="0.2.7"||d.RecordedVersion!="0.2.6"||d.Status!="pending"||p.Unknown!=1||p.Versions["0.2.7"]!=1{t.Fatal(p)}
 writeDB("0.2.7");p=installedPanels(base)
 if p.Profiles[0].Status!="active"||p.Unknown!=0||p.Versions["0.2.7"]!=1{t.Fatal(p)}
 if e:=os.Remove(db);e!=nil{t.Fatal(e)}
 p=installedPanels(base);if p.Profiles[0].Status!="pending"||p.Profiles[0].Version!="0.2.7"{t.Fatal(p)}
 writeDB("0.2.6");writeInventoryXPI(t,main,"9.9.9","unrelated@test")
 p=installedPanels(base);if p.Profiles[0].PackageVersion!=""||p.Profiles[0].Version!="0.2.6"{t.Fatal(p)}
}
