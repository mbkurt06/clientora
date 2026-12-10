"""Publish approved AMO unlisted XPIs only. No secret values in outputs or git."""
import base64, hashlib, hmac, json, os, pathlib, plistlib, re, secrets, shutil, subprocess, sys, tempfile, time, urllib.error, urllib.parse, urllib.request, zipfile

from concurrent.futures import ThreadPoolExecutor, as_completed

REPO = "mbkurt06/clientora"
FEED = "https://raw.githubusercontent.com/" + REPO + "/profiles-updates"
AMO = "https://addons.mozilla.org"
COMPONENTS = {"manager": ("Firefox-Erweiterung", "clientora-profiles@clientora.local"),
              "panel": ("profile-panel", "clientora-profile-panel@clientora.local")}

def version_tuple(v):
    if not isinstance(v, str) or not re.fullmatch(r"[0-9]+\.[0-9]+\.[0-9]+", v):
        raise ValueError("Expected three-part version")
    return tuple(map(int, v.split(".")))

def b64(data):
    return base64.urlsafe_b64encode(data).rstrip(b"=")
def jwt():
    now = int(time.time())
    header = b64(b'{"alg":"HS256","typ":"JWT"}')
    payload = b64(json.dumps({"iss": os.environ["WEB_EXT_API_KEY"], "iat": now,
                             "exp": now+60, "jti": secrets.token_hex(16)}).encode())
    data = header + b"." + payload
    return (data + b"." + b64(hmac.new(os.environ["WEB_EXT_API_SECRET"].encode(), data, hashlib.sha256).digest())).decode()

class SafeRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        if urllib.parse.urlsplit(newurl).scheme != "https":
            raise ValueError("Non-HTTPS redirect rejected")
        new = super().redirect_request(req, fp, code, msg, headers, newurl)
        if urllib.parse.urlsplit(req.full_url).netloc != urllib.parse.urlsplit(newurl).netloc:
            new.remove_header("Authorization")
        return new

def amo_get(url, limit=8*1024*1024):
    u = urllib.parse.urlsplit(url)
    if u.scheme != "https" or u.hostname != "addons.mozilla.org" or u.port not in (None, 443) or u.username or u.password:
        raise ValueError("Unexpected AMO URL")
    req = urllib.request.Request(url, headers={"Authorization": "JWT "+jwt(), "User-Agent":"Clientora-release"})
    try:
        with urllib.request.build_opener(SafeRedirect()).open(req, timeout=60) as response:
            data = response.read(limit+1)
            if len(data)>limit: raise ValueError("AMO response too large")
            return data
    except urllib.error.HTTPError as error:
        if error.code == 404: return None
        raise RuntimeError("AMO HTTP "+str(error.code)) from None

def version_detail(guid, version):
    url = AMO + "/api/v5/addons/addon/" + urllib.parse.quote(guid, safe="") + "/versions/" + version + "/"
    raw = amo_get(url)
    return json.loads(raw) if raw else None

def approved(detail, version):
    if not detail: return False
    f = detail.get("file") or {}
    return (detail.get("version")==version and detail.get("channel")=="unlisted"
            and not detail.get("is_disabled") and f.get("status")=="public")

def verify_xpi(path, source, guid, version, component):
    """Reject wrong identity/version or different content from the tested build."""
    with zipfile.ZipFile(path) as z:
        names = [n for n in z.namelist() if not n.endswith("/")]
        if len(set(names)) != len(names): raise ValueError("Duplicate XPI paths")
        m = json.loads(z.read("manifest.json"))
        gecko = m["browser_specific_settings"]["gecko"]
        if gecko["id"] != guid or m["version"] != version or gecko.get("update_url") != FEED+"/"+component+".json":
            raise ValueError("Unexpected XPI manifest")
        if not any(n.lower() in ("meta-inf/mozilla.rsa", "meta-inf/cose.sig") for n in names):
            raise ValueError("Missing signature metadata")
        # web-ext sign writes a local upload tracking marker; it is not
        # part of the submitted extension. No other files are excluded.
        expected = {p.relative_to(source).as_posix():p for p in source.rglob("*") if p.is_file() and p.relative_to(source).as_posix() != ".amo-upload-uuid"}
        actual = {n for n in names if not n.upper().startswith("META-INF/")}
        if actual != set(expected):
            missing = sorted(set(expected)-actual)
            extra = sorted(actual-set(expected))
            raise ValueError("XPI file list differs from tested build; missing="+repr(missing)+"; extra="+repr(extra))
        for n,p in expected.items():
            raw=z.read(n)
            if n=="manifest.json":
                if json.loads(raw)!=json.loads(p.read_bytes()): raise ValueError("Signed manifest differs")
            elif raw != p.read_bytes(): raise ValueError("Signed source differs: "+n)
    return "sha256:"+hashlib.sha256(path.read_bytes()).hexdigest()

def run(*args, **kw):
    return subprocess.run(args, check=True, **kw)
def policy_files(target, url):
    settings={"ExtensionSettings":{COMPONENTS["panel"][1]:{"installation_mode":"normal_installed","install_url":url,"updates_disabled":False}}}
    # Explicitly installed by the user; does not modify Firefox.app.
    profile={"PayloadType":"Configuration","PayloadVersion":1,"PayloadIdentifier":"com.clientora.profiles.panel-policy",
             "PayloadUUID":"1EB9009B-8CB2-44C7-B56B-E9C780515637","PayloadDisplayName":"Clientora – Firefox Kundenpanel",
             "PayloadScope":"User","PayloadRemovalDisallowed":False,
             "PayloadContent":[{"PayloadType":"com.apple.ManagedClient.preferences","PayloadVersion":1,
             "PayloadIdentifier":"com.clientora.profiles.panel-policy.firefox","PayloadUUID":"97F54271-F4A6-466E-9E9B-45701C6C4451",
             "PayloadDisplayName":"Firefox ExtensionSettings","PayloadContent":{"org.mozilla.firefox":{"Forced":[{"mcx_preference_settings":{"EnterprisePoliciesEnabled":True,**settings}}]}}}]}
    (target/"Clientora-Panel.mobileconfig").write_bytes(plistlib.dumps(profile))
    (target/"panel-policy.json").write_text(json.dumps({"policies":settings},indent=2)+"\n")

def prepare_component(repo, tmp, source_archive, component, v, guid, folder):
    """Submit and wait independently. Never modify the shared update checkout."""
    source=repo/folder
    detail=version_detail(guid,v)
    if detail is None:
        print(component+": submitting "+v+" to AMO (unlisted)",flush=True)
        result=subprocess.run(["npx","--yes","web-ext@10.6.0","sign","--channel=unlisted",
            "--source-dir="+str(source),"--artifacts-dir="+str(pathlib.Path(tmp)/component),
            "--upload-source-code="+str(source_archive),"--approval-timeout=900000","--no-config-discovery"])
        if result.returncode:
            print(component+": signing command did not finish successfully; checking AMO",flush=True)
    # A previous run may already have submitted the version; poll it rather
    # than submitting it again. Keep the approved release untouched if pending.
    deadline=time.monotonic()+120
    while True:
        detail=version_detail(guid,v)
        if approved(detail,v): break
        if time.monotonic()>=deadline:
            raise RuntimeError("Not approved yet or submission failed; re-run after review. No feed change.")
        time.sleep(15)
    f=detail["file"]
    raw=amo_get(f["url"])
    if not raw: raise RuntimeError("Approved XPI could not be downloaded")
    xpi=pathlib.Path(tmp)/(component+"-"+v+".xpi");xpi.write_bytes(raw)
    digest=verify_xpi(xpi,source,guid,v,component)
    if f.get("hash")!=digest: raise ValueError("AMO hash mismatch")
    return raw,xpi,digest

def completed_preparations(items, prepare):
    # Submit all independent signing tasks before waiting for any completion.
    with ThreadPoolExecutor(max_workers=2) as pool:
        futures={pool.submit(prepare,item):item for item in items}
        for future in as_completed(futures):
            yield futures[future],future

def publish_component(target,tmp,component,v,guid,prepared):
    # Single writer: release/feed mutations are serialized even though AMO
    # submissions and approval waits run in parallel.
    raw,xpi,digest=prepared
    feed_path=target/(component+".json")
    tag="profiles-"+component+"-v"+v
    filename="Clientora-"+component+"-"+v+".xpi"
    upload=pathlib.Path(tmp)/filename;shutil.copyfile(xpi,upload)
    exists=subprocess.run(["gh","release","view",tag,"--repo",REPO],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL).returncode==0
    if not exists:
        run("gh","release","create",tag,str(upload),"--repo",REPO,"--target",os.environ["GITHUB_SHA"],
            "--prerelease","--title","Clientora "+component+" "+v+" signed test","--notes","Mozilla-signed unlisted test release. Use fictional data.")
    else:
        check=pathlib.Path(tmp)/("existing-"+component);check.mkdir()
        run("gh","release","download",tag,"--repo",REPO,"--pattern",filename,"--dir",str(check))
        if (check/filename).read_bytes()!=raw: raise ValueError("Existing release differs; refusing overwrite")
    link="https://github.com/"+REPO+"/releases/download/"+tag+"/"+filename
    entry={"version":v,"update_link":link,"update_hash":digest}
    feed_path.write_text(json.dumps({"addons":{guid:{"updates":[entry]}}},indent=2)+"\n")
    if component=="panel":
        shutil.copyfile(xpi,target/"panel.xpi")
        policy_files(target,link)
    run("git","-C",str(target),"add",".")
    run("git","-C",str(target),"commit","-m","Publish signed "+component+" "+v)
    # Checkout credentials live in the original repository, not the disposable clone.
    # Pass a short-lived GitHub token as process-local git configuration, not command arguments.
    auth=base64.b64encode(("x-access-token:"+os.environ["GH_TOKEN"]).encode()).decode()
    env={**os.environ,"GIT_CONFIG_COUNT":"1","GIT_CONFIG_KEY_0":"http.https://github.com/.extraheader","GIT_CONFIG_VALUE_0":"AUTHORIZATION: basic "+auth,"GIT_TERMINAL_PROMPT":"0"}
    run("git","-C",str(target),"push","origin","HEAD:profiles-updates",env=env)
    print(component+": signed update published "+v,flush=True)

def main():
    if os.environ.get("GITHUB_REPOSITORY")!=REPO or os.environ.get("GITHUB_REF")!="refs/heads/firefox-profile":
        raise RuntimeError("Only the authorized profile branch can sign")
    for k in ("WEB_EXT_API_KEY","WEB_EXT_API_SECRET"):
        if not os.environ.get(k): raise RuntimeError("Missing GitHub secret: "+k)
    repo=pathlib.Path.cwd()
    source_archive=repo/"review-source.zip"
    # Allowlisted source only; no binaries, keys or prior releases.
    run("git","archive","--format=zip","--output="+str(source_archive),"HEAD",
        "AMO-SOURCE.md","README.md","app.js","worker.js","files.js","i18n.js","vault.js","style.css","icon.png","privacy.html","index.html","panel.html","firefox","profile-panel","scripts","native","tests")
    with tempfile.TemporaryDirectory() as tmp:
        target=pathlib.Path(tmp)/"updates"
        remote=subprocess.check_output(["git","remote","get-url","origin"],text=True).strip()
        run("git","clone","--no-checkout","--single-branch","--branch","profiles-updates",remote,str(target))
        run("git","-C",str(target),"checkout","profiles-updates")
        run("git","-C",str(target),"config","user.name","github-actions[bot]")
        run("git","-C",str(target),"config","user.email","41898282+github-actions[bot]@users.noreply.github.com")
        failures=[]
        items=[]
        for component,(folder,guid) in COMPONENTS.items():
            source=repo/folder
            m=json.loads((source/"manifest.json").read_text())
            v=m["version"]; version_tuple(v)
            feed_path=target/(component+".json")
            old=json.loads(feed_path.read_text())["addons"][guid]["updates"] if feed_path.exists() else []
            if old and version_tuple(old[-1]["version"])>=version_tuple(v):
                print(component+": already published or newer; skipping",flush=True);continue
            items.append((component,v,guid,folder))
        if items:
            # Warm the exact pinned tool once; avoid competing npm installs.
            run("npx","--yes","web-ext@10.6.0","--version")
        for item,future in completed_preparations(items,lambda item:prepare_component(repo,tmp,source_archive,*item)):
            component,v,guid,_=item
            checkpoint=subprocess.check_output(["git","-C",str(target),"rev-parse","HEAD"],text=True).strip()
            try:
                publish_component(target,tmp,component,v,guid,future.result())
            except Exception as e:
                failures.append(component);print(component+": "+str(e),file=sys.stderr,flush=True)
                # Keep the last successfully published component in the local
                # checkout. A failed component never overwrites remote state.
                run("git","-C",str(target),"reset","--hard",checkpoint)
                run("git","-C",str(target),"clean","-fd")
        if failures: raise SystemExit("Unpublished: "+", ".join(failures))

if __name__=="__main__":
    main()
