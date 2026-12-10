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

func TestCustomerStartupPreferencesMigration(t *testing.T){
 dir:=t.TempDir();path:=filepath.Join(dir,"user.js")
 if e:=initializeCustomerToolbar(dir);e!=nil{t.Fatal(e)}
 check:=func(){t.Helper();b,e:=os.ReadFile(path);if e!=nil{t.Fatal(e)}
  for _,pref:=range []string{`user_pref("browser.shell.checkDefaultBrowser", false);`,`user_pref("browser.aboutwelcome.enabled", false);`,`user_pref("browser.toolbars.bookmarks.visibility", "always");`}{if strings.Count(string(b),pref)!=1{t.Fatal("missing or duplicate preference",pref,string(b))}}
 }
 check()
 if e:=os.WriteFile(path,[]byte(legacyCustomerPrefs),0600);e!=nil{t.Fatal(e)}
 if e:=initializeCustomerToolbar(dir);e!=nil{t.Fatal(e)};check()
 if e:=initializeCustomerToolbar(dir);e!=nil{t.Fatal(e)};check()
 custom:=legacyCustomerPrefs+"// custom preferences\n"
 if e:=os.WriteFile(path,[]byte(custom),0600);e!=nil{t.Fatal(e)}
 if e:=initializeCustomerToolbar(dir);e!=nil{t.Fatal(e)}
 b,e:=os.ReadFile(path);if e!=nil||string(b)!=custom{t.Fatal("custom file changed",e)}
}
