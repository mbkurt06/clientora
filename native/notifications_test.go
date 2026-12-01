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
 d:=time.Date(2026,1,31,9,0,0,0,noticeBerlin);i:=testNotice();i.Due=d.UnixMilli();i.Repeat="monthly"
 want:=time.Date(2026,2,28,9,0,0,0,noticeBerlin).UnixMilli()
 if nextNoticeDue(i)!=want{t.Fatal("monthly end of month incorrect")}
 i.Repeat="none";if nextNoticeDue(i)!=0{t.Fatal("non-recurring reminder repeated")}
}
func TestNoticeOwner(t *testing.T){
 a:="b1234567-1234-1234-1234-123456789abc";b:="a1234567-1234-1234-1234-123456789abc"
 s:=noticeState{Owner:a,Enabled:true}
 if checkNoticeOwner(s,b)==nil||checkNoticeOwner(s,a)!=nil{t.Fatal("profile owner guard failed")}
 s.Enabled=false;if checkNoticeOwner(s,b)!=nil{t.Fatal("disabled empty state cannot be re-bound")}
}

func TestNoticeBerlinDST(t *testing.T){
 i:=testNotice();i.Repeat="daily"
 cases:=[]struct{from,want string}{
 {"2026-03-28T08:00:00Z","2026-03-29T07:00:00Z"},
 {"2026-10-24T07:00:00Z","2026-10-25T08:00:00Z"},
 {"2026-03-28T01:30:00Z","2026-03-29T01:30:00Z"},
 {"2026-10-24T00:30:00Z","2026-10-25T00:30:00Z"},
 }
 for _,c:=range cases{start,err:=time.Parse(time.RFC3339,c.from);if err!=nil{t.Fatal(err)};want,err:=time.Parse(time.RFC3339,c.want);if err!=nil{t.Fatal(err)};i.Due=start.UnixMilli();if nextNoticeDue(i)!=want.UnixMilli(){t.Fatalf("%s: wrong Berlin recurrence",c.from)}}
}

func TestNoticeComputerClock(t *testing.T){
 old:=time.Local;time.Local=time.FixedZone("TestLocal",9*3600);defer func(){time.Local=old}()
 i:=testNotice();i.Repeat="daily";i.ClockMode="local";i.Due=time.Date(2026,3,28,8,0,0,0,time.UTC).UnixMilli()
 if nextNoticeDue(i)!=i.Due+86400000{t.Fatal("computer time mode ignored")}
 i.ClockMode="berlin";if nextNoticeDue(i)!=i.Due+23*3600000{t.Fatal("Berlin clock mode ignored")}
 i.ClockMode="invalid";if validNotificationItem(i){t.Fatal("invalid clock mode accepted")}
}
