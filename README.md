# Clientora Lite – Firefox / Windows x64

Lokale Kundenverwaltung: Kundendaten, Dokumente, Aufgaben, Notizen, Webseiten und Zugangsdaten. Firefox-Container trennen Kunden-Sitzungen. Der Windows-Helfer verarbeitet lokale Dokumente. Ab 0.1.105 wird nur Windows x64 mit Firefox paketiert; der bisherige Chrome-Quellcode und andere Helper-Plattformen bleiben als Entwicklungsquellen erhalten. Neue Installationen enthalten keine Demo-Kunden. Einstellungen → Kundendaten zurücksetzen leert vorhandene Kundendaten, nicht aber Webseiten-Gruppen, lokale Dateien, ältere Sicherungen oder Browser-Cookies.

## Installation

Siehe [Windows-Anleitung](Setup/INSTALLATION-DE.txt) und [Releases](https://github.com/mbkurt06/clientora/releases). Vor der Mozilla-Signierung ist das Firefox-Paket nur für temporäre Entwicklungstests geeignet. Die Windows-EXE besitzt noch keine öffentliche Authenticode-Signatur. Sicherheitswarnungen nicht umgehen.

## Datenschutz und Freigabe

[Datenschutzhinweise](privacy.html) · [Mozilla-Prüfunterlagen](AMO-REVIEW.md). Sicherungen sind nicht passwortgeschützt und können Schlüsselmaterial enthalten. Ordnerberechtigungen und Festplattenverschlüsselung verwenden. Die Freigabe für echte Kundendaten setzt Sicherheits- und Windows-Funktionstests voraus.

## Entwicklung

Gemeinsame Quellen in app.js, worker.js, files.js, vault.js, i18n.js und style.css; Firefox-Adapter unter firefox/. `node scripts/build-firefox.cjs` erzeugt Firefox-Erweiterung. Der Workflow testet, prüft mit Mozilla web-ext lint und baut den gepinnten Go-Helper aus native-build. Eine signierte XPI-Datei darf erst nach erfolgreicher Mozilla-Freigabe in firefox/updates.json eingetragen werden.
