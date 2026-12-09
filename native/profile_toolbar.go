package main

import (
 "os"
 "path/filepath"
)

// Called only for a validated Clientora customer profile before launch,
// after the profile-lock check. Never touch personal or main profiles.
// Do not replace existing user.js files or write prefs.js.
func initializeCustomerToolbar(dir string)error{
 path:=filepath.Join(dir,"user.js")
 f,e:=os.OpenFile(path,os.O_WRONLY|os.O_CREATE|os.O_EXCL,0600)
 if os.IsExist(e){return nil}
 if e!=nil{return e}
 _,e=f.WriteString("// Clientora customer profile: show the bookmarks toolbar at startup.\nuser_pref(\"browser.toolbars.bookmarks.visibility\", \"always\");\n")
 closeErr:=f.Close()
 if e!=nil{return e}
 return closeErr
}
