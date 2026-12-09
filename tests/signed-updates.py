import importlib.util, json, pathlib, tempfile, unittest, zipfile, plistlib
spec=importlib.util.spec_from_file_location("publish",pathlib.Path("scripts/publish-signed.py"))
p=importlib.util.module_from_spec(spec);spec.loader.exec_module(p)
class Tests(unittest.TestCase):
    def test_approval(self):
        d={"version":"0.2.2","channel":"unlisted","file":{"status":"public","is_mozilla_signed_extension":False}}
        self.assertTrue(p.approved(d,"0.2.2"))
        d["file"]["status"]="unreviewed";self.assertFalse(p.approved(d,"0.2.2"))
        self.assertFalse(p.approved(None,"0.2.2"))
    def test_policy(self):
        with tempfile.TemporaryDirectory() as t:
            path=pathlib.Path(t);p.policy_files(path)
            s=json.loads((path/"panel-policy.json").read_text())["policies"]["ExtensionSettings"]
            self.assertEqual(list(s),[p.COMPONENTS["panel"][1]])
            self.assertEqual(s[p.COMPONENTS["panel"][1]]["install_url"],p.FEED+"/panel.xpi")
            self.assertEqual(plistlib.loads((path/"Clientora-Panel.mobileconfig").read_bytes())["PayloadScope"],"User")
    def test_verify(self):
        with tempfile.TemporaryDirectory() as t:
            root=pathlib.Path(t);src=root/"src";src.mkdir();guid=p.COMPONENTS["manager"][1]
            m={"version":"0.2.2","browser_specific_settings":{"gecko":{"id":guid,"update_url":p.FEED+"/manager.json"}}}
            (src/"manifest.json").write_text(json.dumps(m));(src/"app.js").write_text("test")
            xpi=root/"test.xpi"
            def write(data):
                with zipfile.ZipFile(xpi,"w") as z:
                    z.write(src/"manifest.json","manifest.json");z.writestr("app.js",data);z.writestr("META-INF/mozilla.rsa","test signature metadata only")
            write("test");self.assertTrue(p.verify_xpi(xpi,src,guid,"0.2.2","manager").startswith("sha256:"))
            write("altered");self.assertRaises(ValueError,p.verify_xpi,xpi,src,guid,"0.2.2","manager")
if __name__=="__main__":unittest.main()
