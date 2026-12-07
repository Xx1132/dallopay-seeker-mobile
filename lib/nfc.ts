/**
 * NFC Tap-to-Pay: a merchant writes a DalloPay request onto any NDEF sticker/card;
 * the customer taps it with the phone. Tags carry a URI record (dallopay://pay?...),
 * and the Android manifest has an NDEF_DISCOVERED filter so a tap can open the app directly.
 */
import NfcManager, { Ndef, NfcTech } from 'react-native-nfc-manager'

let started = false
async function ensureStarted() {
  if (!started) {
    await NfcManager.start()
    started = true
  }
}

export async function nfcStatus(): Promise<'ready' | 'disabled' | 'unsupported'> {
  try {
    const supported = await NfcManager.isSupported()
    if (!supported) return 'unsupported'
    await ensureStarted()
    return (await NfcManager.isEnabled()) ? 'ready' : 'disabled'
  } catch {
    return 'unsupported'
  }
}

function decodeRecord(rec: { tnf: number; type: number[] | string; payload: number[] }): string | null {
  const type = Array.isArray(rec.type) ? String.fromCharCode(...rec.type) : rec.type
  const bytes = Uint8Array.from(rec.payload)
  if (rec.tnf === Ndef.TNF_WELL_KNOWN && (type === 'U' || type === '55')) return Ndef.uri.decodePayload(bytes)
  if (rec.tnf === Ndef.TNF_WELL_KNOWN && (type === 'T' || type === '54')) return Ndef.text.decodePayload(bytes)
  if (rec.tnf === Ndef.TNF_ABSOLUTE_URI) return type
  return null
}

/** Waits for a tag tap and returns the first URI/text payload found. */
export async function readNfcPayload(): Promise<string> {
  await ensureStarted()
  try {
    await NfcManager.requestTechnology(NfcTech.Ndef)
    const tag = await NfcManager.getTag()
    for (const rec of tag?.ndefMessage ?? []) {
      const v = decodeRecord(rec as any)
      if (v) return v
    }
    throw new Error('Tag has no DalloPay payload')
  } finally {
    NfcManager.cancelTechnologyRequest().catch(() => {})
  }
}

export async function writeNfcPayload(uri: string): Promise<void> {
  await ensureStarted()
  try {
    await NfcManager.requestTechnology(NfcTech.Ndef)
    const bytes = Ndef.encodeMessage([Ndef.uriRecord(uri)])
    await NfcManager.ndefHandler.writeNdefMessage(bytes)
  } finally {
    NfcManager.cancelTechnologyRequest().catch(() => {})
  }
}

export function cancelNfc() {
  NfcManager.cancelTechnologyRequest().catch(() => {})
}
