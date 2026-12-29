// Safari と同じ描画エンジン（WKWebView）でページを開き、標準入力の命令（1行 = 1つの JSON）で動かす。
//   {"load":"http://…"} {"size":[402,654]} {"js":"式や文（return で値を返す）"} {"shot":"/path/x.png","scale":2} {"wait":0.5} {"quit":1}
// 返事も 1行 = 1つの JSON。画面の外の窓で動くので、画面には何も出ない。
// 使うのは tools/game_lab/safari_lines.py だけ（組み立ても、あちらが自動で行う）。大きさ・ブラウザの名乗りは、環境変数 WK_W・WK_H・WK_UA で渡す。
import AppKit
import WebKit

final class Page: NSObject, NSApplicationDelegate, WKNavigationDelegate {
    var win: NSWindow!, web: WKWebView!, loaded: ((String) -> Void)?
    func applicationDidFinishLaunching(_ n: Notification) {
        let c = WKWebViewConfiguration()
        c.websiteDataStore = .nonPersistent()
        c.mediaTypesRequiringUserActionForPlayback = []
        c.preferences.setValue(true, forKey: "developerExtrasEnabled")
        let w = Double(ProcessInfo.processInfo.environment["WK_W"] ?? "402")!, h = Double(ProcessInfo.processInfo.environment["WK_H"] ?? "654")!
        web = WKWebView(frame: NSRect(x: 0, y: 0, width: w, height: h), configuration: c)
        if let ua = ProcessInfo.processInfo.environment["WK_UA"], !ua.isEmpty { web.customUserAgent = ua }
        web.navigationDelegate = self
        let s = NSSelectorFromString("_setWindowOcclusionDetectionEnabled:")
        if web.responds(to: s), let m = web.method(for: s) { typealias F = @convention(c) (AnyObject, Selector, Bool) -> Void; unsafeBitCast(m, to: F.self)(web, s, false) }
        win = NSWindow(contentRect: NSRect(x: -5000, y: -5000, width: w, height: h), styleMask: [.borderless], backing: .buffered, defer: false)
        win.contentView = web
        win.orderBack(nil)
        Thread.detachNewThread { while let l = readLine() { let d = DispatchSemaphore(value: 0); DispatchQueue.main.async { self.run(l) { r in self.say(r); d.signal() } }; d.wait() }; DispatchQueue.main.async { NSApp.terminate(nil) } }
        say(["ready": true, "webkit": Bundle(identifier: "com.apple.WebKit")?.infoDictionary?["CFBundleVersion"] as? String ?? "?"])
    }
    func say(_ o: Any) { let d = (try? JSONSerialization.data(withJSONObject: o, options: [.fragmentsAllowed])) ?? Data("{}".utf8); FileHandle.standardOutput.write(d); FileHandle.standardOutput.write(Data("\n".utf8)) }
    func run(_ l: String, _ done: @escaping ([String: Any]) -> Void) {
        guard let o = (try? JSONSerialization.jsonObject(with: Data(l.utf8))) as? [String: Any] else { return done(["error": "json"]) }
        if let u = o["load"] as? String, let url = URL(string: u) { loaded = { e in done(e.isEmpty ? ["ok": true] : ["error": e]) }; web.load(URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData)) }
        else if let s = o["size"] as? [Double] { win.setContentSize(NSSize(width: s[0], height: s[1])); web.frame = NSRect(x: 0, y: 0, width: s[0], height: s[1]); DispatchQueue.main.asyncAfter(deadline: .now() + 0.3) { done(["ok": true]) } }
        else if let j = o["js"] as? String { web.callAsyncJavaScript(j, arguments: [:], in: nil, in: .page) { r in switch r { case .success(let v): done(["value": JSONSerialization.isValidJSONObject([v]) ? v : "\(v)"]); case .failure(let e): done(["error": "\((e as NSError).userInfo["WKJavaScriptExceptionMessage"] ?? e.localizedDescription)"]) } } }
        else if let p = o["shot"] as? String {
            let c = WKSnapshotConfiguration(); c.afterScreenUpdates = true
            c.snapshotWidth = NSNumber(value: Double(web.frame.width) * ((o["scale"] as? Double) ?? 1) / Double(win.backingScaleFactor) * Double(win.backingScaleFactor))
            web.takeSnapshot(with: c) { img, e in
                guard let img = img, let t = img.tiffRepresentation, let b = NSBitmapImageRep(data: t), let d = b.representation(using: .png, properties: [:]) else { return done(["error": "\(e?.localizedDescription ?? "shot")"]) }
                do { try d.write(to: URL(fileURLWithPath: p)); done(["ok": true, "w": b.pixelsWide, "h": b.pixelsHigh]) } catch { done(["error": "\(error)"]) } } }
        else if let t = o["wait"] as? Double { DispatchQueue.main.asyncAfter(deadline: .now() + t) { done(["ok": true]) } }
        else if o["quit"] != nil { done(["ok": true]); NSApp.terminate(nil) }
        else { done(["error": "unknown"]) }
    }
    func webView(_ w: WKWebView, didFinish n: WKNavigation!) { loaded?(""); loaded = nil }
    func webView(_ w: WKWebView, didFail n: WKNavigation!, withError e: Error) { loaded?(e.localizedDescription); loaded = nil }
    func webView(_ w: WKWebView, didFailProvisionalNavigation n: WKNavigation!, withError e: Error) { loaded?(e.localizedDescription); loaded = nil }
}
let app = NSApplication.shared
app.setActivationPolicy(.prohibited)
let page = Page()
app.delegate = page
app.run()
