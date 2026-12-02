package main

import ("errors";"os";"os/exec";"path/filepath";"strconv")

// Remove only artifacts installed by older Clientora notification helpers.
func removeLegacyNotificationSchedule()error{
 h,e:=os.UserHomeDir();if e!=nil{return e}
 label:="com.clientora.notifications"
 _=exec.Command("/bin/launchctl","bootout","gui/"+strconv.Itoa(os.Getuid())+"/"+label).Run()
 e=os.Remove(filepath.Join(h,"Library","LaunchAgents",label+".plist"));if os.IsNotExist(e){e=nil}
 return errors.Join(e,os.RemoveAll(filepath.Join(appDir(),"Clientora Notifications.app")))
}
