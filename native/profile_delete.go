package main
import("encoding/json";"errors";"os";"path/filepath";"strings";"time")

// Resolve an existing owned directory without creating anything. Reject links
// at every level, including the root. Customer documents are never targeted.
func existingOwnedPath(base,kind,marker,cid string)(string,error){
 if (kind!="BrowserProfiles"&&kind!="Hub")||!markerRE.MatchString(marker)||!markerRE.MatchString(cid){return "",errors.New("Ungültige Kundenkennung")}
 root,e:=filepath.Abs(base);if e!=nil{return "",e}
 resolved,e:=filepath.EvalSymlinks(root);if os.IsNotExist(e){return "",nil};if e!=nil||!realDirectory(resolved){return "",errors.New("Ungültiger Clientora-Ordner")};root=resolved
 for _,part:=range []string{kind,strings.ToLower(marker),strings.ToLower(cid)}{
  root=filepath.Join(root,part);st,e:=os.Lstat(root);if os.IsNotExist(e){return "",nil};if e!=nil{return "",e}
  actual,e:=filepath.EvalSymlinks(root)
  if e!=nil||!st.IsDir()||st.Mode()&os.ModeSymlink!=0||!samePath(root,actual){return "",errors.New("Profilordner ist eine Verknüpfung oder ungültig")}
 }
 return root,nil
}
func deleteOwnedProfile(base,marker,cid string,locked func(string)bool)error{
 canonical,e:=filepath.EvalSymlinks(base);if os.IsNotExist(e){return nil};if e!=nil{return e};base=canonical
 p,e:=existingOwnedPath(base,"BrowserProfiles",marker,cid);if e!=nil{return e}
 h,e:=existingOwnedPath(base,"Hub",marker,cid);if e!=nil{return e}
 if p!=""{
  if locked(p){return errors.New("profileDeleteOpen")}
  if h!=""{if st,e:=os.Stat(filepath.Join(h,"launch-started"));e==nil&&time.Since(st.ModTime())<30*time.Second{return errors.New("profileDeleteStarting")}}
  // Rename first, so an unsuccessful removal is not confused with an intact
  // Firefox profile. An interrupted deletion can be retried safely.
  target:=filepath.Join(filepath.Dir(p),".delete-"+strings.ToLower(cid))
  if _,e=os.Lstat(target);e==nil{return errors.New("profileDeletePending")}else if !os.IsNotExist(e){return e}
  if e=os.Rename(p,target);e!=nil{return e}
  if locked(target){_ = os.Rename(target,p);return errors.New("profileDeleteOpen")}
 }
 // Recover a previously interrupted removal, without following a symlink.
 parent:=filepath.Join(base,"BrowserProfiles",strings.ToLower(marker))
 target:=filepath.Join(parent,".delete-"+strings.ToLower(cid))
 if st,e:=os.Lstat(target);e==nil{
  actual,e:=filepath.EvalSymlinks(target)
  if e!=nil||!st.IsDir()||st.Mode()&os.ModeSymlink!=0||!samePath(target,actual){return errors.New("Ungültiger Löschordner")}
  if locked(target){return errors.New("profileDeleteOpen")}
  if e=os.RemoveAll(target);e!=nil{return e}
 }else if !os.IsNotExist(e){return e}
 // Invalidate all scoped customer views and pairing codes.
 if h!=""{if e=os.RemoveAll(h);e!=nil{return e}}
 root:=filepath.Join(base,"Hub")
 if !realDirectory(root){return nil}
 for _,prefix:=range []string{"token-","launch-"}{
  files,_:=filepath.Glob(filepath.Join(root,prefix+"*.json"))
  for _,f:=range files{
   st,e:=os.Lstat(f);if e!=nil||!st.Mode().IsRegular()||st.Size()>65536{continue}
   raw,e:=os.ReadFile(f);if e!=nil{continue}
   var b hubBinding
   if json.Unmarshal(raw,&b)==nil&&strings.EqualFold(b.Marker,marker)&&strings.EqualFold(b.ClientID,cid){if e=os.Remove(f);e!=nil&&!os.IsNotExist(e){return e}}
  }
 }
 return nil
}
func deleteCustomerProfile(c config,q request)error{
 if c.Origin!=firefoxID||!q.Recursive||len(q.Parts)!=2||!markerRE.MatchString(q.ClientID){return errors.New("Ungültiger Löschauftrag")}
 check:=q;check.Action="openFolder";if _,e:=resolve(c,check);e!=nil{return e}
 return deleteOwnedProfile(filepath.Dir(appDir()),q.Marker,q.ClientID,profileLockActive)
}
