import UIKit
import WebKit
import UniformTypeIdentifiers

/// 把 App 包内的 web/ 目录通过 xiaoman://app/ 提供给 WKWebView。
/// 用自定义 scheme 而不是 file://，可以拿到稳定来源，localStorage 持久化更可靠。
final class WebSchemeHandler: NSObject, WKURLSchemeHandler {
    private let root: URL
    private let mimeTypes: [String: String] = [
        "html": "text/html",
        "css": "text/css",
        "js": "application/javascript",
        "json": "application/json",
        "webmanifest": "application/manifest+json",
        "svg": "image/svg+xml",
        "png": "image/png",
        "jpg": "image/jpeg",
        "ico": "image/x-icon"
    ]

    init(root: URL) {
        self.root = root.standardizedFileURL
        super.init()
    }

    func webView(_ webView: WKWebView, start urlSchemeTask: WKURLSchemeTask) {
        guard let url = urlSchemeTask.request.url else {
            urlSchemeTask.didFail(with: NSError(domain: "XiaomanScheme", code: 400, userInfo: nil))
            return
        }
        var path = url.path.removingPercentEncoding ?? url.path
        if path.isEmpty || path == "/" { path = "/index.html" }
        while path.hasPrefix("/") { path.removeFirst() }

        let fileURL = root.appendingPathComponent(path).standardizedFileURL
        let rootPath = root.path.hasSuffix("/") ? root.path : root.path + "/"
        guard fileURL.path.hasPrefix(rootPath), FileManager.default.fileExists(atPath: fileURL.path) else {
            sendText(urlSchemeTask, url: url, code: 404, body: "not found")
            return
        }
        do {
            let data = try Data(contentsOf: fileURL)
            let ext = fileURL.pathExtension.lowercased()
            let mime = mimeTypes[ext] ?? "application/octet-stream"
            let encoding: String? = (mime.hasPrefix("text/") || mime.contains("json") || mime.contains("javascript") || mime.contains("xml")) ? "utf-8" : nil
            guard let response = URLResponse(url: url, mimeType: mime, expectedContentLength: data.count, textEncodingName: encoding) else {
                urlSchemeTask.didFail(with: NSError(domain: "XiaomanScheme", code: 500, userInfo: nil))
                return
            }
            urlSchemeTask.didReceive(response)
            urlSchemeTask.didReceive(data)
            urlSchemeTask.didFinish()
        } catch {
            sendText(urlSchemeTask, url: url, code: 500, body: "read error")
        }
    }

    func webView(_ webView: WKWebView, stop urlSchemeTask: WKURLSchemeTask) {}

    private func sendText(_ task: WKURLSchemeTask, url: URL, code: Int, body: String) {
        guard let response = HTTPURLResponse(
            url: url,
            statusCode: code,
            httpVersion: "HTTP/1.1",
            headerFields: ["Content-Type": "text/plain; charset=utf-8"]
        ) else {
            task.didFail(with: NSError(domain: "XiaomanScheme", code: code, userInfo: nil))
            return
        }
        task.didReceive(response)
        task.didReceive(Data(body.utf8))
        task.didFinish()
    }
}

/// 小满待办 3.5.0 · iOS 壳
/// 界面、逻辑、数据都在 web/ 里离线运行；原生层只负责承载网页、分享备份文件与选择备份文件。
final class ViewController: UIViewController, WKScriptMessageHandler, UIDocumentPickerDelegate {
    private var webView: WKWebView!

    override func viewDidLoad() {
        super.viewDidLoad()
        let paper = UIColor(red: 0xFB / 255.0, green: 0xF6 / 255.0, blue: 0xEA / 255.0, alpha: 1.0)
        view.backgroundColor = paper

        let config = WKWebViewConfiguration()
        let webRoot = Bundle.main.bundleURL.appendingPathComponent("web", isDirectory: true)
        config.setURLSchemeHandler(WebSchemeHandler(root: webRoot), forURLScheme: "xiaoman")

        let controller = WKUserContentController()
        controller.add(self, name: "xiaomanBridge")
        let shim = """
        window.XiaomanBridge = {
          shareBackup: function (filename, json) {
            window.webkit.messageHandlers.xiaomanBridge.postMessage({
              action: 'shareBackup',
              filename: String(filename || 'xiaoman-backup.json'),
              json: String(json || '')
            });
          },
          importBackup: function () {
            window.webkit.messageHandlers.xiaomanBridge.postMessage({ action: 'importBackup' });
          }
        };
        """
        controller.addUserScript(WKUserScript(source: shim, injectionTime: .atDocumentStart, forMainFrameOnly: true))
        config.userContentController = controller
        config.defaultWebpagePreferences.allowsContentJavaScript = true
        config.applicationNameForUserAgent = "XiaomanTodoApp/3.5.0"

        let web = WKWebView(frame: .zero, configuration: config)
        web.translatesAutoresizingMaskIntoConstraints = false
        web.backgroundColor = paper
        web.isOpaque = false
        web.scrollView.bounces = false
        web.scrollView.contentInsetAdjustmentBehavior = .never
        if #available(iOS 16.4, *) {
            web.isInspectable = true
        }
        view.addSubview(web)
        NSLayoutConstraint.activate([
            web.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            web.trailingAnchor.constraint(equalTo: view.trailingAnchor),
            web.topAnchor.constraint(equalTo: view.topAnchor),
            web.bottomAnchor.constraint(equalTo: view.bottomAnchor)
        ])
        webView = web

        if let url = URL(string: "xiaoman://app/index.html") {
            web.load(URLRequest(url: url))
        }
    }

    // MARK: - JS bridge

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.name == "xiaomanBridge",
              let body = message.body as? [String: Any],
              let action = body["action"] as? String else { return }

        if action == "shareBackup" {
            let rawName = (body["filename"] as? String) ?? "xiaoman-backup.json"
            let filename = rawName.isEmpty ? "xiaoman-backup.json" : rawName.replacingOccurrences(of: "/", with: "-")
            let json = (body["json"] as? String) ?? ""
            let url = FileManager.default.temporaryDirectory.appendingPathComponent(filename)
            do {
                try json.write(to: url, atomically: true, encoding: .utf8)
            } catch {
                showAlert("备份文件生成失败，请稍后再试。")
                return
            }
            let activity = UIActivityViewController(activityItems: [url], applicationActivities: nil)
            if let popover = activity.popoverPresentationController {
                popover.sourceView = view
                popover.sourceRect = CGRect(x: view.bounds.midX, y: view.bounds.midY, width: 1, height: 1)
                popover.permittedArrowDirections = []
            }
            present(activity, animated: true)
        } else if action == "importBackup" {
            let picker: UIDocumentPickerViewController
            if #available(iOS 14.0, *) {
                picker = UIDocumentPickerViewController(forOpeningContentTypes: [.json, .plainText], asCopy: true)
            } else {
                picker = UIDocumentPickerViewController(documentTypes: ["public.json", "public.plain-text"], in: .import)
            }
            picker.delegate = self
            picker.allowsMultipleSelection = false
            present(picker, animated: true)
        }
    }

    // MARK: - Backup import

    func documentPicker(_ controller: UIDocumentPickerViewController, didPickDocumentsAt urls: [URL]) {
        guard let url = urls.first else { return }
        let scoped = url.startAccessingSecurityScopedResource()
        defer { if scoped { url.stopAccessingSecurityScopedResource() } }
        do {
            let data = try Data(contentsOf: url)
            guard let text = String(data: data, encoding: .utf8) else {
                showAlert("备份文件不是 UTF-8 文本，无法读取。")
                return
            }
            webView.callAsyncJavaScript(
                "return window.XiaomanMobile && window.XiaomanMobile.importBackupText(text);",
                arguments: ["text": text],
                in: nil,
                in: .page,
                completionHandler: nil
            )
        } catch {
            showAlert("读取备份文件失败，请确认文件仍在原位置。")
        }
    }

    func documentPickerWasCancelled(_ controller: UIDocumentPickerViewController) {}

    private func showAlert(_ text: String) {
        let alert = UIAlertController(title: "小满待办", message: text, preferredStyle: .alert)
        alert.addAction(UIAlertAction(title: "好", style: .default))
        present(alert, animated: true)
    }

    deinit {
        webView?.configuration.userContentController.removeScriptMessageHandler(forName: "xiaomanBridge")
    }
}
