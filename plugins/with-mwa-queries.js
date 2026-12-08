// Config plugin: Android 11+ package visibility. Without a <queries> entry for the MWA association
// scheme, Linking.canOpenURL('solana-wallet:…') always answers false, so the app could not tell
// "no wallet installed" from "wallet present". With it, Connect & Sign checks first and shows install
// guidance instead of an MWA error when no Mobile Wallet Adapter wallet is on the phone.
const { withAndroidManifest } = require('expo/config-plugins')

module.exports = function withMwaQueries(config) {
  return withAndroidManifest(config, (cfg) => {
    const manifest = cfg.modResults.manifest
    const queries = manifest.queries ?? [{}]
    const q = queries[0]
    q.intent = q.intent ?? []
    const has = q.intent.some((i) => (i.data ?? []).some((d) => d.$?.['android:scheme'] === 'solana-wallet'))
    if (!has) {
      q.intent.push({
        action: [{ $: { 'android:name': 'android.intent.action.VIEW' } }],
        category: [{ $: { 'android:name': 'android.intent.category.BROWSABLE' } }],
        data: [{ $: { 'android:scheme': 'solana-wallet' } }],
      })
    }
    manifest.queries = queries
    return cfg
  })
}
