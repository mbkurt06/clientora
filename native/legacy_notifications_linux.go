package main

import ("errors";"os";"os/exec";"path/filepath")

func removeLegacyNotificationSchedule()error{
 d:=os.Getenv("XDG_CONFIG_HOME");if d==""{h,e:=os.UserHomeDir();if e!=nil{return e};d=filepath.Join(h,".config")}
 dir:=filepath.Join(d,"systemd","user")
 names:=[]string{"clientora-notifications.timer","clientora-notifications.service"}
 found:=false
 for _,n:=range names{if _,e:=os.Lstat(filepath.Join(dir,n));e==nil{found=true}else if !os.IsNotExist(e){return e}}
 if !found{return nil}
 _=exec.Command("systemctl","--user","disable","--now",names[0]).Run()
 var failure error
 for _,n:=range names{if e:=os.Remove(filepath.Join(dir,n));e!=nil&&!os.IsNotExist(e){failure=errors.Join(failure,e)}}
 if e:=exec.Command("systemctl","--user","daemon-reload").Run();e!=nil{failure=errors.Join(failure,e)}
 return failure
}
