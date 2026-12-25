import UIKit
import Capacitor
import Vision
import VisionKit
import LocalAuthentication

@objc(PutzPilotNative)
public class PutzPilotNative: CAPPlugin, CAPBridgedPlugin, VNDocumentCameraViewControllerDelegate {
    public let identifier = "PutzPilotNative"
    public let jsName = "PutzPilotNative"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "features", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "scanDocument", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "recognize", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "authenticate", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "setPrivacy", returnType: CAPPluginReturnPromise),
    ]
    static let privacyKey = "putzpilot.privacy"
    private var pending: CAPPluginCall?

    @objc func features(_ call: CAPPluginCall) {
        DispatchQueue.global(qos: .userInitiated).async {
            let ctx = LAContext()
            let bio = ctx.canEvaluatePolicy(.deviceOwnerAuthenticationWithBiometrics, error: nil)
            let name = bio ? (ctx.biometryType == .faceID ? "Face ID" : "Touch ID") : ""
            DispatchQueue.main.async { call.resolve(["documents": VNDocumentCameraViewController.isSupported, "biometry": name]) }
        }
    }
    @objc func scanDocument(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard VNDocumentCameraViewController.isSupported, self.pending == nil else { call.reject("unavailable"); return }
            self.pending = call
            let vc = VNDocumentCameraViewController()
            vc.delegate = self
            self.bridge?.viewController?.present(vc, animated: true)
        }
    }
    private func finish(_ data: [String: Any]?, _ error: String? = nil) {
        let call = pending; pending = nil
        if let data { call?.resolve(data) } else { call?.reject(error ?? "cancelled") }
    }
    public func documentCameraViewController(_ controller: VNDocumentCameraViewController, didFinishWith scan: VNDocumentCameraScan) {
        controller.dismiss(animated: true)
        let images = (0..<min(scan.pageCount, 4)).map { scan.imageOfPage(at: $0) }
        DispatchQueue.global(qos: .userInitiated).async {
            let pages = images.compactMap { $0.jpegData(compressionQuality: 0.85)?.base64EncodedString() }
            DispatchQueue.main.async { self.finish(["pages": pages]) }
        }
    }
    public func documentCameraViewControllerDidCancel(_ controller: VNDocumentCameraViewController) { controller.dismiss(animated: true); finish(nil) }
    public func documentCameraViewController(_ controller: VNDocumentCameraViewController, didFailWithError error: Error) { controller.dismiss(animated: true); finish(nil, "camera") }
    @objc func recognize(_ call: CAPPluginCall) {
        guard let b64 = call.getString("data"), let data = Data(base64Encoded: b64), let image = UIImage(data: data)?.cgImage else { call.reject("image"); return }
        DispatchQueue.global(qos: .userInitiated).async {
            let req = VNRecognizeTextRequest()
            req.recognitionLevel = .accurate
            req.usesLanguageCorrection = false
            req.recognitionLanguages = ["de-DE", "en-US"]
            let handler = VNImageRequestHandler(cgImage: image, options: [:])
            do { try handler.perform([req]) } catch { call.reject("ocr"); return }
            let lines: [String] = (req.results ?? []).compactMap { $0.topCandidates(1).first?.string }
            call.resolve(["text": lines.joined(separator: "\n"), "lines": lines])
        }
    }
    @objc func authenticate(_ call: CAPPluginCall) {
        let ctx = LAContext()
        ctx.evaluatePolicy(.deviceOwnerAuthentication, localizedReason: call.getString("reason") ?? "PutzPilot entsperren") { ok, _ in
            call.resolve(["ok": ok])
        }
    }
    @objc func setPrivacy(_ call: CAPPluginCall) {
        UserDefaults.standard.set(call.getBool("on") ?? false, forKey: Self.privacyKey)
        call.resolve()
    }
}
class MainViewController: CAPBridgeViewController {
    override func capacitorDidLoad() { bridge?.registerPluginInstance(PutzPilotNative()) }
}
