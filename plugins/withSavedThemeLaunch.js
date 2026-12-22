const fs = require('node:fs');
const path = require('node:path');
const { withAndroidStyles, withDangerousMod, withInfoPlist } = require('@expo/config-plugins');

const MARKER_START = '  // @esogram-theme-begin';
const MARKER_END = '  // @esogram-theme-end';

function setStyleItem(style, name, value) {
  if (!style.item) style.item = [];
  const existing = style.item.find((item) => item.$ && item.$.name === name);
  const item = { $: { name }, _: value };
  if (existing) {
    existing._ = value;
  } else {
    style.item.push(item);
  }
}

function withAndroidThemeStyles(config) {
  return withAndroidStyles(config, (config) => {
    const styles = config.modResults.resources.style || [];
    const appTheme = styles.find((style) => style.$ && style.$.name === 'AppTheme');
    if (appTheme) {
      // Never let Android's DayNight theme follow the phone setting.
      appTheme.$.parent = 'Theme.AppCompat.Light.NoActionBar';
      setStyleItem(appTheme, 'android:windowBackground', '@android:color/transparent');
      setStyleItem(appTheme, 'android:windowActionBar', 'false');
      setStyleItem(appTheme, 'android:windowNoTitle', 'true');
      setStyleItem(appTheme, 'android:statusBarColor', '@android:color/transparent');
      setStyleItem(appTheme, 'android:navigationBarColor', '@android:color/transparent');
      setStyleItem(appTheme, 'android:windowLightStatusBar', 'true');
      setStyleItem(appTheme, 'android:forceDarkAllowed', 'false');
    }

    const splashTheme = styles.find((style) => style.$ && style.$.name === 'Theme.App.SplashScreen');
    if (splashTheme) {
      // MainActivity sets the real window colour from the saved account theme.
      // Transparent prevents the system from showing a white or dark flash.
      setStyleItem(splashTheme, 'windowSplashScreenBackground', '@android:color/transparent');
      // Android 12 draws this icon in a large white mask unless it is replaced.
      setStyleItem(splashTheme, 'windowSplashScreenAnimatedIcon', '@drawable/esogram_splash_icon');
      setStyleItem(splashTheme, 'windowSplashScreenAnimationDuration', '0');
      setStyleItem(splashTheme, 'android:windowBackground', '@android:color/transparent');
      setStyleItem(splashTheme, 'android:windowActionBar', 'false');
      setStyleItem(splashTheme, 'android:windowNoTitle', 'true');
      setStyleItem(splashTheme, 'android:statusBarColor', '@android:color/transparent');
      setStyleItem(splashTheme, 'android:navigationBarColor', '@android:color/transparent');
      setStyleItem(splashTheme, 'android:windowLightStatusBar', 'true');
    }
    return config;
  });
}

function stripExistingThemeBlock(source) {
  const pattern = new RegExp(`\\n?${MARKER_START.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}[\\s\\S]*?${MARKER_END.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\n?`, 'g');
  return source.replace(pattern, '\n');
}

function withAndroidMainActivity(config) {
  return withDangerousMod(config, [
    'android',
    async (config) => {
      const projectRoot = config.modRequest.platformProjectRoot;
      const packageName = config.android?.package || 'com.esogram.app';
      const mainActivityPath = path.join(
        projectRoot,
        'app',
        'src',
        'main',
        'java',
        ...packageName.split('.'),
        'MainActivity.kt'
      );
      if (!fs.existsSync(mainActivityPath)) return config;

      let source = fs.readFileSync(mainActivityPath, 'utf8');
      source = stripExistingThemeBlock(source);
      source = source.replace(/^[ \t]*esogramApplySavedTheme\(\)\n/gm, '');
      // Re-running prebuild must not stack the no-restore override. Leave the
      // super.onCreate line so the replacement below can run again.
      source = source.replace(/[ \t]*\/\/ @esogram-no-state-restore\n[^\n]*\n/g, '');
      source = source.replace(/\n{3,}/g, '\n\n');

      const imports = [
        'import android.content.Context',
        'import android.graphics.Color',
        'import android.graphics.drawable.ColorDrawable',
        'import androidx.core.view.WindowCompat',
      ];
      for (const line of imports) {
        if (!source.includes(line)) {
          source = source.replace(/(package [^\n]+\n)/, `$1${line}\n`);
        }
      }

      const helper = `${MARKER_START}
  private fun esogramSavedThemeIsDark(): Boolean =
    getSharedPreferences("esogram.theme", Context.MODE_PRIVATE).getString("mode", "light") == "dark"

  private fun esogramApplySavedTheme() {
    val dark = esogramSavedThemeIsDark()
    val background = Color.parseColor(if (dark) "#000000" else "#FFFFFF")
    window.setBackgroundDrawable(ColorDrawable(background))
    @Suppress("DEPRECATION")
    window.statusBarColor = Color.TRANSPARENT
    @Suppress("DEPRECATION")
    window.navigationBarColor = Color.TRANSPARENT
    window.decorView.setBackgroundColor(background)
    WindowCompat.getInsetsController(window, window.decorView).apply {
      isAppearanceLightStatusBars = !dark
      isAppearanceLightNavigationBars = !dark
    }
  }
${MARKER_END}

`;
      source = source.replace(/\n*([ \t]*)override fun onCreate\(/, `\n${helper}$1override fun onCreate(`);
      // Never let Android restore an old Activity/Fragment stack after a kill
      // or update. Passing null keeps the launch at the app's default entry.
      // Run the theme after super.onCreate: touching the window before Expo
      // installs the splash screen creates the decor view with the splash
      // theme, which has a native ActionBar (a black "Esogram" top bar).
      source = source.replace(
        /([ \t]*)super\.onCreate\([^)]*\)\n/,
        '$1// @esogram-no-state-restore\n$1// Ignore Android savedInstanceState so old screens never reopen.\n$1super.onCreate(null)\n$1esogramApplySavedTheme()\n'
      );

      fs.writeFileSync(mainActivityPath, source);
      return config;
    },
  ]);
}

function withAndroidNightColors(config) {
  return withDangerousMod(config, [
    'android',
    async (config) => {
      const nightColors = path.join(
        config.modRequest.platformProjectRoot,
        'app',
        'src',
        'main',
        'res',
        'values-night',
        'colors.xml'
      );
      if (fs.existsSync(nightColors)) {
        fs.writeFileSync(
          nightColors,
          '<resources>\n  <color name="splashscreen_background">#00000000</color>\n</resources>\n'
        );
      }
      const drawableDir = path.join(
        config.modRequest.platformProjectRoot,
        'app',
        'src',
        'main',
        'res',
        'drawable'
      );
      fs.mkdirSync(drawableDir, { recursive: true });
      fs.writeFileSync(
        path.join(drawableDir, 'esogram_splash_icon.xml'),
        '<?xml version="1.0" encoding="utf-8"?>\n<shape xmlns:android="http://schemas.android.com/apk/res/android" android:shape="rectangle">\n  <solid android:color="@android:color/transparent"/>\n  <size android:width="1dp" android:height="1dp"/>\n</shape>\n'
      );
      return config;
    },
  ]);
}

function withIosRootTheme(config) {
  config = withInfoPlist(config, (config) => {
    config.modResults.UIUserInterfaceStyle = 'Light';
    return config;
  });

  return withDangerousMod(config, [
    'ios',
    async (config) => {
      const iosRoot = config.modRequest.platformProjectRoot;
      const projectName = config.modRequest.projectName;
      const candidates = [
        path.join(iosRoot, projectName || '', 'AppDelegate.swift'),
        path.join(iosRoot, projectName || '', 'AppDelegate.mm'),
      ];
      for (const file of candidates) {
        if (!fs.existsSync(file)) continue;
        let source = fs.readFileSync(file, 'utf8');
        const marker = '// @esogram-theme-launch';
        if (source.includes(marker)) continue;
        if (file.endsWith('.swift')) {
          const call = `    ${marker}\n    let esogramDark = UserDefaults.standard.string(forKey: "esogram.themeMode") == "dark"\n    UIApplication.shared.windows.forEach { window in\n      window.backgroundColor = esogramDark ? .black : .white\n      window.overrideUserInterfaceStyle = esogramDark ? .dark : .light\n    }\n`;
          source = source.replace(
            /(application\(_ application: UIApplication, didFinishLaunchingWithOptions launchOptions: \[UIApplication\.LaunchOptionsKey: Any\]\?\) -> Bool \{\n)/,
            `$1${call}`
          );
        } else {
          const call = `  ${marker}\n  BOOL esogramDark = [[NSUserDefaults standardUserDefaults] stringForKey:@"esogram.themeMode"] && [[[NSUserDefaults standardUserDefaults] stringForKey:@"esogram.themeMode"] isEqualToString:@"dark"];\n  for (UIWindow *window in UIApplication.sharedApplication.windows) {\n    window.backgroundColor = esogramDark ? UIColor.blackColor : UIColor.whiteColor;\n    window.overrideUserInterfaceStyle = esogramDark ? UIUserInterfaceStyleDark : UIUserInterfaceStyleLight;\n  }\n`;
          source = source.replace(/(- \(BOOL\)application:\(UIApplication \*\)application didFinishLaunchingWithOptions:\(NSDictionary \*\)launchOptions\s*\{\n)/, `$1${call}`);
        }
        fs.writeFileSync(file, source);
      }
      return config;
    },
  ]);
}

module.exports = function withSavedThemeLaunch(config) {
  config = withAndroidThemeStyles(config);
  config = withAndroidMainActivity(config);
  config = withAndroidNightColors(config);
  config = withIosRootTheme(config);
  return config;
};
