#!/usr/bin/env python3
"""Sign exact tested Helper ZIPs. Never print or store the private key in git."""
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import tempfile

def main():
    directory = Path(sys.argv[1]).resolve()
    version = sys.argv[2]
    public = os.environ.get("HELPER_UPDATE_PUBLIC_KEY", "")
    private = os.environ.get("HELPER_UPDATE_SIGNING_KEY", "")
    if not re.fullmatch(r"[0-9a-f]{64}", public) or public == "0"*64 or not private:
        raise SystemExit("Configure CLIENTORA_HELPER_PUBLIC_KEY and CLIENTORA_HELPER_SIGNING_KEY before publishing")
    if not re.fullmatch(r"[0-9]{1,6}\.[0-9]{1,6}\.[0-9]{1,6}", version):
        raise SystemExit("Invalid release version")
    assets = {}
    for platform, label in (("darwin", "macOS"), ("windows", "Windows")):
        name = f"Clientora-Helper-{label}-{version}.zip"
        file = directory / name
        if not file.is_file() or file.stat().st_size > 64*1024*1024:
            raise SystemExit("Invalid Helper asset: " + name)
        assets[platform] = {"name": name, "sha256": hashlib.sha256(file.read_bytes()).hexdigest()}
    manifest = directory / "helper-update.json"
    signature = directory / "helper-update.sig"
    with tempfile.TemporaryDirectory() as tmp:
        key = Path(tmp) / "signing.pem"
        fd = os.open(key, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600)
        with os.fdopen(fd, "w") as f:
            f.write(private)
        # Exact Ed25519 SubjectPublicKeyInfo prefix and 32-byte public key.
        derived = subprocess.check_output(["openssl", "pkey", "-in", str(key), "-pubout", "-outform", "DER"])
        if derived.hex() != "302a300506032b6570032100" + public:
            raise SystemExit("Helper signing key does not match the compiled public key")
        manifest.write_bytes((json.dumps({"schema": 1, "version": version, "assets": assets}, sort_keys=True, separators=(",", ":"))+"\n").encode())
        subprocess.run(["openssl", "pkeyutl", "-sign", "-rawin", "-inkey", str(key), "-in", str(manifest), "-out", str(signature)], check=True)
        if signature.stat().st_size != 64:
            raise SystemExit("Invalid Ed25519 signature length")
    print("Signed verified Helper release manifest for " + version)

if __name__ == "__main__":
    main()
