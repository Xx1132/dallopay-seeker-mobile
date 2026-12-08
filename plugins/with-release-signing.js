// Config plugin: sign the release APK with an upload key when CI provides one.
//
// The Solana dApp Store rejects debug-signed builds and needs the same key for every release. Expo's
// template signs `release` with the debug keystore. With this plugin, the release build uses
// android/app/release.keystore when the environment provides ANDROID_KEY_ALIAS, ANDROID_KEYSTORE_PASSWORD
// and ANDROID_KEY_PASSWORD (the workflow writes the keystore from the ANDROID_KEYSTORE_BASE64 secret).
// Without them it falls back to the debug keystore, so forks and local builds still work.
const { withAppBuildGradle } = require('expo/config-plugins')

const BLOCK = `
        release {
            if (System.getenv('ANDROID_KEY_ALIAS') && file('release.keystore').exists()) {
                storeFile file('release.keystore')
                storePassword System.getenv('ANDROID_KEYSTORE_PASSWORD')
                keyAlias System.getenv('ANDROID_KEY_ALIAS')
                keyPassword System.getenv('ANDROID_KEY_PASSWORD')
            } else {
                storeFile file('debug.keystore')
                storePassword 'android'
                keyAlias 'androiddebugkey'
                keyPassword 'android'
            }
        }`

module.exports = function withReleaseSigning(config) {
  return withAppBuildGradle(config, (cfg) => {
    let g = cfg.modResults.contents
    if (!g.includes("file('release.keystore')")) {
      g = g.replace(/signingConfigs\s*\{\s*\n(\s*)debug\s*\{/, (m) => m.replace(/debug\s*\{$/, '') + BLOCK.trimStart() + '\n        debug {')
      g = g.replace(/(release\s*\{[^}]*?)signingConfig signingConfigs\.debug/, '$1signingConfig signingConfigs.release')
    }
    cfg.modResults.contents = g
    return cfg
  })
}
