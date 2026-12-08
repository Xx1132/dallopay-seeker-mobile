/**
 * Biometric gate before Mobile Wallet Adapter signing.
 * Order on every payment: Circuit Breaker verdict (fail-closed) -> Android BiometricPrompt -> MWA sign.
 * expo-local-authentication shows the system BiometricPrompt (fingerprint / face, or the device PIN
 * when the user allows the credential fallback).
 */
import * as LocalAuthentication from 'expo-local-authentication'

export type BiometricResult =
  | { ok: true; method: 'biometric' | 'device_credential'; enrolled: true }
  | { ok: true; method: 'not_enrolled'; enrolled: false }
  | { ok: false; reason: string }

export async function biometricStatus() {
  const [hardware, enrolled, level, types] = await Promise.all([
    LocalAuthentication.hasHardwareAsync().catch(() => false),
    LocalAuthentication.isEnrolledAsync().catch(() => false),
    LocalAuthentication.getEnrolledLevelAsync().catch(() => LocalAuthentication.SecurityLevel.NONE),
    LocalAuthentication.supportedAuthenticationTypesAsync().catch(() => [] as LocalAuthentication.AuthenticationType[]),
  ])
  return { hardware, enrolled, level, types }
}

/**
 * Ask for the biometric before the wallet opens. A device with no screen lock at all cannot show a
 * prompt; the payment then continues to the wallet's own approval and the UI says so (it never
 * claims a biometric check that did not happen). A cancel or a failed match stops the payment.
 */
export async function biometricGate(label: string): Promise<BiometricResult> {
  const s = await biometricStatus()
  if (s.level === LocalAuthentication.SecurityLevel.NONE) return { ok: true, method: 'not_enrolled', enrolled: false }
  const r = await LocalAuthentication.authenticateAsync({
    promptMessage: label,
    promptSubtitle: 'DalloPay · confirm before your wallet signs',
    cancelLabel: 'Cancel',
    disableDeviceFallback: false,
    requireConfirmation: false,
  })
  if (r.success) {
    return { ok: true, method: s.level === LocalAuthentication.SecurityLevel.SECRET ? 'device_credential' : 'biometric', enrolled: true }
  }
  return { ok: false, reason: r.error === 'user_cancel' || r.error === 'system_cancel' ? 'Biometric check cancelled — nothing was signed.' : `Biometric check failed (${r.error}) — nothing was signed.` }
}
