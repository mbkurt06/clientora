package main

import ("bytes";"encoding/xml";"errors";"fmt";"os";"os/exec";"path/filepath";"strings")

const noticeTaskName="Clientora Notifications"
const noticeAppID="Clientora.Helper.Notifications"
func installNotificationBridge(string)error{return nil}
func installNotificationSchedule()error{
 path:=filepath.Join(appDir(),helperName())
 if strings.ContainsAny(path,"\"\r\n"){return errors.New("Invalid helper path")}
 command:="\""+path+"\" --notification-tick"
 // Interactive token: run only under the signed-in user, never SYSTEM or elevated.
 if out,e:=exec.Command("schtasks.exe","/Create","/TN",noticeTaskName,"/TR",command,"/SC","MINUTE","/MO","1","/IT","/RL","LIMITED","/F").CombinedOutput();e!=nil{return fmt.Errorf("Task Scheduler: %w: %s",e,out)}
 return nil
}
func removeNotificationSchedule()error{
 if exec.Command("schtasks.exe","/Query","/TN",noticeTaskName).Run()!=nil{return nil}
 return exec.Command("schtasks.exe","/Delete","/TN",noticeTaskName,"/F").Run()
}
func authorizeNotificationPlatform()error{
 path:=filepath.Join(appDir(),helperName());if strings.ContainsAny(path,"\"\r\n"){return errors.New("Invalid helper path")}
 root:="HKCU\\Software\\Classes\\"
 app:=root+"AppUserModelId\\"+noticeAppID
 // Protocol-only activation, no executable COM server and no change to notification preferences.
 cmds:=[][]string{
  {"add",app,"/v","DisplayName","/t","REG_SZ","/d","Clientora","/f"},
  {"add",app,"/v","CustomActivator","/t","REG_SZ","/d","{A706A873-9C9C-4D51-A289-43FD413AE1F3}","/f"},
  {"add",root+"clientora-notification","/ve","/t","REG_SZ","/d","URL:Clientora notification","/f"},
  {"add",root+"clientora-notification","/v","URL Protocol","/t","REG_SZ","/d","","/f"},
  {"add",root+"clientora-notification\\shell\\open\\command","/ve","/t","REG_SZ","/d","\""+path+"\" --notification-uri \"%1\"","/f"},
 }
 for _,args:=range cmds{if out,e:=exec.Command("reg.exe",args...).CombinedOutput();e!=nil{return fmt.Errorf("Notification registration: %w: %s",e,out)}}
 return nil
}
func notificationXMLText(s string)string{var b bytes.Buffer;_ = xml.EscapeText(&b,[]byte(s));return b.String()}
func postPlatformNotification(b,token,lang string,test bool)error{
 title,body,open,snooze,done:=notificationCopy(lang,b,test)
 uri:="clientora-notification://"+b+"/"+token+"/"
 x:="<toast"
 if !test{x+=" activationType=\"protocol\" launch=\""+uri+"open\""}
 x+="><visual><binding template=\"ToastGeneric\"><text>"+notificationXMLText(title)+"</text><text>"+notificationXMLText(body)+"</text></binding></visual>"
 if !test{
  x+="<actions>"
  for _,a:=range [][2]string{{"open",open},{"snooze",snooze},{"done",done}}{x+="<action activationType=\"protocol\" arguments=\""+uri+a[0]+"\" content=\""+notificationXMLText(a[1])+"\"/>"}
  x+="</actions>"
 }
 x+="</toast>"
 _,e:=ps("$ErrorActionPreference='Stop'; [Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType=WindowsRuntime] | Out-Null; [Windows.UI.Notifications.ToastNotification, Windows.UI.Notifications, ContentType=WindowsRuntime] | Out-Null; [Windows.Data.Xml.Dom.XmlDocument, Windows.Data.Xml.Dom.XmlDocument, ContentType=WindowsRuntime] | Out-Null; $doc=New-Object Windows.Data.Xml.Dom.XmlDocument; $doc.LoadXml($env:CLIENTORA_ARG_0); $notifier=[Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier($env:CLIENTORA_ARG_1); if($notifier.Setting.ToString() -ne 'Enabled'){throw 'Notifications disabled'}; $toast=[Windows.UI.Notifications.ToastNotification]::new($doc); $notifier.Show($toast); Write-Output 'OK'",x,noticeAppID)
 return e
}
func launchNotificationBrowser(b string)error{
 exe:="firefox.exe";sub:=filepath.Join("Mozilla Firefox",exe)
 if b=="chrome"{exe="chrome.exe";sub=filepath.Join("Google","Chrome","Application",exe)}
 // ShellExecute resolves the browser's registered App Paths without a shell command string.
 if e:=shellOpen(exe,"open");e==nil{return nil}
 for _,root:=range []string{os.Getenv("ProgramFiles"),os.Getenv("ProgramFiles(x86)"),os.Getenv("LOCALAPPDATA")}{
  if root==""{continue};path:=filepath.Join(root,sub)
  if st,e:=os.Stat(path);e==nil&&st.Mode().IsRegular(){return shellOpen(path,"open")}
 }
 return errors.New("Clientora browser not installed")
}
