# Clientora Profiles 0.2.0 – development preview (Windows x64)

Separate experimental branch. The existing submitted Container edition v0.1.106, its extension ID, native helper, and data are unchanged. Do NOT submit or use the preview with real customer data until runtime/security validation succeeds.

## Implemented
- Central manager retains existing desktop horizontal navigation and customer/document/task/note/website modules, without a customer quota.
- A separate Windows GUI-subsystem helper creates persistent, isolated Firefox profile directories under %LOCALAPPDATA%\\ClientoraProfiles\\BrowserProfiles\\<data-marker>\\<customer-id> and launches Firefox with its official profile arguments. Existing browser profiles are not copied or deleted. Archived profiles are retained. The helper does not read Firefox password storage or alter native password settings.
- Separate manager and customer viewer extension IDs and native hosts; viewer only supports token-scoped reads/focus. The paired panel receives an expiring read-only projection of the selected customer. Manually entered registration data can be copied, encrypted for transport with the random pairing token and customer ID, without sending the central vault key. Firefox native passwords and bookmarks are independent.
- Existing unencrypted local backups are disabled by default; enabling requires acknowledging the risk. Old backups may contain vault keys.

## Build
Use Windows x64, Go 1.23.12, Node.js 22.x (npm included), Firefox Desktop 140+. Install Go from https://go.dev/dl/ and Node from https://nodejs.org/en/download.
```powershell
node scripts/build-firefox.cjs
node tests/profile-preview.cjs
node tests/smoke.cjs
cd native
go test ./...
$env:CGO_ENABLED = '0'
$env:GOARCH = 'amd64'
go build -trimpath -ldflags "-s -w -H windowsgui" -o ../Clientora-Profiles-Setup-Windows-x64.exe .
```
The workflow also runs Mozilla web-ext lint and creates a test ZIP. It does not publish to the existing main release.

## Manual preview setup (fictional data only)
1. On a Windows test machine create a new Firefox profile named Clientora Main in about:profiles and open it. Choose it as default only after verifying the intended profile. Existing Firefox profiles remain untouched. Use Firefox's ordinary profile manager; the helper does not modify profiles.ini, browser policies or signing settings.
2. Run the new helper setup and choose a separate data folder. Do not install over the existing Container helper. Temporarily load Firefox-Erweiterung/manifest.json in the main profile via about:debugging. Connect storage in Clientora settings.
3. Create a fictional customer. Click Profil öffnen. A new customer profile is launched. The main dashboard opens on normal main-profile startup after a persistent installation; temporary add-ons vanish after restart.
4. In that customer profile temporarily load profile-panel/manifest.json using about:debugging. In main Clientora's customer options create a connection code; in the customer viewer click the toolbar and paste the code, verifying the displayed customer name. Keep the main profile running; the viewer expires if the main profile stops publishing.
5. Test separate site logins, Firefox passwords, bookmarks, copy-only manual registration records, archive/reopen, reconnect, and focus. Pair only in the intended customer profile. No automatic installation or profile-identity attestation is implemented.

## Remaining work / blockers
Real Windows Firefox runtime tests, authenticated profile identity and automatic scoped signed installation, writable customer side panel, file access in viewer, startup behavior, automatic default profile configuration with consent, robust migration, permissions/data declaration review and Mozilla submission remain incomplete. The preview may show existing shared Chrome-only code lint warnings. No permanent signing is attempted. Use the existing Container version for production testing until a secure migration is ready.

## Customer panel updates
Contact fields can be edited in the customer panel; the management profile applies only the scoped allowlisted contact fields if the original values still match. The manager must remain open and rejects stale edits. Document access is limited to listing folders and opening supported existing files under the paired customer's Dokumente folder. No upload, deletion or arbitrary file access is exposed. Rotate preview pairing codes created before this change.

## Setup assistance and optional enterprise installation
The Windows setup offers to create Clientora-Main via Firefox -CreateProfile (Firefox must be closed), register an explicit desktop shortcut and open about:profiles. Select 'Set as default profile' once in Firefox; the helper does not rewrite Firefox profile registry files. The ordinary Firefox icon uses this default only after the user selects it. On a dedicated Windows work account only, setup offers optional automatic installation of the separately Mozilla-signed customer panel via the official ExtensionSettings normal_installed policy (HKCU). It affects all Firefox profiles for that account, does not install the manager globally, refuses existing ExtensionSettings rather than overwriting them, and keeps browser signature checks. Choose an actual signed XPI; no signed profile packages exist yet. Pairing is still explicit. After restart check about:policies and installed add-ons. If opting out, have the Windows administrator remove only the Clientora-owned ExtensionSettings value after checking it contains no other policy. Do not enable on a personal/mixed account.
