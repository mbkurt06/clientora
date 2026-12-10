package main
import("archive/zip";"bytes";"encoding/xml";"io";"testing")
func TestCustomerBlankOfficeFiles(t *testing.T){
 for _,ext:=range []string{".docx",".xlsx"}{
  data,e:=customerBlankFile(ext);if e!=nil{t.Fatal(e)}
  z,e:=zip.NewReader(bytes.NewReader(data),int64(len(data)));if e!=nil{t.Fatal(e)}
  found:=map[string]bool{}
  for _,f:=range z.File{found[f.Name]=true;r,e:=f.Open();if e!=nil{t.Fatal(e)};d:=xml.NewDecoder(r);for{_,e=d.Token();if e==io.EOF{break};if e!=nil{r.Close();t.Fatal(f.Name,e)}};r.Close()}
  if !found["[Content_Types].xml"]||!found["_rels/.rels"]||ext==".docx"&&!found["word/document.xml"]||ext==".xlsx"&&(!found["xl/workbook.xml"]||!found["xl/worksheets/sheet1.xml"]){t.Fatal(found)}
 }
 for _,ext:=range []string{".txt",".csv"}{if data,e:=customerBlankFile(ext);e!=nil||len(data)!=0{t.Fatal(ext,e)}}
 if _,e:=customerBlankFile(".exe");e==nil{t.Fatal("unsupported file")}
}
