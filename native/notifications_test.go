package main
import("testing";"time")

func testNotice()noticeItem{return noticeItem{CID:"customer",RID:"reminder",Due:1700000000000,FireAt:1699999940000,Repeat:"daily"}}
func TestNoticeValidation(t *testing.T){
 i:=testNotice();if !validNotificationItem(i){t.Fatal("valid reminder rejected")}
 i.CID="../other";if validNotificationItem(i){t.Fatal("unsafe ID accepted")};i=testNotice();i.FireAt=i.Due+1;if validNotificationItem(i){t.Fatal("invalid trigger accepted")}
 if notificationURI("https://example.com") == nil || notificationURI("clientora-notification://firefox/../../open")==nil{t.Fatal("unsafe action accepted")}
}
func TestNoticeMergeDeliveryAndActions(t *testing.T){
 i:=testNotice();key:=notificationKey(i)
 old:=noticeState{Entries:map[string]noticeEntry{key:{noticeItem:i,Claimed:true,Accepted:true,Token:"abc"}}}
 merged:=mergeNoticeItems(old,[]noticeItem{i})
 if !merged[key].Claimed||!merged[key].Accepted||merged[key].Token!="abc"{t.Fatal("delivery state lost")}
 old.Actions=[]noticeAction{{Kind:"snooze",CID:i.CID,RID:i.RID,Due:i.Due,NextDue:i.Due+3600000,NextFireAt:i.Due+3600000}}
 merged=mergeNoticeItems(old,[]noticeItem{i})
 if _,ok:=merged[key];ok{t.Fatal("old reminder resurrected")}
 next:=i;next.Due+=3600000;next.FireAt=next.Due
 if e,ok:=merged[notificationKey(next)];!ok||e.Claimed||e.Fired{t.Fatal("snoozed reminder missing")}
 old.Actions=append(old.Actions,noticeAction{Kind:"done",CID:i.CID,RID:i.RID,Due:next.Due})
 if len(mergeNoticeItems(old,[]noticeItem{i}))!=0{t.Fatal("completed reminder resurrected")}
 if len(mergeNoticeItems(old,nil))!=0{t.Fatal("deleted reminder resurrected")}
}
func TestNoticeRepeat(t *testing.T){
 d:=time.Date(2026,1,31,9,0,0,0,time.Local);i:=testNotice();i.Due=d.UnixMilli();i.Repeat="monthly"
 want:=time.Date(2026,2,28,9,0,0,0,time.Local).UnixMilli()
 if nextNoticeDue(i)!=want{t.Fatal("monthly end of month incorrect")}
 i.Repeat="none";if nextNoticeDue(i)!=0{t.Fatal("non-recurring reminder repeated")}
}
func TestNoticeOwner(t *testing.T){
 a:="b1234567-1234-1234-1234-123456789abc";b:="a1234567-1234-1234-1234-123456789abc"
 s:=noticeState{Owner:a,Enabled:true}
 if checkNoticeOwner(s,b)==nil||checkNoticeOwner(s,a)!=nil{t.Fatal("profile owner guard failed")}
 s.Enabled=false;if checkNoticeOwner(s,b)!=nil{t.Fatal("disabled empty state cannot be re-bound")}
}
