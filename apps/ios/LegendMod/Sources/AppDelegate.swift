import UIKit

@main
final class AppDelegate: UIResponder, UIApplicationDelegate {
    var window: UIWindow?
    private var rootController: WebViewController?

    func application(
        _ application: UIApplication,
        didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil
    ) -> Bool {
        let controller = WebViewController()
        rootController = controller

        let win = UIWindow(frame: UIScreen.main.bounds)
        win.backgroundColor = UIColor(red: 0, green: 20/255, blue: 36/255, alpha: 1)
        win.rootViewController = controller
        win.makeKeyAndVisible()
        window = win

        if let url = launchOptions?[.url] as? URL {
            controller.openExternalEntry(url: url)
        } else if let shortcut = launchOptions?[.shortcutItem] as? UIApplicationShortcutItem {
            controller.openShortcut(type: shortcut.type)
        }
        return true
    }

    func application(
        _ application: UIApplication,
        performActionFor shortcutItem: UIApplicationShortcutItem,
        completionHandler: @escaping (Bool) -> Void
    ) {
        let handled = rootController?.openShortcut(type: shortcutItem.type) ?? false
        completionHandler(handled)
    }

    func application(
        _ app: UIApplication,
        open url: URL,
        options: [UIApplication.OpenURLOptionsKey: Any] = [:]
    ) -> Bool {
        rootController?.openExternalEntry(url: url)
        return true
    }

    func application(
        _ application: UIApplication,
        continue userActivity: NSUserActivity,
        restorationHandler: @escaping ([UIUserActivityRestoring]?) -> Void
    ) -> Bool {
        if userActivity.activityType == NSUserActivityTypeBrowsingWeb,
           let url = userActivity.webpageURL {
            rootController?.openExternalEntry(url: url)
            return true
        }
        return false
    }

    func applicationWillResignActive(_ application: UIApplication) {
        application.isIdleTimerDisabled = false
        rootController?.handleAppBackgrounded()
    }

    func applicationDidBecomeActive(_ application: UIApplication) {
        application.isIdleTimerDisabled = true
        rootController?.handleAppForegrounded()
    }
}
