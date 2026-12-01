import Cocoa
import UserNotifications
import Darwin

final class ClientoraNotifications: NSObject, NSApplicationDelegate, UNUserNotificationCenterDelegate {
    private let center = UNUserNotificationCenter.current()
    private let args = Array(CommandLine.arguments.dropFirst())
    private func labels(_ lang: String) -> (String,String,String) {
        if lang == "tr" { return ("Aç","1 saat ertele","Tamamlandı") }
        if lang == "en" { return ("Open","Snooze 1h","Done") }
        return ("Öffnen","1 Stunde später","Erledigt")
    }
    private func finish(_ code: Int32, _ message: String = "") {
        if !message.isEmpty { FileHandle.standardError.write(Data(message.utf8)) }
        DispatchQueue.main.async { exit(code) }
    }
    private func valid(_ browser: String, _ token: String) -> Bool {
        return ["firefox","chrome"].contains(browser) &&
            token.range(of: "^[a-f0-9]{32}$", options: .regularExpression) != nil
    }
    func applicationWillFinishLaunching(_ notification: Notification) {
        center.delegate = self
        let categories = ["de","en","tr"].map { lang -> UNNotificationCategory in
            let (open,snooze,done) = labels(lang)
            return UNNotificationCategory(identifier: "CLIENTORA_"+lang, actions: [
                UNNotificationAction(identifier: "open", title: open, options: [.foreground]),
                UNNotificationAction(identifier: "snooze", title: snooze, options: []),
                UNNotificationAction(identifier: "done", title: done, options: [])
            ], intentIdentifiers: [], options: [])
        }
        center.setNotificationCategories(Set(categories))
    }
    func applicationDidFinishLaunching(_ notification: Notification) {
        if args == ["--authorize"] {
            NSApp.activate(ignoringOtherApps: true)
            center.requestAuthorization(options: [.alert,.sound]) { granted,error in
                self.finish(granted && error == nil ? 0 : 1, error?.localizedDescription ?? (granted ? "" : "Notifications not authorized"))
            }
            return
        }
        if args.count == 5 && args[0] == "--notify" {
            let browser=args[1], token=args[2], lang=args[3], test=args[4]=="test"
            guard ["firefox","chrome"].contains(browser), ["de","en","tr"].contains(lang),
                (test || valid(browser,token)) else { finish(2,"Invalid notification"); return }
            center.getNotificationSettings { settings in
                guard settings.authorizationStatus == .authorized || settings.authorizationStatus == .provisional else {
                    self.finish(1,"Notifications not authorized"); return
                }
                let content = UNMutableNotificationContent()
                content.title = browser=="firefox" ? "Clientora Firefox" : "Clientora Chrome"
                if lang=="tr" { content.body=test ? "Clientora test bildirimi." : "Bir hatırlatmanız var. Ayrıntılar için Clientora'yı açın." }
                else if lang=="en" { content.body=test ? "Clientora test notification." : "A reminder is due. Open Clientora for details." }
                else { content.body=test ? "Clientora Test-Benachrichtigung." : "Eine Erinnerung ist fällig. Details in Clientora öffnen." }
                content.sound = .default
                if !test {
                    content.categoryIdentifier = "CLIENTORA_"+lang
                    content.userInfo = ["browser":browser,"token":token]
                }
                self.center.add(UNNotificationRequest(identifier: test ? UUID().uuidString : token, content:content, trigger:nil)) { error in
                    self.finish(error == nil ? 0 : 1, error?.localizedDescription ?? "")
                }
            }
            return
        }
        // When macOS launches the app for a notification action, wait for the delegate callback.
        DispatchQueue.main.asyncAfter(deadline: .now()+30) { self.finish(0) }
    }
    func userNotificationCenter(_ center: UNUserNotificationCenter, willPresent notification: UNNotification,
                                withCompletionHandler completionHandler: @escaping (UNNotificationPresentationOptions) -> Void) {
        completionHandler([.banner,.list,.sound])
    }
    func userNotificationCenter(_ center: UNUserNotificationCenter, didReceive response: UNNotificationResponse,
                                withCompletionHandler completionHandler: @escaping () -> Void) {
        let info=response.notification.request.content.userInfo
        let action=response.actionIdentifier == UNNotificationDefaultActionIdentifier ? "open" : response.actionIdentifier
        guard let browser=info["browser"] as? String, let token=info["token"] as? String,
            valid(browser,token), ["open","snooze","done"].contains(action) else { completionHandler(); finish(0); return }
        let helper=Bundle.main.bundleURL.deletingLastPathComponent().appendingPathComponent("clientora-helper")
        let p=Process();p.executableURL=helper;p.arguments=["--notification-action",browser,token,action]
        do { try p.run(); p.waitUntilExit() } catch { completionHandler();finish(1,error.localizedDescription);return }
        completionHandler();finish(p.terminationStatus)
    }
}
let app=NSApplication.shared
let delegate=ClientoraNotifications()
app.setActivationPolicy(.accessory)
app.delegate=delegate
app.run()
