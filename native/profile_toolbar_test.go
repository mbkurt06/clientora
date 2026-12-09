package main

import("os";"path/filepath";"strings";"testing")

func TestCustomerToolbarDefaults(t *testing.T){
 dir:=t.TempDir()
 if e:=initializeCustomerToolbar(dir);e!=nil{t.Fatal(e)}
 path:=filepath.Join(dir,"user.js")
 b,e:=os.ReadFile(path);if e!=nil||!strings.Contains(string(b),`user_pref("browser.toolbars.bookmarks.visibility", "always");`){t.Fatal(string(b),e)}
 if e=os.WriteFile(path,[]byte("// existing custom settings"),0600);e!=nil{t.Fatal(e)}
 if e=initializeCustomerToolbar(dir);e!=nil{t.Fatal(e)}
 b,e=os.ReadFile(path);if e!=nil||string(b)!="// existing custom settings"{t.Fatal("Existing settings overwritten",e)}
 if _,e=os.Stat(filepath.Join(dir,"prefs.js"));!os.IsNotExist(e){t.Fatal("Unexpected prefs.js")}
}
