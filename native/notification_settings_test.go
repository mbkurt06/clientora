package main

import (
 "reflect"
 "testing"
)

func TestNotificationSettingsCommand(t *testing.T) {
 cases := []struct{platform,desktop string; want []string}{
  {"darwin","",[]string{"/usr/bin/open","x-apple.systempreferences:com.apple.Notifications-Settings.extension"}},
  {"windows","",[]string{"ms-settings:notifications"}},
  {"linux","ubuntu:GNOME",[]string{"gnome-control-center","notifications"}},
  {"linux","KDE",[]string{"systemsettings","kcm_notifications"}},
  {"linux","unknown",nil},
  {"other","",nil},
 }
 for _,c:=range cases {
  if got:=notificationSettingsCommand(c.platform,c.desktop);!reflect.DeepEqual(got,c.want){t.Errorf("%s/%s: got %v want %v",c.platform,c.desktop,got,c.want)}
 }
}
