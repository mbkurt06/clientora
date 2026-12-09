# Clientora 0.1.106 – source code for Mozilla review

Distribution: self-hosted / unlisted. Extension ID: clientora@clientora.local.
Exact submitted extension: Clientora-Firefox-AMO.zip, release v0.1.106.
Extension source revision: a3de40a8737294df8ad9dd1844152041541c424d
Native helper source revision: 764e8769c977ff4f2d2920c6909c1b62a0f0831e
The extension sources below are original readable JS, HTML and CSS, not minified or bundled. The native directory contains the separate optional Windows helper's Go sources. No compiled extension files, binaries, customer records or secrets are included in this archive.

## Reproduce the submitted extension

Build environment used by GitHub Actions: Ubuntu Linux, Node.js 22.23.5, npm 10.9.9 (bundled with Node). The build uses only Node standard-library modules; npm packages are not required. The source build can also run on Windows or macOS with Node.js. Install Node.js 22 from https://nodejs.org/en/download or via the official Node.js distribution. For reproducing the ZIP on Ubuntu install zip and unzip (`sudo apt-get install zip unzip`). Run the following in a terminal in the extracted source directory containing manifest.json:

1. Verify `node --version` (22.x) and `npm --version`.
2. Run `node scripts/build-firefox.cjs`. This copies shared source and Firefox-specific adapters, generates the Firefox manifest with the version from the shared manifest, and adjusts script tags and titles in the two HTML files. No transpilation/minification or external downloads are needed.
3. Run `node tests/firefox.cjs` to validate the generated extension and Firefox guards.
4. Run `(cd Firefox-Erweiterung && zip -qr ../Clientora-Firefox-AMO.zip .)` on Linux/macOS, or create a ZIP of the *contents* of Firefox-Erweiterung on Windows. The manifest must be at the ZIP root.
5. The generated extension files correspond to the submitted package. ZIP metadata (timestamps, compression) can differ.
6. Optional validation (network access needed to download the linter): `npx --yes web-ext@10.6.0 lint --self-hosted --source-dir Firefox-Erweiterung`. The release CI returned zero errors and 12 compatibility warnings (guarded Chrome APIs and Android). Android is not a supported target.

The original build script is scripts/build-firefox.cjs. For tests of shared code, use the test scripts under tests/ from the archive root after generating the Firefox directory.

## Optional native Windows x64 helper

The helper is not part of the XPI; it is separately installed by the user for local file access. It is not required for testing basic customer records, notes, tasks, website lists or the local password vault. Install Go 1.23.12 (the original CI used Go 1.23.x) from https://go.dev/dl/ on Windows x64. Open PowerShell in this source directory and run:

```powershell
Set-Location native
go test ./...
$env:CGO_ENABLED = '0'
$env:GOARCH = 'amd64'
go build -trimpath -ldflags "-s -w -H windowsgui" -o ../Clientora-Setup-Windows-x64.exe .
```

The optional setup executable produced by this command is unsigned. Reviewers may build it from source; alternatively the released installer is available at https://github.com/mbkurt06/clientora/releases/tag/v0.1.106. Select Firefox during installation. The native host registration uses com.clientora.filemanager and allows the fixed extension ID. See Setup/INSTALLATION-DE.txt and AMO-REVIEW.md for details. Native messaging and folder access require the user's explicit permission. No real account or customer data is needed: reviewers can create fictional clients locally. To exercise login filling, use fictional credentials on an HTTPS test page controlled by the reviewer.

## Review and privacy

See AMO-REVIEW.md and privacy.html. Local backups are not password-protected and may include key material. The native helper is optional, the app is local-first, and there is no Clientora cloud account or telemetry. Full real-world Windows testing and Mozilla review are separate from CI. The release was built successfully in https://github.com/mbkurt06/clientora/actions/runs/48353723247.
