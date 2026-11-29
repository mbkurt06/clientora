# Native Helper

Der Go-Quellcode wird separat im Branch native-build gepflegt. Der Build-Workflow in main verwendet den festgelegten Quellcode-Commit 6981e98057bfaebfc261de9fca497719235636f8. Bei Änderungen am Helfer muss dieser Commit im Workflow aktualisiert werden.

Endnutzer benötigen Go nicht. Nach erfolgreichem Build stehen die kompilierten Setup-Dateien unter Setup/Windows, Setup/macOS und Setup/Linux zur Verfügung. Python-Dateien in diesem Ordner sind nur eine vorübergehende Rückfalloption für bisherige Entwicklerinstallationen. Testpakete sind nicht öffentlich signiert/notarisiert.
