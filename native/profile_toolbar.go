package main

import (
 "os"
 "path/filepath"
)

const legacyCustomerPrefs = "// Clientora customer profile: show the bookmarks toolbar at startup.\nuser_pref(\"browser.toolbars.bookmarks.visibility\", \"always\");\n"
const customerStartupPrefs = legacyCustomerPrefs +
 "user_pref(\"browser.shell.checkDefaultBrowser\", false);\n" +
 "user_pref(\"browser.aboutwelcome.enabled\", false);\n"

// Called only for a validated Clientora customer profile before launch,
// after the profile-lock check. Never touch personal or main profiles.
// Migrate our exact previous generated file; preserve custom user.js files.
// No changes to prefs.js, system browser choice, or global Firefox policies.
func initializeCustomerToolbar(dir string)error{
 path:=filepath.Join(dir,"user.js")
 f,e:=os.OpenFile(path,os.O_WRONLY|os.O_CREATE|os.O_EXCL,0600)
 if os.IsExist(e){
  st,err:=os.Lstat(path)
  if err!=nil{return err}
  if !st.Mode().IsRegular()||st.Size()!=int64(len(legacyCustomerPrefs)){return nil}
  raw,err:=os.ReadFile(path);if err!=nil{return err}
  if string(raw)!=legacyCustomerPrefs{return nil}
  return privateWrite(path,[]byte(customerStartupPrefs))
 }
 if e!=nil{return e}
 _,e=f.WriteString(customerStartupPrefs)
 closeErr:=f.Close()
 if e!=nil{return e}
 return closeErr
}
