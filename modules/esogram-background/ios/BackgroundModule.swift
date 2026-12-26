import AVFoundation
import ExpoModulesCore
import UIKit

public class EsogramBackgroundModule: Module {
  private var tasks: [String: UIBackgroundTaskIdentifier] = [:]

  public func definition() -> ModuleDefinition {
    Name("EsogramBackground")

    Function("start") { (kind: String, title: String, body: String) in
      DispatchQueue.main.async {
        if kind == "call" || kind == "live" {
          self.configureCallAudioSession()
        }
        self.beginTask(kind: kind)
      }
    }

    Function("stop") { (kind: String) in
      DispatchQueue.main.async {
        self.endTask(kind: kind)
        if self.tasks.isEmpty && (kind == "call" || kind == "live") {
          try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
        }
      }
    }
  }

  private func beginTask(kind: String) {
    if tasks[kind] != nil { return }
    let task = UIApplication.shared.beginBackgroundTask(withName: "esogram.\(kind)") { [weak self] in
      self?.endTask(kind: kind)
    }
    tasks[kind] = task
  }

  private func endTask(kind: String) {
    guard let task = tasks.removeValue(forKey: kind) else { return }
    if task != .invalid {
      UIApplication.shared.endBackgroundTask(task)
    }
  }

  private func configureCallAudioSession() {
    let session = AVAudioSession.sharedInstance()
    do {
      try session.setCategory(.playAndRecord, mode: .voiceChat, options: [.allowBluetooth, .defaultToSpeaker])
      try session.setActive(true)
    } catch {
      // The call can still try to use the default audio route.
    }
  }
}
