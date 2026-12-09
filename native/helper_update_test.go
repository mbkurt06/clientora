package main
import("archive/zip";"bytes";"crypto/ed25519";"crypto/sha256";"encoding/hex";"encoding/json";"os";"path/filepath";"testing")
func TestSignedHelperManifest(t *testing.T){
 pub,priv,e:=ed25519.GenerateKey(nil);if e!=nil{t.Fatal(e)}
 m:=signedHelperManifest{Schema:1,Version:"0.2.6",Assets:map[string]signedHelperAsset{"darwin":{Name:"Clientora-Helper-macOS-0.2.6.zip",SHA256:hex.EncodeToString(make([]byte,32))}}}
 raw,_:=json.Marshal(m);sig:=ed25519.Sign(priv,raw)
 if _,e=verifiedHelperAsset(raw,sig,pub,"0.2.6","0.2.5","darwin","arm64");e!=nil{t.Fatal(e)}
 for _,args:=range [][4]string{{"0.2.7","0.2.5","darwin","arm64"},{"0.2.6","0.2.6","darwin","arm64"},{"0.2.6","0.2.7","darwin","arm64"},{"0.2.6","0.2.5","windows","amd64"},{"0.2.6","0.2.5","darwin","386"}}{if _,e=verifiedHelperAsset(raw,sig,pub,args[0],args[1],args[2],args[3]);e==nil{t.Fatal("invalid update accepted",args)}}
 raw[0]^=1;if _,e=verifiedHelperAsset(raw,sig,pub,"0.2.6","0.2.5","darwin","arm64");e==nil{t.Fatal("tampered manifest accepted")}
}
func TestHelperArchive(t *testing.T){
 var buf bytes.Buffer;z:=zip.NewWriter(&buf);f,e:=z.Create("Clientora-Profiles-Setup-macOS-arm64");if e!=nil{t.Fatal(e)};_,_=f.Write([]byte("binary"));_ = z.Close()
 raw:=buf.Bytes();sum:=sha256.Sum256(raw);var out bytes.Buffer
 if e=extractHelperBinary(raw,hex.EncodeToString(sum[:]),"Clientora-Profiles-Setup-macOS-arm64",&out);e!=nil||out.String()!="binary"{t.Fatal(e,out.String())}
 if e=extractHelperBinary(raw,"bad","Clientora-Profiles-Setup-macOS-arm64",&out);e==nil{t.Fatal("invalid hash accepted")}
 if e=extractHelperBinary(raw,hex.EncodeToString(sum[:]),"Clientora-Profiles-Setup-macOS-amd64",&out);e==nil{t.Fatal("wrong architecture accepted")}
}
func TestHelperSwap(t *testing.T){
 for _,win:=range []bool{false,true}{
  dir:=t.TempDir();target:=filepath.Join(dir,"helper");newFile:=filepath.Join(dir,"new");backup:=filepath.Join(dir,"previous")
  if e:=os.WriteFile(target,[]byte("old"),0700);e!=nil{t.Fatal(e)}
  if e:=swapHelperBinary(target,newFile,backup,win);e==nil{t.Fatal("missing staged file accepted")}
  raw,e:=os.ReadFile(target);if e!=nil||string(raw)!="old"{t.Fatal("old executable lost",e)}
  if e=os.WriteFile(newFile,[]byte("new"),0700);e!=nil{t.Fatal(e)}
  if e=swapHelperBinary(target,newFile,backup,win);e!=nil{t.Fatal(win,e)}
  raw,e=os.ReadFile(target);if e!=nil||string(raw)!="new"{t.Fatal(e)}
  raw,e=os.ReadFile(backup);if e!=nil||string(raw)!="old"{t.Fatal("backup missing",e)}
 }
}
