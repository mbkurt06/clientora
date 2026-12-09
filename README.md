# Clientora Profiles 0.2.1 — Mozilla review source

Distribution: unlisted / self-distributed. Two separate Firefox extensions, manager version 0.2.1, unchanged viewer version 0.2.0:
- Clientora Profiles (manager), ID: clientora-profiles@clientora.local.
- Clientora Customer Panel (viewer), ID: clientora-profile-panel@clientora.local.

Original extension and native source revision: 063541db2139bf28e8d0517fdbe5abb2ea4335ff.
This source-only archive contains the original readable JS, HTML, CSS and Go source. No minification, external runtime scripts, binary installers, credentials or customer data. The two extensions are submitted separately; this same source archive covers both. Their generated packages have manifest.json at the ZIP root.

## Reproduce both submitted extensions

Build tools: Node.js 22.x (npm included), standard Node modules only, and zip/unzip. The packaging workflow uses Ubuntu Linux. macOS and Windows can reproduce the extension contents with Node.js 22.

1. Extract the source archive, change to its root (where scripts/ and firefox/ are located).
2. Run `node scripts/build-firefox.cjs`. It copies the original manager sources, Firefox-specific adapters, manifest and HTML script references into Firefox-Erweiterung/. There is no transpilation or dependency installation.
3. Run `node tests/profile-preview.cjs`, `node tests/smoke.cjs`, `node tests/activities.cjs`. The current CI additionally runs notifications, datetime, clock, client-colors and document-dashboard.
4. Create the manager ZIP: `(cd Firefox-Erweiterung && zip -qr ../Clientora-Profiles-Manager-AMO-0.2.1.zip .)`.
5. Create the viewer ZIP: `(cd profile-panel && zip -qr ../Clientora-Profiles-Panel-AMO-0.2.0.zip .)`. Viewer source is packaged unchanged. Both ZIPs have manifest.json at the root. ZIP compression metadata may differ; extension file contents match.
6. Optional Mozilla lint (downloads linter, not used to generate extension code): `npx --yes web-ext@10.6.0 lint --self-hosted --source-dir Firefox-Erweiterung` and `npx --yes web-ext@10.6.0 lint --self-hosted --source-dir profile-panel`.

## Native helper, separate from the extensions

Go 1.23.12, standard library only. Native host IDs: com.clientora.profilemanager (manager only), com.clientora.profileviewer (viewer only). Build Windows x64 on Windows using PowerShell:
```powershell
cd native
go test ./...
$env:CGO_ENABLED='0'
$env:GOARCH='amd64'
go build -trimpath -ldflags "-s -w -H windowsgui" -o ../Clientora-Profiles-Setup-Windows-x64.exe .
```
For macOS, with Go installed:
```bash
cd native
go test ./...
CGO_ENABLED=0 GOOS=darwin GOARCH=arm64 go build -trimpath -o ../Clientora-Profiles-Setup-macOS-arm64 .
CGO_ENABLED=0 GOOS=darwin GOARCH=amd64 go build -trimpath -o ../Clientora-Profiles-Setup-macOS-amd64 .
```
The setup is unsigned/unnotarized preview software, not part of an XPI. It registers only the two Firefox hosts with their fixed extension IDs, creates a separate data folder, optionally registers a main Firefox profile, and launches independent customer profiles. Only install it deliberately. Existing Container edition remains separate. No Firefox password-store access.

Review with fictional data only. Install manager in its own main profile, accept optional nativeMessaging, connect a local folder, create a customer, launch a separate profile. Load the viewer there, generate a one-customer connection code in the manager and explicitly pair in the viewer. Keep the manager running; projections expire. Test contact edits, document access and encrypted manual registration transfer. The unpaired viewer cannot get customer data or watch a customer; there is no automatic profile identity attestation. Do not copy tokens to personal profiles. The optional all-profile policy installs only the Mozilla-signed viewer and requires user/admin consent. No automatic pairing. macOS policy/runtime testing is still pending. See AMO-REVIEW.md and native/README.md.

## Signing and security

Upload the two AMO ZIPs separately as On your own (self-distribution) and upload this archive for source review in each submission. Mozilla issues signed XPI files; the ZIPs are not signed. No AMO credentials are stored in the repository. No production use until runtime/security validation succeeds.

## Manager-only update 0.2.1
Existing signed panel 0.2.0 and native Helper 0.2.0 remain compatible. Submit only the manager as a new version of its existing AMO entry. The source archive includes unchanged viewer and native code for complete review. On first permitted connection the configured native root is bound automatically, without another folder picker. Existing different root bindings require explicit confirmation. No new permissions. Error-specific messages distinguish denied permission, unregistered host, incompatible version, native failure, inaccessible folder and operation failure. Run node tests/helper-connect.cjs for regression tests. 
