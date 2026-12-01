package main

import (
 "crypto/rand"
 "encoding/hex"
 "encoding/json"
 "errors"
 "fmt"
 "os"
 "sync"
 "path/filepath"
 "regexp"
 "runtime"
 "sort"
 "strconv"
 "strings"
 "time"
 _ "time/tzdata"
)

// No customer names, titles, URLs, credentials or vault data leave the extension.
const maxNotificationItems = 300
const maxNotificationActions = 600
var noticeID = regexp.MustCompile("^[A-Za-z0-9_-]{1,96}$")
var noticeToken = regexp.MustCompile("^[a-f0-9]{32}$")

type noticeItem struct {
 CID string `json:"cid"`
 RID string `json:"rid"`
 Due int64 `json:"due"`
 FireAt int64 `json:"fireAt"`
 Repeat string `json:"repeat"`
 ClockMode string `json:"clockMode,omitempty"`
 Fired bool `json:"fired"`
}
type noticeEntry struct {
 noticeItem
 Claimed bool `json:"claimed"`
 Accepted bool `json:"accepted"`
 Token string `json:"token,omitempty"`
 RetryAt int64 `json:"retryAt,omitempty"`
 ClaimedAt int64 `json:"claimedAt,omitempty"`
}
type noticeAction struct {
 ID string `json:"id"`
 Kind string `json:"kind"`
 CID string `json:"cid"`
 RID string `json:"rid"`
 Due int64 `json:"due"`
 NextDue int64 `json:"nextDue,omitempty"`
 NextFireAt int64 `json:"nextFireAt,omitempty"`
}
type noticeState struct {
 Owner string `json:"owner"`
 Stopped bool `json:"stopped,omitempty"`
 Enabled bool `json:"enabled"`
 Automatic bool `json:"automatic"`
 Lang string `json:"lang"`
 Entries map[string]noticeEntry `json:"entries"`
 Actions []noticeAction `json:"actions"`
 Error string `json:"error,omitempty"`
}
type noticeRequest struct {
 Owner string `json:"owner"`
 Enabled bool `json:"enabled"`
 Automatic bool `json:"automatic"`
 Lang string `json:"lang"`
 Items []noticeItem `json:"items"`
 Ack []string `json:"ack"`
}
type noticeReply struct {
 Enabled bool `json:"enabled"`
 Automatic bool `json:"automatic"`
 Receipts []noticeItem `json:"receipts"`
 Actions []noticeAction `json:"actions"`
 Error string `json:"error,omitempty"`
}

func notificationBrowser(origin string) string {
 if origin==firefoxID { return "firefox" }
 if strings.HasPrefix(origin,"chrome-extension://"){return "chrome"}
 return ""
}
func validNotificationBrowser(b string)bool{return b=="firefox"||b=="chrome"}
func notificationKey(i noticeItem)string{return i.CID+"/"+i.RID+"/"+strconv.FormatInt(i.Due,10)}
func validNotificationItem(i noticeItem)bool{
 if !noticeID.MatchString(i.CID)||!noticeID.MatchString(i.RID)||i.Due<=0||i.Due>4102444800000||i.FireAt<0||i.FireAt>i.Due||i.Due-i.FireAt>366*24*60*60*1000{return false}
 if i.ClockMode!=""&&i.ClockMode!="berlin"&&i.ClockMode!="local"{return false}
 switch i.Repeat{case "none","daily","weekly","monthly","yearly":return true}
 return false
}
func randomNotificationToken()(string,error){b:=make([]byte,16);if _,e:=rand.Read(b);e!=nil{return "",e};return hex.EncodeToString(b),nil}
func noticePath(b string)string{return filepath.Join(appDir(),"notifications-"+b+".json")}
func readNoticeState(b string)(noticeState,error){
 s:=noticeState{Entries:map[string]noticeEntry{},Actions:[]noticeAction{},Lang:"de"}
 if !validNotificationBrowser(b){return s,errors.New("Invalid notification browser")}
 data,e:=os.ReadFile(noticePath(b));if os.IsNotExist(e){return s,nil};if e!=nil{return s,e}
 if len(data)>4*1024*1024{return s,errors.New("Notification state too large")}
 if e=json.Unmarshal(data,&s);e!=nil{return s,e}
 if s.Entries==nil{s.Entries=map[string]noticeEntry{}}
 return s,nil
}
func writeNoticeState(b string,s noticeState)error{
 data,e:=json.Marshal(s);if e!=nil{return e}
 f,e:=os.CreateTemp(appDir(),".notifications-*");if e!=nil{return e};name:=f.Name();defer os.Remove(name)
 _,e=f.Write(data);if e==nil{e=f.Sync()};ce:=f.Close();if e!=nil{return e};if ce!=nil{return ce}
 return os.Rename(name,noticePath(b))
}
func withNoticeLock(f func()error)error{
 if e:=os.MkdirAll(appDir(),0700);e!=nil{return e}
 file,e:=os.OpenFile(filepath.Join(appDir(),"notifications.lock"),os.O_CREATE|os.O_RDWR,0600);if e!=nil{return e};defer file.Close()
 if e=lockNotificationFile(file);e!=nil{return e};defer unlockNotificationFile(file)
 return f()
}
func checkNoticeOwner(s noticeState,owner string)error{
 if !markerRE.MatchString(owner){return errors.New("Invalid notification owner")}
 if s.Owner!=""&&s.Owner!=owner&&(s.Enabled||len(s.Actions)>0){return errors.New("Notification agent belongs to another browser profile")}
 return nil
}
func noticeReceipt(s noticeState,includeClaimed bool)[]noticeItem{
 r:=[]noticeItem{}
 for _,e:=range s.Entries{if e.Accepted||(includeClaimed&&e.Claimed){r=append(r,e.noticeItem)}}
 return r
}
func appendNoticeReceipts(a,b []noticeItem)[]noticeItem{
 seen:=map[string]bool{}
 out:=[]noticeItem{}
 for _,list:=range [][]noticeItem{a,b}{for _,i:=range list{key:=notificationKey(i);if !seen[key]{seen[key]=true;out=append(out,i)}}}
 return out
}
func noticeResult(s noticeState)noticeReply{return noticeReply{s.Enabled,s.Automatic,noticeReceipt(s,false),s.Actions,s.Error}}

// Preserve the helper's delivery claims and pending actions when the browser
// submits an older snapshot, until the browser has durably saved and acknowledged them.
func mergeNoticeItems(old noticeState,items []noticeItem)map[string]noticeEntry{
 incoming:=map[string]noticeItem{}
 for _,i:=range items{incoming[notificationKey(i)]=i}
 for _,a:=range old.Actions{
  if a.Kind!="snooze"&&a.Kind!="done"{continue}
  key:=notificationKey(noticeItem{CID:a.CID,RID:a.RID,Due:a.Due})
  i,ok:=incoming[key];if !ok{continue}
  delete(incoming,key)
  if a.NextDue>0{i.Due=a.NextDue;i.FireAt=a.NextFireAt;i.Fired=false;incoming[notificationKey(i)]=i}
 }
 result:=map[string]noticeEntry{}
 for key,i:=range incoming{
  if e,ok:=old.Entries[key];ok&&e.FireAt==i.FireAt&&e.Repeat==i.Repeat{
   e.Fired=i.Fired;result[key]=e
  }else{result[key]=noticeEntry{noticeItem:i}}
 }
 return result
}
// Embed IANA rules so Windows/Linux/macOS use the same Berlin civil clock.
var noticeBerlin = func()*time.Location {
 loc,err:=time.LoadLocation("Europe/Berlin");if err!=nil{panic(err)};return loc
}()
// Choose the earlier instant for repeated wall times and move forward through
// nonexistent spring-forward wall times (same policy as the extension).
func noticeCivilWall(wall time.Time,loc *time.Location)time.Time{
 offsets:=map[int]bool{}
 for _,h:=range []int{-36,0,36}{_,offset:=wall.Add(time.Duration(h)*time.Hour).In(loc).Zone();offsets[offset]=true}
 var best,forward time.Time
 var forwardDelta time.Duration
 for offset:=range offsets{
  candidate:=wall.Add(-time.Duration(offset)*time.Second)
  d:=candidate.In(loc)
  actual:=time.Date(d.Year(),d.Month(),d.Day(),d.Hour(),d.Minute(),d.Second(),d.Nanosecond(),time.UTC)
  delta:=actual.Sub(wall)
  if delta==0&&(best.IsZero()||candidate.Before(best)){best=candidate}
  if delta>0&&(forward.IsZero()||delta<forwardDelta){forward=candidate;forwardDelta=delta}
 }
 if !best.IsZero(){return best};if !forward.IsZero(){return forward}
 return time.Date(wall.Year(),wall.Month(),wall.Day(),wall.Hour(),wall.Minute(),wall.Second(),wall.Nanosecond(),loc)
}
func nextNoticeDue(i noticeItem)int64{
 loc:=noticeBerlin;if i.ClockMode=="local"{loc=time.Local}
 d:=time.UnixMilli(i.Due).In(loc)
 wall:=time.Date(d.Year(),d.Month(),d.Day(),d.Hour(),d.Minute(),d.Second(),d.Nanosecond(),time.UTC)
 switch i.Repeat{
 case "daily":wall=wall.AddDate(0,0,1)
 case "weekly":wall=wall.AddDate(0,0,7)
 case "monthly":
  y,m,day:=wall.Date()
  first:=time.Date(y,m+1,1,wall.Hour(),wall.Minute(),wall.Second(),wall.Nanosecond(),time.UTC)
  last:=first.AddDate(0,1,-1).Day();if day>last{day=last};wall=first.AddDate(0,0,day-1)
 case "yearly":wall=wall.AddDate(1,0,0)
 default:return 0
 }
 return noticeCivilWall(wall,loc).UnixMilli()
}

func handleNoticeRequest(origin,action string,raw json.RawMessage)(json.RawMessage,error){
 b:=notificationBrowser(origin);if !validNotificationBrowser(b){return nil,errors.New("Invalid notification browser")}
 var q noticeRequest;if len(raw)==0||json.Unmarshal(raw,&q)!=nil{return nil,errors.New("Invalid notification request")}
 if !markerRE.MatchString(q.Owner){return nil,errors.New("Invalid notification owner")}
 if len(q.Items)>maxNotificationItems||len(q.Ack)>maxNotificationActions{return nil,errors.New("Too many notifications")}
 if action=="notificationReset"{
  title,msg:="Clientora – Benachrichtigungen","Den lokalen Hintergrund-Zeitplan dieses Browsers zurücksetzen? Die Erinnerungen in Clientora und der andere Browser bleiben unverändert."
  if q.Lang=="en"{title,msg="Clientora – Notifications","Reset this browser's local background schedule? Clientora reminders and the other browser remain unchanged."}
  if q.Lang=="tr"{title,msg="Clientora – Bildirimler","Bu tarayıcının yerel arka plan zamanlayıcısı sıfırlansın mı? Clientora hatırlatmaları ve diğer tarayıcı değişmez."}
  if !confirmStep(title,msg){return nil,errCancel}
  e:=withNoticeLock(func()error{
   s:=noticeState{Owner:q.Owner,Lang:"de",Entries:map[string]noticeEntry{},Actions:[]noticeAction{}}
   if e:=writeNoticeState(b,s);e!=nil{return e}
   other:="chrome";if b=="chrome"{other="firefox"}
   if o,err:=readNoticeState(other);err==nil&&!o.Enabled{_ = removeNotificationSchedule()}
   return nil
  })
  if e!=nil{return nil,e};return json.Marshal(noticeReply{})
 }
 if action=="notificationAuthorize"{
  // Check ownership before starting a user-visible permission dialog.
  if e:=withNoticeLock(func()error{s,e:=readNoticeState(b);if e!=nil{return e};return checkNoticeOwner(s,q.Owner)});e!=nil{return nil,e}
  if e:=authorizeNotificationPlatform();e!=nil{return nil,e}
  if e:=withNoticeLock(func()error{s,e:=readNoticeState(b);if e!=nil{return e};if e=checkNoticeOwner(s,q.Owner);e!=nil{return e};s.Stopped=false;return writeNoticeState(b,s)});e!=nil{return nil,e}
  return json.Marshal(noticeReply{})
 }
 if action=="notificationTest"{
  if e:=withNoticeLock(func()error{s,e:=readNoticeState(b);if e!=nil{return e};return checkNoticeOwner(s,q.Owner)});e!=nil{return nil,e}
  if e:=postPlatformNotification(b,"",notificationLanguage(q.Lang),true);e!=nil{return nil,e}
  return json.Marshal(noticeReply{})
 }
 var out noticeReply
 e:=withNoticeLock(func()error{
  s,e:=readNoticeState(b);if e!=nil{return e}
  if e=checkNoticeOwner(s,q.Owner);e!=nil{return e}
  switch action{
  case "notificationStatus":
   out=noticeResult(s);return nil
  case "notificationAck":
   ack:=map[string]bool{};for _,id:=range q.Ack{if !noticeToken.MatchString(id){return errors.New("Invalid action acknowledgement")};ack[id]=true}
   remaining:=[]noticeAction{};for _,a:=range s.Actions{if !ack[a.ID]{remaining=append(remaining,a)}};s.Actions=remaining
  case "notificationSync":
   if q.Enabled&&s.Stopped{return errors.New("Notification agent stopped locally; disable background mode and explicitly enable again")}
   seen:=map[string]bool{}
   for _,i:=range q.Items{if !validNotificationItem(i)||seen[notificationKey(i)]{return errors.New("Invalid or duplicate reminder")};seen[notificationKey(i)]=true}
   before:=noticeReceipt(s,!q.Enabled||!q.Automatic)
   if q.Enabled&&!s.Enabled{if e=installNotificationSchedule();e!=nil{return e}}
   s.Owner=q.Owner;s.Enabled=q.Enabled;s.Automatic=q.Automatic;s.Lang=notificationLanguage(q.Lang)
   if q.Enabled{s.Entries=mergeNoticeItems(s,q.Items)}else{s.Entries=map[string]noticeEntry{};s.Error=""}
   out=noticeResult(s);out.Receipts=appendNoticeReceipts(before,out.Receipts)
   if e=writeNoticeState(b,s);e!=nil{return e}
   if !q.Enabled{
    other:="chrome";if b=="chrome"{other="firefox"}
    if o,err:=readNoticeState(other);err==nil&&!o.Enabled{_ = removeNotificationSchedule()}
   }
   return nil
  default:return errors.New("Unknown notification operation")
  }
  out=noticeResult(s)
  return writeNoticeState(b,s)
 })
 if e!=nil{return nil,e};return json.Marshal(out)
}

func notificationLanguage(s string)string{if s=="tr"||s=="en"{return s};return "de"}
func notificationCopy(lang,b string,test bool)(title,body,open,snooze,done string){
 title="Clientora Chrome";if b=="firefox"{title="Clientora Firefox"}
 switch lang{
 case "tr":body="Bir hatırlatmanız var. Ayrıntılar için Clientora'yı açın.";open="Aç";snooze="1 saat ertele";done="Tamamlandı";if test{body="Clientora test bildirimi."}
 case "en":body="A reminder is due. Open Clientora for details.";open="Open";snooze="Snooze 1h";done="Done";if test{body="Clientora test notification."}
 default:body="Eine Erinnerung ist fällig. Details in Clientora öffnen.";open="Öffnen";snooze="1 Stunde später";done="Erledigt";if test{body="Clientora Test-Benachrichtigung."}
 };return
}
func claimNotice(b string,now int64)(string,error){
 var token string
 e:=withNoticeLock(func()error{
  s,e:=readNoticeState(b);if e!=nil{return e};if !s.Enabled||!s.Automatic{return nil}
  // A crash between reserving and submitting a notification is ambiguous.
  // Never resend an ambiguous claim; the due item remains in the dashboard.
  for _,item:=range s.Entries{if item.Claimed&&!item.Accepted&&item.ClaimedAt>0&&item.ClaimedAt<now-10*60*1000{s.Error="Notification delivery could not be confirmed";break}}
  keys:=[]string{};for k,i:=range s.Entries{if !i.Fired&&!i.Claimed&&i.FireAt<=now&&i.RetryAt<=now{keys=append(keys,k)}}
  if len(keys)==0{if s.Error!=""{return writeNoticeState(b,s)};return nil}
  sort.Slice(keys,func(i,j int)bool{return s.Entries[keys[i]].FireAt<s.Entries[keys[j]].FireAt})
  item:=s.Entries[keys[0]];token,e=randomNotificationToken();if e!=nil{return e}
  item.Claimed=true;item.Token=token;item.ClaimedAt=now;s.Entries[keys[0]]=item
  return writeNoticeState(b,s)
 });return token,e
}
func notificationTick()error{
 var first error
 var wg sync.WaitGroup
 // Keep the scheduled process alive until notification submissions complete:
 // systemd/launchd may terminate detached children when their service exits.
 for _,b:=range []string{"firefox","chrome"}{
  for i:=0;i<8;i++{
   token,e:=claimNotice(b,time.Now().UnixMilli());if e!=nil{if first==nil{first=e};break};if token==""{break}
   if runtime.GOOS=="linux"{wg.Add(1);go func(browser,token string){defer wg.Done();_ = deliverNotice(browser,token)}(b,token)}else{_ = deliverNotice(b,token)}
  }
 }
 wg.Wait();return first
}
func finishNotice(b,token string,sendError error)error{
 return withNoticeLock(func()error{
  s,e:=readNoticeState(b);if e!=nil{return e}
  for k,i:=range s.Entries{if i.Token!=token{continue}
   if sendError==nil{i.Accepted=true;s.Error=""}else{i.Claimed=false;i.Accepted=false;i.Token="";i.RetryAt=time.Now().Add(5*time.Minute).UnixMilli();s.Error="OS notification delivery failed"}
   s.Entries[k]=i;return writeNoticeState(b,s)
  };return nil
 })
}
func deliverNotice(b,token string)error{
 if !validNotificationBrowser(b)||!noticeToken.MatchString(token){return errors.New("Invalid notification token")}
 lang:="";active:=false
 e:=withNoticeLock(func()error{
  s,e:=readNoticeState(b);if e!=nil{return e}
  if !s.Enabled||!s.Automatic{return nil}
  for _,i:=range s.Entries{if i.Token==token&&i.Claimed&&!i.Accepted&&!i.Fired{lang=s.Lang;active=true;break}}
  return nil
 });if e!=nil{return e};if !active{return nil}
 e=postPlatformNotification(b,token,lang,false)
 if f:=finishNotice(b,token,e);f!=nil{return f};return e
}
func notificationActivate(b,token,kind string)error{
 if !validNotificationBrowser(b)||!noticeToken.MatchString(token)||(kind!="open"&&kind!="snooze"&&kind!="done"){return errors.New("Invalid notification action")}
 launch:=false
 e:=withNoticeLock(func()error{
  s,e:=readNoticeState(b);if e!=nil{return e};if !s.Enabled||!s.Automatic{return nil}
  for k,i:=range s.Entries{
   if i.Token!=token||!i.Claimed{continue}
   if len(s.Actions)>=maxNotificationActions{return errors.New("Notification action queue full")}
   actionID,e:=randomNotificationToken();if e!=nil{return e}
   a:=noticeAction{ID:actionID,Kind:kind,CID:i.CID,RID:i.RID,Due:i.Due}
   i.Token="";i.Accepted=true;s.Entries[k]=i
   if kind=="snooze"{a.NextDue=time.Now().Add(time.Hour).UnixMilli();a.NextFireAt=a.NextDue}
   if kind=="done"{a.NextDue=nextNoticeDue(i.noticeItem);if a.NextDue>0{a.NextFireAt=a.NextDue-(i.Due-i.FireAt)}}
   if kind!="open"{
    delete(s.Entries,k)
    if a.NextDue>0{next:=i.noticeItem;next.Due=a.NextDue;next.FireAt=a.NextFireAt;next.Fired=false;if validNotificationItem(next){s.Entries[notificationKey(next)]=noticeEntry{noticeItem:next}}}
   }else{launch=true}
   s.Actions=append(s.Actions,a);return writeNoticeState(b,s)
  };return nil
 });if e!=nil{return e};if launch{return launchNotificationBrowser(b)};return nil
}
func notificationURI(uri string)error{
 const prefix="clientora-notification://"
 if !strings.HasPrefix(uri,prefix){return errors.New("Invalid notification URI")}
 p:=strings.Split(strings.TrimPrefix(uri,prefix),"/")
 if len(p)!=3{return errors.New("Invalid notification URI")}
 return notificationActivate(p[0],p[1],p[2])
}
func stopNoticeBrowser(b string)error{
 if !validNotificationBrowser(b){return errors.New("Invalid notification browser")}
 return withNoticeLock(func()error{
  s,e:=readNoticeState(b);if e!=nil{return e}
  s.Enabled=false;s.Automatic=false;s.Stopped=true;s.Entries=map[string]noticeEntry{};s.Actions=[]noticeAction{};s.Error=""
  if e=writeNoticeState(b,s);e!=nil{return e}
  other:="chrome";if b=="chrome"{other="firefox"}
  if o,err:=readNoticeState(other);err==nil&&!o.Enabled{return removeNotificationSchedule()}
  return nil
 })
}
func notificationCLI(args []string)(bool,error){
 if len(args)==2&&args[0]=="--notification-stop"{return true,stopNoticeBrowser(args[1])}
 if len(args)==1&&args[0]=="--notification-tick"{return true,notificationTick()}
 if len(args)==4&&args[0]=="--notification-action"{return true,notificationActivate(args[1],args[2],args[3])}
 if len(args)==2&&args[0]=="--notification-uri"{return true,notificationURI(args[1])}
 if len(args)>0&&strings.HasPrefix(args[0],"--notification-"){return true,fmt.Errorf("Invalid notification arguments")}
 return false,nil
}
