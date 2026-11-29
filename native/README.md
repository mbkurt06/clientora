# Native Helper

Der Go-Quellcode wird separat im Branch native-build gepflegt. Der Build-Workflow in main verwendet den festgelegten Quellcode-Commit 0a831b9554d3a7a0e0328e4206e5b9a5e68438ef. Bei Änderungen am Helfer muss dieser Commit im Workflow aktualisiert werden.

Endnutzer benötigen Go nicht. Nach erfolgreichem Build stehen die kompilierten Setup-Dateien unter Setup/Windows, Setup/macOS und Setup/Linux zur Verfügung. Python-Dateien in diesem Ordner sind nur eine vorübergehende Rückfalloption für bisherige Entwicklerinstallationen. Testpakete sind nicht öffentlich signiert/notarisiert.
