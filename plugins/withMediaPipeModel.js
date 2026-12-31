const fs = require("fs");
const path = require("path");
const {
  withDangerousMod,
  withXcodeProject,
  IOSConfig,
} = require("@expo/config-plugins");

const MODEL_FILENAME = "face_landmarker.task";
const MODEL_SOURCE_REL = path.join("assets", "models", MODEL_FILENAME);

/**
 * Copies assets/models/face_landmarker.task into:
 * - Android: android/app/src/main/assets/face_landmarker.task
 * - iOS: <project>/face_landmarker.task + added as a Bundle Resource in Xcode
 */
function withMediaPipeModelAndroid(config) {
  return withDangerousMod(config, [
    "android",
    async (modConfig) => {
      const projectRoot = modConfig.modRequest.projectRoot;
      const src = path.join(projectRoot, MODEL_SOURCE_REL);
      if (!fs.existsSync(src)) {
        throw new Error(
          `[withMediaPipeModel] Model file not found at ${src}`,
        );
      }

      const destDir = path.join(
        modConfig.modRequest.platformProjectRoot,
        "app",
        "src",
        "main",
        "assets",
      );
      fs.mkdirSync(destDir, { recursive: true });
      fs.copyFileSync(src, path.join(destDir, MODEL_FILENAME));
      return modConfig;
    },
  ]);
}

function withMediaPipeModelIOS(config) {
  config = withDangerousMod(config, [
    "ios",
    async (modConfig) => {
      const projectRoot = modConfig.modRequest.projectRoot;
      const src = path.join(projectRoot, MODEL_SOURCE_REL);
      if (!fs.existsSync(src)) {
        throw new Error(
          `[withMediaPipeModel] Model file not found at ${src}`,
        );
      }

      const projectName = modConfig.modRequest.projectName;
      const destDir = path.join(
        modConfig.modRequest.platformProjectRoot,
        projectName,
      );
      fs.mkdirSync(destDir, { recursive: true });
      fs.copyFileSync(src, path.join(destDir, MODEL_FILENAME));
      return modConfig;
    },
  ]);

  return withXcodeProject(config, (modConfig) => {
    const projectName = modConfig.modRequest.projectName;
    const xcodeProject = modConfig.modResults;
    const resourcePath = `${projectName}/${MODEL_FILENAME}`;

    if (!xcodeProject.hasFile(resourcePath)) {
      IOSConfig.XcodeUtils.addResourceFileToGroup({
        filepath: resourcePath,
        groupName: projectName,
        project: xcodeProject,
        isBuildFile: true,
      });
    }
    return modConfig;
  });
}

function withMediaPipeModel(config) {
  config = withMediaPipeModelAndroid(config);
  config = withMediaPipeModelIOS(config);
  return config;
}

module.exports = withMediaPipeModel;
