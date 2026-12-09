# Clientora Profiles 0.2.0 – development preview (Windows x64 and macOS)

Separate experimental branch. The existing submitted Container edition v0.1.106, its extension ID, native helper, and data are unchanged. Do NOT submit or use the preview with real customer data until runtime/security validation succeeds.

## Implemented
- Central manager retains existing desktop horizontal navigation and customer/document/task/note/website modules, without a customer quota.
- A separate Windows GUI-subsystem helper creates persistent, isolated Firefox profile directories under %LOCALAPPDATA%\\ClientoraProfiles\\BrowserProfiles\\<data-marker>\\<customer-id> and launches Firefox with its official profile arguments. Existing browser profiles are not copied or deleted. Archived profiles are retained. The helper does not read Firefox password storage or alter native password settings.
- Separate manager and customer viewer extension IDs and native hosts; viewer supports token-scoped reads, focus, contact-edit requests, and document listing/opening. The paired panel receives an expiring projection of the selected customer. Manually entered registration data can be copied, encrypted for transport with the random pairing token and customer ID, without sending the central vault key. Firefox native passwords and bookmarks are independent.
- Existing unencrypted local backups are disabled by default; enabling requires acknowledging the risk. Old backups may contain vault keys.

## Firefox-only packages
Load `Firefox-Erweiterung/manifest.json` for the manager and `profile-panel/manifest.json` for the customer panel. Both are Firefox-only. The root directory is source code, not an installable extension; the old Chrome entry manifest and legacy release workflow have been removed from this branch. Existing main/Container releases are unchanged. The committed manager package is ready for temporary loading; rebuild after editing sources. macOS ARM64 and Intel helper sources are included; automated and real-device validation are required.

## Lite cleanup
Calendar, reminders, template asset copying and the old Chrome sidebar/injection and companion code are retired. Existing historical record fields and files are preserved, and the old notification shutdown safeguard remains for migration. The Firefox API alias and date/time picker remain; they are not Chrome support or a calendar module.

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
1. On a Windows test machine run the new helper setup and choose a separate data folder. Optionally let setup create Clientora-Main and its shortcut with Firefox closed. In about:profiles verify the profile and select it as default. Alternatively create the main profile yourself. Do not install over the existing Container helper.
2. Open the main profile and temporarily load Firefox-Erweiterung/manifest.json via about:debugging. Connect storage in Clientora settings. For preview testing decline the optional signed-panel policy until a real Mozilla-signed XPI is available.
3. Create a fictional customer. Click Profil öffnen. A new customer profile is launched. The main dashboard opens on normal main-profile startup after a persistent installation; temporary add-ons vanish after restart.
4. In that customer profile temporarily load profile-panel/manifest.json using about:debugging. In main Clientora's customer options create a connection code; in the customer viewer click the toolbar and paste the code, verifying the displayed customer name. Keep the main profile running; the viewer expires if the main profile stops publishing.
5. Test separate site logins, Firefox passwords, bookmarks, copy-only manual registration records, archive/reopen, reconnect, and focus. Pair only in the intended customer profile. Optional enterprise installation is available after signing; per-profile automatic installation without a policy and profile-identity attestation are not implemented.

## Remaining work / blockers
Real Windows Firefox runtime tests, authenticated profile identity and automatic pairing, ordinary-profile-only automatic signed installation, editing beyond basic contact fields, file upload/deletion, startup behavior, automatic default profile configuration with consent, robust migration, permissions/data declaration review and Mozilla submission remain incomplete. The preview may show existing shared Chrome-only code lint warnings. No permanent signing is attempted. Use the existing Container version for production testing until a secure migration is ready.

## Customer panel updates
Contact fields can be edited in the customer panel; the management profile applies only the scoped allowlisted contact fields if the original values still match. The manager must remain open and rejects stale edits. Document access is limited to listing folders and opening supported existing files under the paired customer's Dokumente folder. No upload, deletion or arbitrary file access is exposed. Rotate preview pairing codes created before this change.

## Setup assistance and optional enterprise installation
The Windows setup offers to create Clientora-Main via Firefox -CreateProfile (Firefox must be closed), register an explicit desktop shortcut and open about:profiles. Select 'Set as default profile' once in Firefox; the helper does not rewrite Firefox profile registry files. The ordinary Firefox icon uses this default only after the user selects it. On a dedicated Windows work account only, setup offers optional automatic installation of the separately Mozilla-signed customer panel via the official ExtensionSettings normal_installed policy (HKCU). It affects all Firefox profiles for that account, does not install the manager globally, refuses existing ExtensionSettings rather than overwriting them, and keeps browser signature checks. Choose an actual signed XPI; no signed profile packages exist yet. Pairing is still explicit. After restart check about:policies and installed add-ons. If opting out, have the Windows administrator remove only the Clientora-owned ExtensionSettings value after checking it contains no other policy. Do not enable on a personal/mixed account.

## macOS preview
Close Firefox completely (Cmd+Q) before creating the main profile. Build locally in the repository: `cd native && go test ./... && go build -o ../Clientora-Profiles-Setup-macOS .`. Run the resulting executable as the normal user. The helper is installed separately under ~/Library/Application Support/ClientoraProfiles/Native and registers the two Firefox native hosts in ~/Library/Application Support/Mozilla/NativeMessagingHosts. Existing Container helper is not replaced. For the main profile choose its default in about:profiles. With a Mozilla-signed customer panel XPI, the setup generates a user-scope .mobileconfig; install it explicitly in macOS System Settings, then restart Firefox and check about:policies. No Firefox.app modification, no signature bypass, no central manager auto-install. Remove only the Clientora configuration profile to undo the policy; existing enterprise policies require administrator review. Automatic profile identity attestation is not implemented: pair explicitly with a customer code. Test with fictional records only.

## Mozilla signing
Submit the manager and customer panel separately as unlisted/self-distributed extensions in the AMO Developer Hub, or run web-ext sign with your own local AMO API credentials (never commit them). The CI ZIP files are unsigned. Mozilla alone signs/approves XPIs; local ZIPs are not installable signed extensions.

## Manager 0.2.1
Automatically bind the configured Helper folder after nativeMessaging permission. Existing folder changes require confirmation. Setup downloads are only suggested when the Helper is missing or incompatible. Existing 0.2.0 Helper and Customer Panel remain compatible and need no reinstall for this manager-only update.

## Automatic signed test updates (unlisted)
Manager 0.2.2 and panel 0.2.1 introduce separate HTTPS update feeds on profiles-updates. After incrementing the relevant manifest version, push firefox-profile. GitHub Actions tests first, then uses AMO_JWT_ISSUER / AMO_JWT_SECRET (repository secrets) to submit the exact source to Mozilla. Only approved signed XPIs matching the tested source are released, with SHA-256 update hashes; failed or pending submissions leave the previous feed unchanged. Re-run the signing job after manual approval if the wait times out. Existing versions without update_url need one-time installation of the newly signed manager and panel. Replace only the old Clientora panel policy with the generated Clientora-Panel.mobileconfig (macOS), or have an administrator apply panel-policy.json ExtensionSettings on Windows. Do not overwrite unrelated policies. The new policy uses a stable HTTPS panel XPI for all existing and future profiles. No automatic profile pairing. No public AMO listing. Use fictional data until runtime validation.

Manager and panel submissions now run concurrently in the signing job. Each approved, verified XPI is published independently as soon as its signing task completes; a single writer serializes release and feed updates. A failed or pending submission does not block the other component. Workflow concurrency still prevents duplicate submissions across runs.

## Profile window recovery and scoped launch pairing
Manager 0.2.3, Customer Panel 0.2.2 and Helper 0.2.1: explicit -new-instance / -profile / -new-window launch, cleared inherited profile/restart environment; paired viewer creates a normal window when none exists and restores minimized windows. A one-use, 15-minute native launch ticket binds the newly launched Firefox process PID to the already scoped customer token. No token in URL or command line. The viewer can claim only its inherited ticket from the same parent PID; no user-supplied profile identity. Firefox nativeMessaging permission still needs a user gesture the first time, and sidebarAction.open requires a user gesture. If the browser does not pass the nonce or launches through another process, auto pairing fails closed; manual code remains. Existing connections are preserved. Helper update keeps configured root and existing policy, no reinstallation of profiles. Real macOS and Windows runtime verification remains required before using customer data.

## Customer toolbar defaults
Helper 0.2.2 creates a minimal user.js only in validated, closed customer profiles that do not already have one, enabling the bookmarks toolbar at startup. Existing user.js, prefs.js, bookmarks, passwords and personal/main profiles are not overwritten. Panel 0.2.3 declares action.default_area=navbar, so new installations pin the button by default (including new panel installations outside customer profiles under the existing all-profile policy). Firefox retains previous toolbar placement for existing installations; manually pin those once using the extensions menu. No new enterprise policy or permissions. Runtime verification required.

## Central Updates page (phase 1)
Manager 0.2.4 and Helper 0.2.3 add an Updates navigation item. The Helper reads fixed HTTPS release/update URLs, reports version metadata and the last saved active panel versions in Clientora-owned profile directories only. No arbitrary URL, file modification, new browser host permission, background network polling, automatic binary installation or forced restart. Firefox's own add-on updater remains responsible for installing signed XPIs. A signed Helper update trust root, rollback and graceful profile-aware restart require a separate implementation and runtime tests. This version does not claim that a newer release is cryptographically trusted for automatic native installation.

## Customer deletion
Manager 0.2.5 / Helper 0.2.4 adds Kunden löschen beside Archivieren in customer options, including archived customers. Explicit confirmation required. Closed Clientora-owned Firefox profile and scoped hub are removed before the central record; Firefox locks are checked and never bypassed. Personal profiles, MainProfile, documents, backups and shared website library are retained. Earlier backups are not erased. A partially failed deletion keeps the central record for retry; use fictional data until runtime tests pass. No automatic forced browser termination.

## Development and intentional releases
Ordinary pushes to firefox-profile build and test Windows/macOS preview artifacts only. Do not increment component versions for each edit. Batch changes and choose final versions only when the owner explicitly requests a release. Before release, check both Mozilla and GitHub for existing version numbers (never reuse an already submitted version for changed contents). A release commit titled `Release Clientora Profiles: ...` must update `.clientora-release.json` with the selected versions and release identifier; the signing workflow only accepts this dedicated release push or an explicit workflow_dispatch with publish=true. The Helper publication job is likewise opt-in via the release commit or workflow_dispatch with publish_helper=true. Existing signed packages and update feeds stay unchanged on development pushes. Previously triggered runs are not retroactively canceled by this policy.

## Signed Helper self-updates (development, not released)
In the Updates page, a newer Helper can be installed from the manager when the installed Helper includes a pinned Ed25519 public key. The browser sends only a version, not a URL, executable, path or command. The Helper downloads its fixed GitHub release manifest and signature, verifies the signature and package SHA-256, extracts exactly the platform/architecture executable, runs its read-only self-test, and replaces only the installed native binary while retaining the previous one. Windows moves the running executable aside and restores it if the second rename fails; locks or interruption may require recovery. Existing panels reconnect to pick up the replacement. No browser process is forcibly closed. A prior 0.2.4 Helper cannot self-update until the next trusted bootstrap is manually installed. Versions remain unchanged during development; choose new unique versions and update packaging names at release time.
### Owner-only key setup before publishing
Generate a dedicated Ed25519 private key locally with `openssl genpkey -algorithm ED25519 -out clientora-helper-signing.pem` in a private directory (chmod 600). Keep a secure offline backup; do not commit or paste the private key into chat. Set repository Actions secret `CLIENTORA_HELPER_SIGNING_KEY` to the PEM contents using GitHub's Secrets and variables settings. Derive the raw 32-byte public key hex with `openssl pkey -in clientora-helper-signing.pem -pubout -outform DER | tail -c 32 | xxd -p -c 32`; set repository Actions variable `CLIENTORA_HELPER_PUBLIC_KEY` to that lowercase 64-character value. Protect the release workflow and repository write access. Builds without the key are test-only; the publisher refuses a new release if the private and public keys are missing or mismatched. Do not reuse the Mozilla API key. Apple notarization and Windows Authenticode remain separate production requirements.
