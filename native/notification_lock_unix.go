//go:build darwin || linux

package main

import ("os";"syscall")
func lockNotificationFile(f *os.File)error{for{e:=syscall.Flock(int(f.Fd()),syscall.LOCK_EX);if e!=syscall.EINTR{return e}}}
func unlockNotificationFile(f *os.File){_ = syscall.Flock(int(f.Fd()),syscall.LOCK_UN)}
