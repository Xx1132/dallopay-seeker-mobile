// TEMPORARY web-preview stub for the 2026-12-08 demo recording (not committed). NFC needs the Android build.
export async function nfcStatus(): Promise<'ready' | 'disabled' | 'unsupported'> { return 'unsupported' }
export async function readNfcPayload(): Promise<string> { throw new Error('NFC needs the Android app') }
export async function writeNfcPayload(_uri: string): Promise<void> { throw new Error('NFC needs the Android app') }
export function cancelNfc() {}
