import ExpoModulesCore
import UIKit

private let esogramThemeKey = "esogram.themeMode"

private func esogramSavedThemeIsDark() -> Bool {
  return UserDefaults.standard.string(forKey: esogramThemeKey) == "dark"
}

private func esogramSavedThemeColor() -> UIColor {
  return esogramSavedThemeIsDark() ? .black : .white
}

public class EsogramThemeModule: Module {
  public func definition() -> ModuleDefinition {
    Name("EsogramTheme")

    Function("setTheme") { (mode: String) in
      UserDefaults.standard.set(mode == "dark" ? "dark" : "light", forKey: esogramThemeKey)
      UserDefaults.standard.synchronize()
    }

    Function("getTheme") { () -> String in
      return esogramSavedThemeIsDark() ? "dark" : "light"
    }
  }
}

public class EsogramThemeAppDelegateSubscriber: ExpoAppDelegateSubscriber {
  public func customizeRootView(_ rootView: UIView) {
    let dark = esogramSavedThemeIsDark()
    let color = esogramSavedThemeColor()
    rootView.backgroundColor = color
    rootView.window?.backgroundColor = color
    rootView.overrideUserInterfaceStyle = dark ? .dark : .light
  }
}
