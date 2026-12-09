package main

import ("encoding/json";"testing")

func TestRetiredNotificationScheduleRejectsEnable(t *testing.T){
 for _,raw:=range []string{`{"enabled":true,"automatic":false}`,`{"enabled":false,"automatic":true}`,`nullx`}{
  if _,e:=retiredNotificationRequest("notificationSync",json.RawMessage(raw));e==nil{t.Fatal("retired notification schedule was accepted")}
 }
 reply,e:=retiredNotificationRequest("notificationStatus",nil);if e!=nil{t.Fatal(e)}
 var result struct{Enabled bool;Automatic bool}
 if e=json.Unmarshal(reply,&result);e!=nil||result.Enabled||result.Automatic{t.Fatal("expected disabled compatibility response",e)}
}
