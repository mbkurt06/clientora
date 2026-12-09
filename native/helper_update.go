package main

// Native update trust is independent of the web extension and GitHub TLS.
// The release owner supplies the pinned Ed25519 public key at build time.
// An empty or invalid key disables all automatic executable installation.
import (
 "archive/zip"
 "bytes"
 "context"
 "crypto/ed25519"
 "crypto/sha256"
 "encoding/hex"
 "encoding/json"
 "errors"
 "fmt"
 "io"
 "net/http"
 "os"
 "os/exec"
 "path/filepath"
 "runtime"
 "strings"
 "time"
)
var helperUpdatePublicKey string
const maxHelperArchive int64=64*1024*1024
const maxHelperBinary int64=48*1024*1024
type signedHelperAsset struct {Name string `json:"name"`;SHA256 string `json:"sha256"`}
type signedHelperManifest struct {Schema int `json:"schema"`; Version string `json:"version"`; Assets map[string]signedHelperAsset `json:"assets"`}
type helperUpdateResult struct {Version string `json:"version"`; Previous string `json:"previous"`; RestartRequired bool `json:"restartRequired"`}
func helperKey()(ed25519.PublicKey,error){
 b,e:=hex.DecodeString(helperUpdatePublicKey);if e!=nil||len(b)!=ed25519.PublicKeySize||bytes.Equal(b,make([]byte,ed25519.PublicKeySize)){return nil,errors.New("helperUpdateKeyMissing")};return ed25519.PublicKey(b),nil
}
func helperUpdateEnabled()bool{_,e:=helperKey();return e==nil}
func helperAssetName(goos,v string)string{
 switch goos{case "darwin":return "Clientora-Helper-macOS-"+v+".zip";case "windows":return "Clientora-Helper-Windows-"+v+".zip"};return ""
}
func helperBinaryEntry(goos,arch string)string{
 if goos=="darwin"&&(arch=="arm64"||arch=="amd64"){return "Clientora-Profiles-Setup-macOS-"+arch}
 if goos=="windows"&&arch=="amd64"{return "Clientora-Profiles-Setup-Windows-x64.exe"};return ""
}
func verifiedHelperAsset(raw,sig []byte,key ed25519.PublicKey,want,current,goos,arch string)(signedHelperAsset,error){
 var empty signedHelperAsset
 if len(key)!=ed25519.PublicKeySize||len(sig)!=ed25519.SignatureSize||!ed25519.Verify(key,raw,sig){return empty,errors.New("helperUpdateInvalidSignature")}
 var m signedHelperManifest
 if json.Unmarshal(raw,&m)!=nil||m.Schema!=1||m.Version!=want||!updateVersionRE.MatchString(want)||!newerUpdate(want,current){return empty,errors.New("helperUpdateInvalidVersion")}
 a,ok:=m.Assets[goos];sum,e:=hex.DecodeString(a.SHA256)
 if !ok||a.Name!=helperAssetName(goos,want)||len(sum)!=sha256.Size||e!=nil||helperBinaryEntry(goos,arch)==""{return empty,errors.New("helperUpdateInvalidAsset")}
 return a,nil
}
func helperReleaseBytes(version,name string,limit int64)([]byte,error){
 if !updateVersionRE.MatchString(version)||!safePart(name)||!(name=="helper-update.json"||name=="helper-update.sig"||name==helperAssetName(runtime.GOOS,version)){return nil,errors.New("helperUpdateInvalidAsset")}
 u:=updateRepo+"/download/profiles-helper-v"+version+"/"+name
 client:=&http.Client{Timeout:90*time.Second,CheckRedirect:func(r *http.Request,via []*http.Request)error{
  h:=r.URL.Hostname()
  if len(via)>4||r.URL.Scheme!="https"||r.URL.User!=nil||r.URL.Port()!=""||!(h=="github.com"||h=="release-assets.githubusercontent.com"||h=="objects.githubusercontent.com"||h=="github-releases.githubusercontent.com"){return errors.New("helperUpdateInvalidRedirect")};return nil
 }}
 req,e:=http.NewRequest(http.MethodGet,u,nil);if e!=nil{return nil,e};req.Header.Set("User-Agent","Clientora-Helper-Updater")
 res,e:=client.Do(req);if e!=nil{return nil,e};defer res.Body.Close()
 if res.StatusCode!=200{return nil,fmt.Errorf("Helper update HTTP %d (%s)",res.StatusCode,name)}
 data,e:=io.ReadAll(io.LimitReader(res.Body,limit+1));if e!=nil{return nil,e};if int64(len(data))>limit{return nil,errors.New("helperUpdateTooLarge")};return data,nil
}
func extractHelperBinary(raw []byte,expectedHash,entry string,output io.Writer)error{
 digest:=sha256.Sum256(raw);if !strings.EqualFold(hex.EncodeToString(digest[:]),expectedHash){return errors.New("helperUpdateInvalidHash")}
 z,e:=zip.NewReader(bytes.NewReader(raw),int64(len(raw)));if e!=nil{return e}
 var selected *zip.File
 for _,f:=range z.File{if f.Name==entry{if selected!=nil{return errors.New("helperUpdateInvalidAsset")};selected=f}}
 if selected==nil||!selected.Mode().IsRegular()||selected.UncompressedSize64==0||selected.UncompressedSize64>uint64(maxHelperBinary){return errors.New("helperUpdateInvalidAsset")}
 r,e:=selected.Open();if e!=nil{return e};defer r.Close()
 n,e:=io.Copy(output,io.LimitReader(r,maxHelperBinary+1));if e!=nil{return e};if n!=int64(selected.UncompressedSize64)||n>maxHelperBinary{return errors.New("helperUpdateInvalidAsset")};return nil
}
// A failed verification or staged self-test never modifies the installed binary.
// On macOS, rename is atomic. Windows requires moving the running image aside;
// if either move fails, restore it. No browser process is killed.
func swapHelperBinary(target,staged,backup string,windows bool)error{
 st,e:=os.Lstat(target);if e!=nil||!st.Mode().IsRegular(){return errors.New("helperUpdateInvalidTarget")}
 if _,e=os.Lstat(backup);!os.IsNotExist(e){return errors.New("helperUpdateBackupExists")}
 if windows{
  if e=os.Rename(target,backup);e!=nil{return fmt.Errorf("helperUpdateFileBusy: %w",e)}
  if e=os.Rename(staged,target);e!=nil{
   if restore:=os.Rename(backup,target);restore!=nil{return fmt.Errorf("helperUpdateRestoreFailed: %v; backup: %s",restore,backup)}
   return e
  };return nil
 }
 src,e:=os.Open(target);if e!=nil{return e};defer src.Close()
 dst,e:=os.OpenFile(backup,os.O_CREATE|os.O_EXCL|os.O_WRONLY,0700);if e!=nil{return e}
 _,copyErr:=io.Copy(dst,src);syncErr:=dst.Sync();closeErr:=dst.Close();sourceCloseErr:=src.Close()
 if e=errors.Join(copyErr,syncErr,closeErr,sourceCloseErr);e!=nil{_ = os.Remove(backup);return e}
 if e=os.Rename(staged,target);e!=nil{_ = os.Remove(backup);return e};return nil
}
func installSignedHelper(want string)(json.RawMessage,error){
 key,e:=helperKey();if e!=nil{return nil,e}
 if !updateVersionRE.MatchString(want)||!newerUpdate(want,helperVersion){return nil,errors.New("helperUpdateInvalidVersion")}
 dir,e:=filepath.EvalSymlinks(appDir());if e!=nil{return nil,e}
 target:=filepath.Join(dir,helperName())
 running,e:=os.Executable();if e!=nil{return nil,e};running,e=filepath.EvalSymlinks(running)
 if e!=nil||!samePath(running,target){return nil,errors.New("helperUpdateInvalidTarget")}
 // Only the installed manager host can enter this operation; serialize installs.
 lock:=filepath.Join(dir,".helper-update-lock")
 if e=os.Mkdir(lock,0700);e!=nil{return nil,errors.New("helperUpdateBusy")};defer os.Remove(lock)
 raw,e:=helperReleaseBytes(want,"helper-update.json",65536);if e!=nil{return nil,e}
 sig,e:=helperReleaseBytes(want,"helper-update.sig",ed25519.SignatureSize);if e!=nil{return nil,e}
 a,e:=verifiedHelperAsset(raw,sig,key,want,helperVersion,runtime.GOOS,runtime.GOARCH);if e!=nil{return nil,e}
 archive,e:=helperReleaseBytes(want,a.Name,maxHelperArchive);if e!=nil{return nil,e}
 pattern:=".helper-new-*";if runtime.GOOS=="windows"{pattern+=".exe"}
 f,e:=os.CreateTemp(dir,pattern);if e!=nil{return nil,e};staged:=f.Name();defer os.Remove(staged)
 e=extractHelperBinary(archive,a.SHA256,helperBinaryEntry(runtime.GOOS,runtime.GOARCH),f)
 if e==nil{e=f.Sync()};ce:=f.Close();if e!=nil{return nil,e};if ce!=nil{return nil,ce}
 if e=os.Chmod(staged,0700);e!=nil{return nil,e}
 // Execute only the signed and hash-checked candidate, in a non-mutating mode.
 ctx,cancel:=context.WithTimeout(context.Background(),15*time.Second);defer cancel()
 output,e:=exec.CommandContext(ctx,staged,"--clientora-update-selftest").Output()
 if e!=nil||strings.TrimSpace(string(output))!=want+" "+helperUpdatePublicKey{return nil,errors.New("helperUpdateSelfTestFailed")}
 backup:=target+".previous-"+helperVersion
 if e=swapHelperBinary(target,staged,backup,runtime.GOOS=="windows");e!=nil{return nil,e}
 return jsonResult(helperUpdateResult{Version:want,Previous:helperVersion,RestartRequired:false})
}
