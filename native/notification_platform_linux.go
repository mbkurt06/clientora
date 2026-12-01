package main

import ("context";"errors";"fmt";"os";"os/exec";"path/filepath";"strings";"time")

func installNotificationBridge(string)error{return nil}
func notificationUnitDir()string{
 d:=os.Getenv("XDG_CONFIG_HOME");if d==""{h,_:=os.UserHomeDir();d=filepath.Join(h,".config")};return filepath.Join(d,"systemd","user")
}
func notificationUnitExec(path string)string{
 return "\""+strings.NewReplacer("\\","\\\\","\"","\\\"","%","%%","$","$$").Replace(path)+"\" --notification-tick"
}
func installNotificationSchedule()error{
 if _,e:=exec.LookPath("systemctl");e!=nil{return errors.New("systemd user session required for background notifications")}
 dir:=notificationUnitDir();if e:=os.MkdirAll(dir,0700);e!=nil{return e}
 path:=filepath.Join(appDir(),helperName());if strings.ContainsAny(path,"\r\n"){return errors.New("Invalid helper path")}
 service:="[Unit]\nDescription=Clientora reminder check\n[Service]\nType=oneshot\nExecStart="+notificationUnitExec(path)+"\n"
 timer:="[Unit]\nDescription=Clientora reminder timer\n[Timer]\nOnCalendar=*-*-* *:*:00\nAccuracySec=5s\nUnit=clientora-notifications.service\n[Install]\nWantedBy=timers.target\n"
 if e:=os.WriteFile(filepath.Join(dir,"clientora-notifications.service"),[]byte(service),0600);e!=nil{return e}
 if e:=os.WriteFile(filepath.Join(dir,"clientora-notifications.timer"),[]byte(timer),0600);e!=nil{return e}
 if out,e:=exec.Command("systemctl","--user","daemon-reload").CombinedOutput();e!=nil{return fmt.Errorf("systemd: %w: %s",e,out)}
 if out,e:=exec.Command("systemctl","--user","enable","--now","clientora-notifications.timer").CombinedOutput();e!=nil{return fmt.Errorf("systemd: %w: %s",e,out)}
 return nil
}
func removeNotificationSchedule()error{
 _=exec.Command("systemctl","--user","disable","--now","clientora-notifications.timer").Run()
 for _,n:=range []string{"clientora-notifications.timer","clientora-notifications.service"}{if e:=os.Remove(filepath.Join(notificationUnitDir(),n));e!=nil&&!os.IsNotExist(e){return e}}
 return exec.Command("systemctl","--user","daemon-reload").Run()
}
func authorizeNotificationPlatform()error{
 if _,e:=exec.LookPath("notify-send");e!=nil{return errors.New("Install libnotify-bin (notify-send)")}
 return nil
}
func postPlatformNotification(b,token,lang string,test bool)error{
 title,body,open,snooze,done:=notificationCopy(lang,b,test)
 path,e:=exec.LookPath("notify-send");if e!=nil{return e}
 args:=[]string{"--app-name=Clientora","--expire-time=60000"}
 help,_:=exec.Command(path,"--help").CombinedOutput()
 actionable:=!test&&strings.Contains(string(help),"--action")
 if actionable{args=append(args,"--action=default="+open,"--action=snooze="+snooze,"--action=done="+done)}
 args=append(args,"--",title,body)
 ctx,cancel:=context.WithTimeout(context.Background(),2*time.Minute);defer cancel()
 out,e:=exec.CommandContext(ctx,path,args...).Output()
 if ctx.Err()!=nil{return nil} // submission may already have occurred: do not duplicate
 if e!=nil{return e}
 if actionable{
  kind:=strings.TrimSpace(string(out));if kind=="default"{kind="open"}
  if kind=="open"||kind=="snooze"||kind=="done"{return notificationActivate(b,token,kind)}
 }
 return nil
}
func launchNotificationBrowser(b string)error{
 names:=[]string{"firefox"};if b=="chrome"{names=[]string{"google-chrome","google-chrome-stable","chromium","chromium-browser"}}
 for _,n:=range names{if path,e:=exec.LookPath(n);e==nil{return exec.Command("systemd-run","--user","--collect","--quiet","--",path).Run()}}
 return errors.New("Clientora browser not installed")
}
