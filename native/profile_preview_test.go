package main
import("testing";"path/filepath";"reflect";"bytes";"encoding/json";"encoding/binary")
func TestFirefoxProfileArguments(t *testing.T){dir:=filepath.Join(t.TempDir(),"customer");got,e:=firefoxProfileArgs(dir,[]string{"https://example.org/"});want:=[]string{"-new-instance","-profile",dir,"-new-window","https://example.org/"};if e!=nil||!reflect.DeepEqual(got,want){t.Fatal(got,e)};if _,e=firefoxProfileArgs(dir,[]string{"-safe-mode"});e==nil{t.Fatal("unsafe flag")}}
func TestViewerCannotManage(t *testing.T){for _,action:=range []string{"fsRoot","openProfile","hubPublish","hubPairCode","fsRead"}{var in,out bytes.Buffer;raw,_:=json.Marshal(request{Action:action});_ = binary.Write(&in,binary.LittleEndian,uint32(len(raw)));in.Write(raw);viewerNative(&in,&out);var size uint32;_ = binary.Read(&out,binary.LittleEndian,&size);var res response;if e:=json.Unmarshal(out.Bytes(),&res);e!=nil||res.OK||res.Error==""{t.Fatal(action,res,e)}}}

func TestScopedDocumentParts(t *testing.T){b:=hubBinding{Parts:[]string{"Kunden","000001_A"}};p,e:=scopedParts(b,[]string{"Brief.pdf"});if e!=nil||!reflect.DeepEqual(p,[]string{"Kunden","000001_A","Dokumente","Brief.pdf"}){t.Fatal(p,e)};for _,bad:=range []string{"..","../B","C:\\","/B",".clientora-upload-x"}{if _,e=scopedParts(b,[]string{bad});e==nil{t.Fatal("escaped document scope",bad)}}}

func TestProfileLaunchEnvironment(t *testing.T){
 got:=profileLaunchEnv([]string{"PATH=/bin","XRE_PROFILE_PATH=main","MOZ_APP_SILENT_START=1","CLIENTORA_LAUNCH_TICKET=old"},"new")
 if !reflect.DeepEqual(got,[]string{"PATH=/bin","CLIENTORA_LAUNCH_TICKET=new"}){t.Fatal(got)}
}
func TestLaunchTicketIdentity(t *testing.T){
 ticket:=launchTicket{Nonce:"nonce",PID:123,Marker:"12345678-1234-1234-1234-123456789abc",ClientID:"11111111-1111-1111-1111-111111111111",Expires:200}
 if !validLaunchTicket(ticket,"nonce",123,100)||validLaunchTicket(ticket,"nonce",124,100)||validLaunchTicket(ticket,"wrong",123,100)||validLaunchTicket(ticket,"nonce",123,200){t.Fatal("launch ticket identity/expiry validation")}
}

func TestMacProfileWindowCommand(t *testing.T){
 dir:=filepath.Join(t.TempDir(),"customer")
 got,e:=firefoxWindowArgs(dir,nil,false)
 want:=[]string{"-profile",dir,"-new-window","about:newtab"}
 if e!=nil||!reflect.DeepEqual(got,want){t.Fatal(got,e)}
 got,e=firefoxWindowArgs(dir,[]string{"https://example.org/"},false)
 want=[]string{"-profile",dir,"-new-window","https://example.org/"}
 if e!=nil||!reflect.DeepEqual(got,want){t.Fatal(got,e)}
 if _,e=firefoxWindowArgs(dir,[]string{"-profile"},false);e==nil{t.Fatal("unsafe command")}
}
