package main

import (
 "errors"
 "os"
 "os/exec"
 "runtime"
 "strings"
)

// Only fixed OS settings destinations are allowed. Never execute an extension-supplied command.
func notificationSettingsCommand(platform, desktop string) []string {
 switch platform {
 case "darwin":
  return []string{"/usr/bin/open", "x-apple.systempreferences:com.apple.Notifications-Settings.extension"}
 case "windows":
  return []string{"ms-settings:notifications"}
 case "linux":
  d := strings.ToLower(desktop)
  if strings.Contains(d,"kde") || strings.Contains(d,"plasma") { return []string{"systemsettings","kcm_notifications"} }
  if strings.Contains(d,"gnome") || strings.Contains(d,"unity") { return []string{"gnome-control-center","notifications"} }
 }
 return nil
}

func openNotificationSettings() error {
 args := notificationSettingsCommand(runtime.GOOS, os.Getenv("XDG_CURRENT_DESKTOP"))
 if len(args)==0 { return errors.New("Notification settings unavailable") }
 if runtime.GOOS=="windows" { return openWeb(args[0]) }
 if runtime.GOOS=="darwin" {
  if err:=exec.Command(args[0],args[1:]...).Run();err!=nil {
   return exec.Command("/usr/bin/open","x-apple.systempreferences:com.apple.preference.notifications").Run()
  }
  return nil
 }
 cmd:=exec.Command(args[0],args[1:]...)
 if err:=cmd.Start();err!=nil{return err}
 return cmd.Process.Release()
}
