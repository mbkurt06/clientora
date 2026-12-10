import importlib.util, json, pathlib, tempfile, unittest, zipfile, plistlib, threading
spec=importlib.util.spec_from_file_location("publish",pathlib.Path("scripts/publish-signed.py"))
p=importlib.util.module_from_spec(spec);spec.loader.exec_module(p)
class Tests(unittest.TestCase):
    def test_approval(self):
        d={"version":"0.2.2","channel":"unlisted","file":{"status":"public","is_mozilla_signed_extension":False}}
        self.assertTrue(p.approved(d,"0.2.2"))
        d["file"]["status"]="unreviewed";self.assertFalse(p.approved(d,"0.2.2"))
        self.assertFalse(p.approved(None,"0.2.2"))
    def test_parallel_preparations(self):
        started=threading.Event()
        release=threading.Event()
        def prepare(component):
            if component=="manager":
                started.set()
                if not release.wait(5): raise TimeoutError("panel did not complete independently")
                return "manager ready"
            if not started.wait(5): raise TimeoutError("manager never started")
            return "panel ready"
        results=p.completed_preparations(["manager","panel"],prepare)
        try:
            item,future=next(results)
            self.assertEqual(item,"panel")
            self.assertEqual(future.result(),"panel ready")
        finally:
            release.set()
        item,future=next(results)
        self.assertEqual((item,future.result()),("manager","manager ready"))
        self.assertRaises(StopIteration,next,results)
    def test_parallel_failure_isolated(self):
        def prepare(component):
            if component=="manager": raise ValueError("pending")
            return "panel ready"
        results=dict(p.completed_preparations(["manager","panel"],prepare))
        self.assertEqual(results["panel"].result(),"panel ready")
        self.assertRaises(ValueError,results["manager"].result)
    def test_policy(self):
        with tempfile.TemporaryDirectory() as t:
            path=pathlib.Path(t);url="https://github.com/"+p.REPO+"/releases/download/profiles-panel-v0.2.6/Clientora-panel-0.2.6.xpi";p.policy_files(path,url)
            s=json.loads((path/"panel-policy.json").read_text())["policies"]["ExtensionSettings"]
            self.assertEqual(list(s),[p.COMPONENTS["panel"][1]])
            self.assertEqual(s[p.COMPONENTS["panel"][1]]["install_url"],url)
            self.assertFalse(s[p.COMPONENTS["panel"][1]]["updates_disabled"])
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
            (src/".amo-upload-uuid").write_text("local upload tracker")
            self.assertTrue(p.verify_xpi(xpi,src,guid,"0.2.2","manager").startswith("sha256:"))
            write("altered");self.assertRaises(ValueError,p.verify_xpi,xpi,src,guid,"0.2.2","manager")
            write("test")
            with zipfile.ZipFile(xpi,"a") as z: z.writestr("unexpected.js","test")
            with self.assertRaisesRegex(ValueError,"extra=.*unexpected.js"):
                p.verify_xpi(xpi,src,guid,"0.2.2","manager")
if __name__=="__main__":unittest.main()
