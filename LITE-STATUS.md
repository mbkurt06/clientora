# Clientora Lite — development preview 0.1.0

Separate from main. Do not install over the normal extension. No production installer is published yet.

This iteration simplifies visible navigation, customer tabs, tasks and settings, retaining existing fields, vault, grouped site library and document UI. Advanced backend code remains and must be pruned/guarded before release. Field rename/order and multi-group assignment need further work. Native calls are redirected to com.clientora.lite.filemanager so the normal helper is not reused. A separate compatible helper installer and browser/profile integration tests are required before document operations or Chrome isolated workspaces can be considered working. Firefox has a new Gecko ID; Chrome must be loaded from a distinct path (no shared manifest key). Data folder names are distinct. Do not reuse normal backups with this preview.

No local runtime or browser tests have been executed. Run node --check on JavaScript, the existing compatible tests, and browser/native isolation tests before publishing. The normal distribution workflow targets main; do not dispatch it on this branch.
