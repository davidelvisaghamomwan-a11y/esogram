import ExpoModulesCore

public class EsogramFaceArModule: Module {
  public func definition() -> ModuleDefinition {
    Name("EsogramFaceAr")

    Function("isAvailable") { () -> Bool in
      return false
    }

    AsyncFunction("detectFacesAsync") { (_ imageUri: String) -> [[String: Any]] in
      return []
    }
  }
}
