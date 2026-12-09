package main

import ("errors";"os/exec")

func removeLegacyNotificationSchedule()error{
 const task="Clientora Notifications"
 var failure error
 if exec.Command("schtasks.exe","/Query","/TN",task).Run()==nil{failure=exec.Command("schtasks.exe","/Delete","/TN",task,"/F").Run()}
 for _,key:=range []string{`HKCU\Software\Classes\clientora-notification`,`HKCU\Software\Classes\AppUserModelId\Clientora.Helper.Notifications`}{
  if exec.Command("reg.exe","query",key).Run()==nil{failure=errors.Join(failure,exec.Command("reg.exe","delete",key,"/f").Run())}
 }
 return failure
}
