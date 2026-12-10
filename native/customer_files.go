package main

import (
 "archive/zip"
 "bytes"
 "crypto/sha256"
 "encoding/base64"
 "encoding/hex"
 "encoding/json"
 "errors"
 "io"
 "os"
 "path/filepath"
 "strings"
 "time"
)

// Each upload is bound to the pairing token, customer path and random ID.
// No manager-wide upload handle is accepted by the viewer.
func customerUploadStage(c config,b hubBinding,q request)(string,error){
 if _,e:=tokenHash(q.Upload);e!=nil{return "",e}
 raw,e:=json.Marshal([]any{q.Token,b.Marker,b.ClientID,b.Parts,q.Parts,q.Upload});if e!=nil{return "",e}
 sum:=sha256.Sum256(raw)
 return ffStage(c,hex.EncodeToString(sum[:]))
}
func customerFileTarget(c config,b hubBinding,q request)(string,error){
 if len(q.Parts)==0{return "",errors.New("Dateiname erforderlich")}
 name:=q.Parts[len(q.Parts)-1]
 if !allowed[strings.ToLower(filepath.Ext(name))]{return "",errors.New("Nicht unterstützter Dateityp")}
 // Avoid Windows reserved device names, even on macOS.
 stem:=strings.ToUpper(strings.TrimSpace(strings.SplitN(name,".",2)[0]))
 if stem=="CON"||stem=="PRN"||stem=="AUX"||stem=="NUL"||len(stem)==4&&(strings.HasPrefix(stem,"COM")||strings.HasPrefix(stem,"LPT"))&&stem[3]>='0'&&stem[3]<='9'{return "",errors.New("Ungültiger Dateiname")}
 parts,e:=scopedParts(b,q.Parts);if e!=nil{return "",e}
 if _,e=resolve(c,request{Action:"openFolder",Marker:b.Marker,Parts:parts[:len(parts)-1]});e!=nil{return "",e}
 return ffPath(c,parts,true)
}
func customerNewTarget(p string)error{
 if _,e:=os.Lstat(p);e==nil{return errors.New("Datei existiert bereits – bitte anderen Namen wählen")}else if !os.IsNotExist(e){return e};return nil
}
// Publish complete files without ever replacing an existing entry.
func customerPublish(c config,b hubBinding,q request,src io.Reader)(json.RawMessage,error){
 p,e:=customerFileTarget(c,b,q);if e!=nil{return nil,e}
 if e=customerNewTarget(p);e!=nil{return nil,e}
 tmp,e:=os.CreateTemp(filepath.Dir(p),".clientora-upload-");if e!=nil{return nil,e}
 defer os.Remove(tmp.Name())
 n,e:=io.Copy(tmp,io.LimitReader(src,ffMaxFile+1));if e==nil&&n>ffMaxFile{e=errors.New("Datei größer als 64 MB")}
 if e==nil{e=tmp.Sync()};ce:=tmp.Close();if e==nil{e=ce};if e!=nil{return nil,e}
 if _,e=hubGet(q.Token);e!=nil{return nil,e}
 again,e:=customerFileTarget(c,b,q);if e!=nil||!samePath(again,p){return nil,errors.New("Dateiziel geändert")}
 if e=os.Link(tmp.Name(),p);e!=nil{return nil,e}
 return jsonResult(true)
}
func customerFileWrite(c config,b hubBinding,q request)(json.RawMessage,error){
 p,e:=customerFileTarget(c,b,q);if e!=nil{return nil,e}
 if q.Action=="customerFileCreate"{
  data,e:=customerBlankFile(strings.ToLower(filepath.Ext(p)));if e!=nil{return nil,e}
  return customerPublish(c,b,q,bytes.NewReader(data))
 }
 if q.Action=="customerUploadBegin"{
  if e=customerNewTarget(p);e!=nil{return nil,e}
  q.Upload,e=randomHex(32);if e!=nil{return nil,e}
  stage,e:=customerUploadStage(c,b,q);if e!=nil{return nil,e}
  f,e:=os.OpenFile(stage,os.O_CREATE|os.O_EXCL|os.O_WRONLY,0600);if e!=nil{return nil,e}
  if e=f.Close();e!=nil{_ = os.Remove(stage);return nil,e};return jsonResult(q.Upload)
 }
 stage,e:=customerUploadStage(c,b,q);if e!=nil{return nil,e}
 if q.Action=="customerUploadAbort"{e=os.Remove(stage);if os.IsNotExist(e){e=nil};return nil,e}
 st,e:=os.Lstat(stage);if e!=nil||!st.Mode().IsRegular()||st.Size()>ffMaxFile||time.Since(st.ModTime())>time.Hour{return nil,errors.New("Ungültiger oder abgelaufener Upload")}
 switch q.Action{
 case "customerUploadChunk":
  chunk,e:=base64.StdEncoding.DecodeString(q.Chunk);if e!=nil||len(chunk)==0||len(chunk)>ffChunk||q.Offset<0||q.Offset>ffMaxFile-int64(len(chunk))||q.Offset!=st.Size(){return nil,errors.New("Ungültiger Dateiblock")}
  f,e:=os.OpenFile(stage,os.O_WRONLY|os.O_APPEND,0600);if e!=nil{return nil,e};defer f.Close()
  info,e:=f.Stat();if e!=nil||info.Size()!=q.Offset||!os.SameFile(st,info){return nil,errors.New("Upload wurde geändert")}
  n,e:=f.Write(chunk);if e!=nil{return nil,e};if n!=len(chunk){return nil,io.ErrShortWrite};return jsonResult(true)
 case "customerUploadCommit":
  if q.Offset!=st.Size(){return nil,errors.New("Upload unvollständig")}
  f,e:=os.Open(stage);if e!=nil{return nil,e}
  info,e:=f.Stat();if e!=nil||!os.SameFile(st,info){f.Close();return nil,errors.New("Upload wurde geändert")}
  result,e:=customerPublish(c,b,q,f);f.Close();if e==nil{_ = os.Remove(stage)};return result,e
 }
 return nil,errors.New("Ungültige Dateiaktion")
}
func customerBlankFile(ext string)([]byte,error){
 if ext==".txt"||ext==".csv"{return []byte{},nil}
 const typesStart=`<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>`
 const relStart=`<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">`
 const relType="http://schemas.openxmlformats.org/officeDocument/2006/relationships/"
 var files map[string]string
 switch ext{
 case ".docx":
  files=map[string]string{
   "[Content_Types].xml":typesStart+`<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>`,
   "_rels/.rels":relStart+`<Relationship Id="rId1" Type="`+relType+`officeDocument" Target="word/document.xml"/></Relationships>`,
   "word/document.xml":`<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p/><w:sectPr/></w:body></w:document>`,
  }
 case ".xlsx":
  files=map[string]string{
   "[Content_Types].xml":typesStart+`<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>`,
   "_rels/.rels":relStart+`<Relationship Id="rId1" Type="`+relType+`officeDocument" Target="xl/workbook.xml"/></Relationships>`,
   "xl/workbook.xml":`<?xml version="1.0" encoding="UTF-8"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Tabelle1" sheetId="1" r:id="rId1"/></sheets></workbook>`,
   "xl/_rels/workbook.xml.rels":relStart+`<Relationship Id="rId1" Type="`+relType+`worksheet" Target="worksheets/sheet1.xml"/></Relationships>`,
   "xl/worksheets/sheet1.xml":`<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData/></worksheet>`,
  }
 default:return nil,errors.New("Dateityp kann nicht neu erstellt werden")
 }
 var buf bytes.Buffer;z:=zip.NewWriter(&buf)
 for name,body:=range files{w,e:=z.Create(name);if e!=nil{return nil,e};if _,e=io.WriteString(w,body);e!=nil{return nil,e}}
 if e:=z.Close();e!=nil{return nil,e};return buf.Bytes(),nil
}
