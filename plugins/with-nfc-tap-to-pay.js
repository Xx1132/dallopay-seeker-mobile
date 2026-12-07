// Config plugin: Expo prefixes intent-filter actions with "android.intent.action.",
// which breaks NFC NDEF dispatch. Rewrite to the real NDEF_DISCOVERED action so tapping a
// DalloPay NFC tag (dallopay://pay?...) launches the app straight into the payment screen.
const { withAndroidManifest } = require('expo/config-plugins')

module.exports = function withNfcTapToPay(config) {
  return withAndroidManifest(config, (cfg) => {
    const app = cfg.modResults.manifest.application?.[0]
    for (const activity of app?.activity ?? []) {
      for (const filter of activity['intent-filter'] ?? []) {
        for (const action of filter.action ?? []) {
          const name = action.$['android:name']
          if (name && name.includes('nfc.action.NDEF_DISCOVERED')) {
            action.$['android:name'] = 'android.nfc.action.NDEF_DISCOVERED'
          }
        }
      }
    }
    const perms = cfg.modResults.manifest['uses-feature'] ?? []
    if (!perms.some((p) => p.$['android:name'] === 'android.hardware.nfc')) {
      perms.push({ $: { 'android:name': 'android.hardware.nfc', 'android:required': 'false' } })
    }
    cfg.modResults.manifest['uses-feature'] = perms
    return cfg
  })
}
