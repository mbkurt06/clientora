package main
import ("os";"syscall";"unsafe")
var notificationKernel32=syscall.NewLazyDLL("kernel32.dll")
var notificationLockProc=notificationKernel32.NewProc("LockFileEx")
var notificationUnlockProc=notificationKernel32.NewProc("UnlockFileEx")
func lockNotificationFile(f *os.File)error{
 var o syscall.Overlapped
 r,_,e:=notificationLockProc.Call(f.Fd(),2,0,1,0,uintptr(unsafe.Pointer(&o)))
 if r==0{return e};return nil
}
func unlockNotificationFile(f *os.File){
 var o syscall.Overlapped
 _,_,_=notificationUnlockProc.Call(f.Fd(),0,1,0,uintptr(unsafe.Pointer(&o)))
}
