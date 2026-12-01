package main

import ("bytes";"context";"encoding/xml";"errors";"fmt";"os";"os/exec";"path/filepath";"strconv";"time")

const notificationLaunchLabel="com.clientora.notifications"
func notificationLaunchPath()string{h,_:=os.UserHomeDir();return filepath.Join(h,"Library","LaunchAgents",notificationLaunchLabel+".plist")}
func notificationLaunchTarget()string{return "gui/"+strconv.Itoa(os.Getuid())+"/"+notificationLaunchLabel}
func installNotificationSchedule()error{
 path:=notificationLaunchPath();if e:=os.MkdirAll(filepath.Dir(path),0700);e!=nil{return e}
 var escaped bytes.Buffer;_ = xml.EscapeText(&escaped,[]byte(filepath.Join(appDir(),helperName())))
 plist:="<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n<!DOCTYPE plist PUBLIC \"-//Apple//DTD PLIST 1.0//EN\" \"http://www.apple.com/DTDs/PropertyList-1.0.dtd\">\n<plist version=\"1.0\"><dict><key>Label</key><string>"+notificationLaunchLabel+"</string><key>ProgramArguments</key><array><string>"+escaped.String()+"</string><string>--notification-tick</string></array><key>StartInterval</key><integer>60</integer><key>RunAtLoad</key><true/><key>LimitLoadToSessionType</key><string>Aqua</string></dict></plist>"
 if e:=os.WriteFile(path,[]byte(plist),0600);e!=nil{return e}
 if exec.Command("/bin/launchctl","print",notificationLaunchTarget()).Run()==nil{return nil}
 if out,e:=exec.Command("/bin/launchctl","bootstrap","gui/"+strconv.Itoa(os.Getuid()),path).CombinedOutput();e!=nil{return fmt.Errorf("Notification LaunchAgent: %w: %s",e,out)}
 return nil
}
func removeNotificationSchedule()error{
 _=exec.Command("/bin/launchctl","bootout",notificationLaunchTarget()).Run()
 e:=os.Remove(notificationLaunchPath());if os.IsNotExist(e){return nil};return e
}
func notificationBridgePath()string{return filepath.Join(appDir(),"Clientora Notifications.app")}
func installNotificationBridge(source string)error{
 bundled:=filepath.Join(filepath.Dir(source),"..","Resources","Clientora Notifications.app")
 if !existsDir(bundled){return nil} // local development builds can lack the optional companion
 tmp,e:=os.MkdirTemp(appDir(),".notification-bridge-*");if e!=nil{return e};defer os.RemoveAll(tmp)
 copyPath:=filepath.Join(tmp,"Clientora Notifications.app")
 if out,e:=exec.Command("/usr/bin/ditto",bundled,copyPath).CombinedOutput();e!=nil{return fmt.Errorf("Copy notification app: %w: %s",e,out)}
 if e=os.RemoveAll(notificationBridgePath());e!=nil{return e}
 return os.Rename(copyPath,notificationBridgePath())
}
func runNotificationBridge(timeout time.Duration,args ...string)error{
 path:=filepath.Join(notificationBridgePath(),"Contents","MacOS","clientora-notifications")
 if _,e:=os.Stat(path);e!=nil{return errors.New("Install the new Clientora notification Helper package")}
 ctx,cancel:=context.WithTimeout(context.Background(),timeout);defer cancel()
 if out,e:=exec.CommandContext(ctx,path,args...).CombinedOutput();e!=nil{return fmt.Errorf("macOS notification app: %w: %s",e,out)};return nil
}
func authorizeNotificationPlatform()error{return runNotificationBridge(2*time.Minute,"--authorize")}
func postPlatformNotification(b,token,lang string,test bool)error{
 kind:="reminder";if test{kind="test"}
 return runNotificationBridge(20*time.Second,"--notify",b,token,lang,kind)
}
func launchNotificationBrowser(b string)error{
 name:="Firefox";if b=="chrome"{name="Google Chrome"}
 return exec.Command("/usr/bin/open","-a",name).Run()
}
