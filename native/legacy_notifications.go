package main

import ("encoding/json";"errors")

// Older extension versions may ask the helper to disable an existing schedule.
// Do not accept new schedules or send notifications in the Lite-only helper.
func retiredNotificationRequest(action string, raw json.RawMessage)(json.RawMessage,error){
 if action=="notificationSync"{
  var q struct{Enabled bool `json:"enabled"`; Automatic bool `json:"automatic"`}
  if len(raw)==0||json.Unmarshal(raw,&q)!=nil||q.Enabled||q.Automatic{return nil,errors.New("Notifications are not available in Clientora Lite")}
 }
 if action=="notificationSync"||action=="notificationReset"{
  if e:=removeLegacyNotificationSchedule();e!=nil{return nil,e}
 }
 return json.RawMessage(`{"enabled":false,"automatic":false,"receipts":[],"actions":[]}`),nil
}
