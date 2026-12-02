> **Clientora Lite (ab 0.1.92):** Firefox ist der bevorzugte Browser. Chrome bleibt vorerst kompatibel. Die früheren Full-Funktionen (Kalender, Vorlagenverwaltung, Aktivitäten und Hintergrundbenachrichtigungen) sind nicht mehr verfügbar. Historische Daten und Sicherungen bleiben erhalten. Ältere Abschnitte dieser Dokumentation beschreiben frühere Versionen.

# Clientora v0.1.36 – Lokale Kundenverwaltung

Clientora ist eine experimentelle Chrome-Erweiterung für Kundenverwaltung, Aufgaben, Termine, Erinnerungen, Dokumente und Browser-Arbeitsbereiche. Vor dem Einsatz mit echten Kundendaten bitte mit fiktiven Daten testen.

## Komplettpaket

Sobald der Build erfolgreich veröffentlicht ist: [GitHub Releases](https://github.com/mbkurt06/clientora/releases) → Clientora-Komplett.zip. Das Paket enthält Chrome-Erweiterung, Setup/Windows, Setup/macOS und Setup/Linux sowie die Installationsanleitung. Alternativ gibt es ZIP-Pakete für einzelne Betriebssysteme. Go wird nur auf dem Buildserver benötigt. Nach erfolgreichem Build werden die drei kompilierten Setup-Dateien zusätzlich automatisch in den Hauptbranch übernommen. Danach enthält auch Code → Download ZIP bzw. git pull origin main die fertigen Setup-Dateien. Setup/BUILD-VERSION.txt gibt an, für welche Clientora-Version die enthaltenen Installationsdateien erstellt wurden. Vor Abschluss eines neuen Builds können noch die Dateien der vorherigen Version vorhanden sein. Der native Go-Quellcode liegt im separaten Branch native-build; der Workflow verwendet einen geprüften, festgelegten Commit daraus. Testpakete sind nicht öffentlich signiert/notarisiert. Die Erweiterung muss vorerst im Entwicklermodus geladen werden; vorhandene Installationen können den Chrome-Schritt überspringen.

## Installation und Aktualisierung

1. Repository herunterladen oder mit `git pull origin main` aktualisieren.
2. `chrome://extensions` öffnen, Entwicklermodus aktivieren, den Ordner mit manifest.json als entpackte Erweiterung laden bzw. die bestehende Erweiterung aktualisieren. Nicht deinstallieren, da lokale Metadaten verloren gehen können.
3. Clientora öffnen, einen lokalen Speicherordner auswählen und bei Bedarf eine verschlüsselte Sicherung einrichten.

## Version 0.1.36

- Browser-Namen: Clientora Chrome und Clientora Firefox. Bestehende Erweiterungs-ID und Kunden-Container bleiben unverändert. Containeranzeige: Kundenname zuerst, Kundennummer danach; bestehende Container werden beim Öffnen umbenannt, nicht neu erstellt.
- Firefox-Seitenleiste: beim Installieren öffnen, beim Start eines Arbeitsbereichs direkt aus der Benutzeraktion öffnen (Firefox kann den Zustand in neue Fenster übernehmen). Bestehende Fenster behalten ggf. ihren eigenen Seitenleistenstatus. Im Kundenfenster über das Erweiterungssymbol, Alt+Umschalt+P oder Kontextmenü öffnen; Seitenposition wird in Firefox eingestellt. Kein Umgehen der Benutzeraktionsbeschränkung.
- Keine Änderung am nativen Helper erforderlich; gemeinsame Paketpipeline bleibt aktiv.

## Version 0.1.35 – Firefox-Testversion

- Chrome bleibt im Repository-Hauptordner; Firefox-Erweiterung wird bei jedem Build aus denselben gemeinsamen JS-/HTML-/CSS-Dateien plus Firefox-Adaptern erzeugt und nach erfolgreichem Build in `Firefox-Erweiterung/` eingecheckt. Gemeinsames Setup unter `Setup/` registriert je nach Auswahl Chrome oder Firefox; für beide Browser Setup zweimal ausführen. Firefox nutzt feste Add-on-ID `clientora@clientora.local`.
- Firefox: je Kunde dauerhafter Container, gespeicherte Webseiten, vorhandenes Fenster fokussieren, zentrale Kundenansicht und Passworttresor, Firefox-Seitenleiste über Symbol/Shortcut. Neue Tabs müssen im jeweiligen Container geöffnet werden. Normale Firefox-Passwort-/Adressvorschläge sind nicht getrennt; manuell deaktivieren. Keine automatische Kopie oder gemeinsame Live-Datenbank zwischen Chrome und Firefox; getrennte Testdaten und `Clientora-Firefox`-Dokumentenordner.
- Gemeinsamer nativer Helper: Firefox-Dateibrücke für Kundenordner, Dokumente, Vorlagen und Word-/verschlüsselte Sicherungen, maximal 64 MB pro Datei; rekursives Ordnerlöschen/Verschieben im Firefox-Adapter nicht freigegeben. Google Calendar OAuth, automatische Download-Zuordnung und Chrome-Randpfeil noch nicht für Firefox umgesetzt. Firefox-Tests zunächst mit fiktiven Daten; temporäres Add-on über `about:debugging#/runtime/this-firefox` → Temporäres Add-on laden → `Firefox-Erweiterung/manifest.json`; nach Neustart erneut laden, bis eine signierte Version verfügbar ist. Browser-/OS-Integration noch nicht live bestätigt.

## Version 0.1.34 – Profil-Verbindung (Vorschau)

- Native Hub-Verbindung für getrennte Chrome-Profile. Im zentralen Kundenblatt Profil-Verbindungscode erzeugen. Im getrennten Chrome-Profil Clientora einmal manuell installieren und in Einstellungen oder Seitenleiste verbinden. Der zufällige Code erlaubt nur Zugriff auf die lokale, begrenzte, lesbare Ansicht des jeweiligen Kunden; neuer Code widerruft alten. Die Ansicht enthält Kundendaten, Aufgaben, Notizen, Checkliste, Termine, Erinnerungen und bereinigte Webseiten. Keine Tresorschlüssel oder Zugangsdaten werden übertragen. Vertrauliche Ansichten liegen lokal im Hub-Ordner, nicht verschlüsselt. Zentrale Änderungen aktualisieren diese Ansicht bei erfolgreicher Helper-Verbindung; Bearbeiten erfolgt weiterhin zentral.
- Verbundene laufende Kundenprofile erhalten über Native Messaging eine Aktivierungsanfrage und fokussieren ein vorhandenes Fenster. Bei keinem offenen Fenster wird ein Fenster mit den gespeicherten Adressen erzeugt. Ohne aktive Erweiterungsverbindung wird Chrome mit dem persistenten Profil gestartet; dabei sind zusätzliche Fenster möglich. Kein Rückfall auf das private gemeinsame Profil. Neue Helper-Pakete erforderlich. Vor dem Helper-Update alle Kundenprofile und Chrome-Fenster schließen. Unter macOS/Linux wird das Native-Messaging-Manifest automatisch im jeweiligen separaten User-Data-Verzeichnis angelegt. Für den Entwicklermodus denselben Erweiterungsordner wie im zentralen Profil verwenden (gleiche ID).
- Diese Vorschau ersetzt nicht den vollständigen zentralen Datenmanager: Schreiben aus dem Kundenprofil, Passworttresor, Dateizugriff, Download-Zuordnung und vollständig automatische Erweiterungsinstallation sind noch nicht umgesetzt.

## Version 0.1.33 – getrennte Kundenprofile, Phase 1

- Neuer nativer Start mit eigenem dauerhaftem Chrome-User-Data-Verzeichnis je Datenordner-ID und Kunden-ID. Keine Übernahme privater Cookies oder Browserdaten; kein Rückfall auf gemeinsame Fenster. Profile liegen lokal außerhalb des Dokumentenordners. Alte gemeinsame Fenster selbst schließen. Neue Helper-Version erforderlich, erst nach erfolgreichem Paketbuild installieren.
- Derzeit bleiben Verwaltung, Passworttresor, Dokumente und Erinnerungen im zentralen Clientora-Dashboard. Die Seitenleiste, Ausfüllung und Download-Zuordnung im getrennten Browser sind noch NICHT angebunden. Chrome erlaubt seit Version 137 kein automatisches Laden entpackter Erweiterungen per Kommandozeilenflag; eine sichere Profil-Anbindung und Installation sind separat erforderlich. Keine Browser-Sicherheitseinstellungen werden abgeschaltet. Nicht dasselbe synchronisierte Google-Konto in allen Profilen anmelden. Bei erneutem Start eines bereits laufenden Profils kann Chrome weitere Fenster/Tab-Kopien öffnen; vorhandenes Kundenfenster weiterverwenden.
- Erinnerungsdiagnose: eindeutige Test-ID, vollständige Icon-URL, Ergebnis der Chrome-Anfrage und getAll-Abfrage sichtbar. Keine Garantie für die Anzeige durch das Betriebssystem. Fällige Erinnerungen erscheinen zusätzlich im zentralen Dashboard, bis sie erledigt/verschoben werden.

## Version 0.1.32

- Neue Kundenfenster öffnen ausschließlich gespeicherte Webseiten (identische URLs nur einmal). Letzte Tabs werden nicht mehr aufgezeichnet oder wiederhergestellt; die Einstellung wurde entfernt. Vorhandene Kundenfenster werden nur fokussiert, offene Tabs nicht automatisch geschlossen. Der Webseiten-Öffnen-Knopf öffnet bei einem neuen Fenster keinen zusätzlichen doppelten Tab.
- Erinnerungen: Chrome-Berechtigungsstatus und aktiver Minuten-Alarm in Einstellungen, Test-Benachrichtigung ohne Kundendaten. Bei blockierten Chrome-Benachrichtigungen bleiben fällige Erinnerungen offen. Betriebssystem-Benachrichtigungen müssen erlaubt sein; Chrome muss laufen.

## Version 0.1.31

- Aktiven Tab ausfüllen: direkter Klick bei identischer oder zuvor ausdrücklich freigegebener HTTPS-Login-Adresse. Neue Zieladressen einmal bestätigen; Freigabe wird lokal je Kundenzugang gespeichert und kann im Eintragsmenü zurückgesetzt werden. Chrome kann bei fehlender Webseitenberechtigung weiterhin fragen. Keine automatische Anmeldung; Kundenfenster, Tresor, aktiver Tab und Ziel-Origin werden erneut geprüft.
- Kundenübersicht: E-Mail, Telefon und Unterlagenstatus links neben den Feldbezeichnungen statt rechts am Rand.

## Version 0.1.30

- Kundenfenster: gespeicherte Webseiten und letzte Tabs werden nicht mehr blind zusammengeführt. Bei aktivierter Wiederherstellung haben letzte Tabs Vorrang, fehlende gespeicherte Webseiten werden ergänzt. Startseite und bereits geöffnete Unterseite derselben Website (inklusive üblicher SSO-Subdomains) werden nicht doppelt geöffnet. Tracking-Parameter und wechselnde Login-Parameter zählen nicht als neue Seite; unterschiedliche Inhaltsseiten und Suchanfragen bleiben erhalten. Beim erneuten Öffnen eines bereits vorhandenen Kundenfensters wird nur fokussiert. Keine offenen Tabs werden automatisch geschlossen und keine Lesezeichen gelöscht. Weiterleitungen auf völlig andere Domains können weiterhin unterschiedliche Seiten ergeben.

## Version 0.1.29

- Kompakte Kundenübersicht: direkter Link zum Passworttresor statt des großen Formulardatenblocks. Lange Login-Titel und Adressen werden einzeilig gekürzt; der vollständige Text bleibt im Tooltip und beim Bearbeiten sichtbar.
- Passwortgenerator im Inline-Editor; die letzten fünf unterschiedlichen früheren Passwörter werden innerhalb desselben verschlüsselten Datensatzes gespeichert und können beim Bearbeiten wieder ausgewählt werden. Wiederherstellung/Änderung betrifft nur den lokalen Tresor, nicht das Website-Konto. Bereits vor dem Update überschriebene Passwörter sind nicht rekonstruierbar.
- Ausfüllen auf abweichenden HTTPS-Login-Adressen nur nach expliziter Bestätigung der tatsächlich geöffneten Zieladresse (z. B. SSO-Subdomain). Die Ausnahme gilt nur für den einzelnen Vorgang, kein automatisches Absenden. Kundenfenster, Tab, Vault und exakte bestätigte Ziel-Origin werden weiterhin geprüft.

## Version 0.1.28

- Passworttresor: Stift-Symbol zum direkten Bearbeiten von Titel, Website-Adresse, Benutzername und Passwort im bestehenden Eintrag. Speichern/Abbrechen ohne Dialog; Passwort zunächst verdeckt. Geänderte Einträge werden verschlüsselt gespeichert; konkurrierende Änderungen werden nicht überschrieben. Entwürfe werden beim Verlassen des Kundenbereichs oder Sperren des Tresors verworfen.

## Version 0.1.27

- Login-Ausfüllung: Berechtigung direkt vom Bestätigungsklick anfordern, eindeutige sichtbare Benutzername-/E-Mail- und Passwortfelder auch bei zweistufiger Anmeldung unterstützen. Exakte HTTPS-Origin und Kundenfenster bleiben zwingend; Abweichungen werden angezeigt. Keine automatische Übermittlung, keine automatische Ausfüllung auf anderen Login-Domains. Mehrdeutige Formulare werden nicht automatisch ausgefüllt.

## Version 0.1.26

- Kundenfenster öffnen alle gespeicherten Webseiten zusätzlich zu wiederhergestellten Tabs, nicht alternativ. Exakt gleiche Adressen werden zusammengeführt; in bereits geöffneten Fenstern werden fehlende gespeicherte Seiten ergänzt. Weiterleitungen können unterschiedliche Zieladressen ergeben. Die Wiederherstellung berücksichtigt auch ausstehende Tab-URLs.
- Kompakter Passworttresor mit Augen- und Zwischenablage-Symbolen neben Benutzername und Passwort; keine irreführende Ordner-Kopierbeschriftung bei Zugangsdaten.

## Version 0.1.25

- Mehrfachauswahl von Vorlagen bei Kundenerstellung, nachträglicher Gesamt- und Bereichsanwendung sowie beim Speichern von Feldern, Webseiten, Aufgaben, Notizen, Unterlagen, Terminen, Erinnerungen, Ordnern und Vorlagendateien. Auch im Vorlagenmanager können neue Einträge mehreren Vorlagen zugeordnet werden. Auswahl mit Checkboxen und Alle auswählen/Auswahl aufheben. Vorhandene Kundendaten und Status bleiben erhalten; gleiche Einträge werden nach der bestehenden Dublettenlogik übersprungen. Dateikopien erfolgen je Vorlage; bei Teilfehler bleiben bereits registrierte Kopien erhalten.

## Version 0.1.24

- Passworttresor: bei neuer Einrichtung standardmäßig ohne Masterpasswort; lokale AES-GCM-Verschlüsselung, deren Schlüssel ebenfalls im Chrome-Profil gespeichert ist (kein Schutz gegen Profilzugriff). Masterpasswort unter Einstellungen ein-/ausschaltbar, bestehende geschützte Tresore bleiben geschützt bis zur bestätigten Umstellung mit bisherigem Passwort. Alle aktiven und wiederherstellbaren Zugangsdaten werden bei Moduswechsel neu verschlüsselt. Frühere Sicherungen bleiben unverändert.
- Kundenbezogene Passwortliste in der Seitenleiste und Hauptansicht mit Website, Benutzername, verdecktem Passwort, Anzeigen/Kopieren und Bearbeiten. Zufällige 20-Zeichen-Passwörter mit Web Crypto erzeugen. Speicherung weiterhin ausdrücklich manuell; keine automatische Erfassung von Registrierungen. Keine Zugangsdaten im Word-Bericht.

## Version 0.1.23

- Kompakte Kunden-Seitenleiste: Bereichsauswahl, zweispaltige Kennzahlen, vollständige Textbreite, Aktionsmenü. Formularbereich mit Kundendaten zum Kopieren und explizitem Ausfüllen von E-Mail/Benutzername/Passwort auf eindeutigen HTTPS-Formularfeldern. Tresor-Logins nur für den zugeordneten Kunden und die exakte Website-Origin.
- Chrome-Autofill: freiwillige Einstellung zum Deaktivieren der Chrome-Adressvorschläge im gesamten Browserprofil (keine Löschung). Passwortmanager-Einstellungen und getrenntes Chrome-Profil empfohlen. Native Chrome-Passwortvorschläge und Cookies lassen sich nicht zuverlässig pro Kundenfenster isolieren; keine automatische Anmeldung oder Löschung persönlicher Zugangsdaten.

## Version 0.1.22

- Automatische lesbare Word-Kundenakten im jeweiligen Kundenordner unter Kundenakte/Kundenakte_<Zeitstempel>.docx. Standardmäßig aktiviert, in Einstellungen abschaltbar. Bei Änderungen bis zu alle fünf Minuten, sofern Chrome läuft und Schreibberechtigung besteht. Manuelle Erstellung für einzelne Kunden oder alle Kunden. Vorhandene Dateien werden niemals überschrieben oder automatisch gelöscht. Enthält Kundendaten, individuelle Felder, Aufgaben mit Status, Unterlagen-Checkliste, Notizen, Termine, Erinnerungen, Webseiten, Dateiliste und vorhandenen Bearbeitungsverlauf. Zugangsdaten aus dem verschlüsselten Tresor werden nicht exportiert; URL-Parameter werden entfernt. Word-Dateien sind vertraulich und unverschlüsselt. Kein automatischer Wiederimport; die verschlüsselte Metadaten-Sicherung bleibt für vollständige Wiederherstellung notwendig. Ältere Verlaufsdetails sind nur soweit vorhanden enthalten.

## Version 0.1.21

- Bereits erteilte Webseiten-Berechtigungen für den Randpfeil werden wiederverwendet, auch wenn die Pfeil-Einstellung zuvor deaktiviert wurde. Nur bei fehlender oder entzogener Berechtigung wird erneut gefragt.
- Bewusst im Kundenfenster oder in der Kunden-Webseitenliste hinzugefügte Websites werden zusätzlich in der Bibliothek unter „Gesammelte Webseiten“ gesammelt, sofern die bereinigte Adresse in keiner Gruppe existiert. Nur Hostname und bereinigte URL, keine Kundentitel oder Notizen; kein automatisches Speichern des Browserverlaufs. Bereits vorhandene Bibliotheksgruppen bleiben unverändert.

## Version 0.1.20

- Randpfeil: Berechtigungsdialog mit expliziter Schaltfläche, Berechtigungsanforderung unmittelbar beim Klick. Die Seitenleiste wird über den eigenen Ausblenden-Knopf nur geschlossen, wenn der Randpfeil im aktiven Tab tatsächlich angelegt wurde. Bei verweigerter Berechtigung oder gesperrter Seite bleibt sie geöffnet; Symbolleiste bleibt als Rückfalloption verfügbar.

## Version 0.1.19

- Eigenständige Webseiten-Bibliothek mit frei bearbeitbaren Gruppen, Beispielgruppen Wohnungssuche, Arbeitssuche und Behörden. Webseiten einzeln, per Mehrfachauswahl oder als ganze Gruppe einem aktiven Kunden zuordnen. Aus Kunden-Webseiten in die Bibliothek übernehmen. Nur ausgewählte Adressen werden kopiert; vorhandene Kunden-Webseiten bleiben bei Änderungen oder Löschung der Bibliothek unverändert. Doppelte URLs werden übersprungen. URL-Parameter, Fragmente und eingebettete Zugangsdaten werden bei Bibliothekseinträgen entfernt. Die Bibliothek ist lokal und Teil der Metadaten-Sicherung; keine automatische Erfassung des Browserverlaufs.

## Version 0.1.18

- Im Kundenfenster aktuelle Webseite über die Seitenleiste oder das Rechtsklick-Menü in Webseiten speichern. URL-Parameter und Fragmente werden standardmäßig entfernt; doppelte URLs werden nicht erneut angelegt. Nur der zugeordnete Kunde wird geändert.
- Seitenleiste mit › ausblenden. Optionaler Randpfeil auf erlaubten HTTP(S)-Webseiten, ausschließlich in Kundenfenstern, wenn die Seitenleiste geschlossen ist. Erfordert freiwillige Webseiten-Berechtigung; Chrome-interne und gesperrte Seiten unterstützen keinen Randpfeil. Immer über Clientora-Symbol oder Alt+Umschalt+P erneut öffnen. Automatische Erkennung des nativen Schließens benötigt Chrome 142+; älteren Versionen steht die manuelle Schließen-Option zur Verfügung.

## Version 0.1.17

- Google-Kalender-Grundlage: eigener Kalender, explizites Übertragen ausgewählter Kundentermine, manuelles bidirektionales Abgleichen verknüpfter Termine und Zuordnen einfacher Google-Termine zu Kunden. Keine Demo-Daten, keine Dokumente oder Beschreibungen, keine automatischen Löschungen. Titel und Zeit werden übertragen; Konflikte werden nicht überschrieben. OAuth-Client-ID noch nicht konfiguriert; siehe GOOGLE-CALENDAR.md. Live-Tests mit Google stehen aus.

## Version 0.1.16

- Die Build-Pipeline übernimmt die fertigen Setup-Dateien automatisch in Setup/Windows, Setup/macOS und Setup/Linux im Hauptbranch, nachdem alle Builds und Paketprüfungen erfolgreich waren. Keine lokale Go-Installation erforderlich. Der Go-Quellcode bleibt im separaten Branch native-build. Die bisherige Python-Einrichtung bleibt vorübergehend als Rückfalloption erhalten, bis die neuen Installer praktisch getestet wurden.

## Version 0.1.14

- Go-Helfer: Fehlerhafte Escape-Sequenz bei der Pfadprüfung korrigiert; Regressionstest für unzulässige Dateinamen ergänzt.

## Version 0.1.13

- Dokumente: vorhandene lokale Dateien auswählen und kopieren (auch Mehrfachauswahl oder Drag-and-drop). Originale außerhalb des Kundenordners bleiben unverändert.
- Neue leere Word- (.docx), Excel- (.xlsx), Text- und CSV-Dokumente erstellen, Namen eingeben und wahlweise direkt in der Standardanwendung öffnen. Der aktuelle Unterordner wird verwendet, sonst Dokumente. Gleiche Dateinamen erhalten einen Nummernzusatz. Erstellen ist ohne Helper möglich; direktes Öffnen benötigt den installierten Helper.

## Version 0.1.12

- Go-basierter Setup-Assistent für Windows, macOS und Debian/Ubuntu; kein Python für die neue Einrichtung. Bestehende Entwickler-Erweiterung: Chrome-Schritt überspringen, ID eingeben und Datenordner auswählen. Bestehende Helper-Konfiguration wird als Vorschlag übernommen. Web-Store-Installation wird erst nach Vergabe einer offiziellen ID aktiviert.
- Build-Workflow erstellt unsignierte Testpakete; Buildstatus und Artefakte unter GitHub Actions. Veröffentlichung und echte OS-/Chrome-Tests stehen aus. Die bisherige Python-Einrichtung bleibt als Rückfalloption erhalten. Siehe native/README.md.

## Version 0.1.11

- Vorlagen können jederzeit nach der Kundenerstellung vollständig oder nur für einen Bereich angewendet werden: Kundeninformationen, Unterlagen-Checkliste, Aufgaben, Notizen, Webseiten, Dokumente, Termine und Erinnerungen. Der Kalender bietet Termin- und Erinnerungsvorlagen. Die Auswahl zeigt nur Vorlagen mit passenden Einträgen und eine Vorschau der Anzahl. Bestehende Daten werden nicht überschrieben, gleiche Einträge werden übersprungen.
- Neue Vorlagenbausteine für allgemeine Notizen, Termine und Erinnerungen. Termine und Erinnerungen verwenden eine relative Tageszahl und Uhrzeit, ausgehend vom bei der Anwendung gewählten Startdatum. Bereits vorhandene gleichnamige Einträge behalten ihren Zustand und Termin. Passworttresor und Verlauf sind bewusst nicht als Vorlagen verfügbar.
- Eine Vorlage kann in mehreren Bereichen unabhängig verwendet werden; die Kundeninformationen zeigen die angewendeten Bereiche. Kein automatisches Verteilen späterer Änderungen.

## Version 0.1.10

- Ein Klick auf ein unterstütztes Dokument öffnet die Originaldatei in der Standardanwendung des Betriebssystems. Keine erneute Kopie im Downloadordner. Änderungen werden in der Originaldatei gespeichert, wenn der Editor diese normal speichert. Das lokale Hilfsprogramm muss mit dem aktuellen Clientora-Setup aktualisiert werden. PDF, Bilder und Text bieten zusätzlich eine Browservorschau ohne Download. Aus Sicherheitsgründen werden ausführbare Dateien und nicht erlaubte Typen nicht automatisch gestartet.
- Neue deutsche Musterdateien enthalten zwei bearbeitbare DOCX-Dokumente (Begleitschreiben und Beratungsnotiz) statt TXT. Bereits vorhandene TXT-Dateien werden nicht gelöscht oder überschrieben.

## Version 0.1.9

- Deutsch ist die Standardsprache; Englisch und Türkisch sind in den Einstellungen wählbar. Bereits ausdrücklich gewählte Sprachen bleiben erhalten. Automatische Sprachauswahl ist weiterhin möglich.
- Demokunden, Aufgaben, Notizen, Termine, Erinnerungen, Vorlagen und neue Musterdateien sind deutsch. Bestehende Demodatensätze werden anhand bekannter Beispieltexte übersetzt; echte Kundendaten bleiben unverändert. Bestehende Dateien werden nicht überschrieben. Neue deutsche MUSTER-Dateien werden zusätzlich im Dokumente-Ordner erstellt.
- Neue Datenordner: Clientora/Kunden, Clientora/Sicherungen, Clientora/Vorlagen. Bestehende türkisch benannte Ordner bleiben auf der Festplatte erhalten und werden weiterverwendet. Alte Unterordner werden in Clientora mit deutschen Anzeigenamen dargestellt. Vorhandene Kundenordner behalten ihre physischen Namen.
- Bei neuen deutschen Datenordnern muss der optionale Dateimanager-Helfer aktualisiert werden.

## Funktionen und Grenzen

- Kundenübersicht, Archivierung und Reaktivierung, individuelle Felder, wiederverwendbare Vorlagen, Dokumenten-Checklisten, Notizen, Aufgaben, Kalender, Erinnerungen.
- Lokale Dateien und Ordner, standardmäßig Dokumente. Frei wählbare Unterordner. Browser-Downloads lassen sich nur bei sicher zugeordneten Clientora-Linkdownloads und korrekt gesetztem Downloadpfad automatisch zuordnen; normale Downloads müssen manuell zugeordnet werden.
- Getrennte Browserfenster sind keine getrennten Chrome-Profile. Cookies und Websitzungen werden geteilt. Vor jeder Anmeldung das Konto prüfen.
- Passworttresor und Metadaten-Sicherung verwenden PBKDF2 und AES-GCM. Dokumente werden nicht separat verschlüsselt. Ordner und Sicherungen können über einen lokal synchronisierten Cloud-Ordner gesichert werden; Clientora nutzt keine Cloud-API. Gleichzeitiger Betrieb mehrerer Installationen mit einem Datenbestand wird nicht unterstützt.
- Optionale automatische verschlüsselte Sicherung, wenn Chrome läuft und Ordnerzugriff besteht. Passwörter sicher aufbewahren. Erinnerungen können bei geschlossenem Chrome verspätet erscheinen.
- Dateimanager-Helfer: das aktuelle Clientora-Setup aus GitHub Releases. Erweiterungs-ID und Clientora-Datenordner angeben. Keine Administratorrechte oder Netzwerkverbindung erforderlich. Nur für das Öffnen von Kundenordnern nötig.
- Echte Chrome-Integration, Betriebssysteme, Dateiberechtigungen und Datenschutz/Sicherheit müssen vor produktivem Einsatz geprüft werden.
