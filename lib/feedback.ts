/**
 * POS feedback: what the phone does at the moments a cashier or customer must notice without looking.
 *
 *   paid     success haptic + rising chime   (payment confirmed, or a merchant sees the payment arrive)
 *   blocked  error haptic + two low notes     (Circuit Breaker BLOCK)
 *   offline  warning haptic + one soft tone   (lost connection: quotes paused, nothing can be signed)
 *   scan     light haptic only                (QR / NFC read)
 *
 * The sounds are short WAVs synthesized for this app (assets/sounds). Sound can be turned off in
 * Settings; haptics follow the system setting. Every call swallows errors: feedback must never break a
 * payment.
 */
import * as Haptics from 'expo-haptics'
import AsyncStorage from '@react-native-async-storage/async-storage'
import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio'

export type Feedback = 'paid' | 'blocked' | 'offline' | 'scan'

const SOUNDS = {
  paid: require('@/assets/sounds/paid.wav'),
  blocked: require('@/assets/sounds/blocked.wav'),
  offline: require('@/assets/sounds/offline.wav'),
} as const

const SOUND_KEY = 'dallopay.sound.v1'
let soundOn: boolean | null = null
const players: Partial<Record<keyof typeof SOUNDS, AudioPlayer>> = {}
let modeSet = false

export async function getSoundEnabled(): Promise<boolean> {
  if (soundOn === null) soundOn = (await AsyncStorage.getItem(SOUND_KEY).catch(() => null)) !== 'off'
  return soundOn
}

export async function setSoundEnabled(on: boolean) {
  soundOn = on
  await AsyncStorage.setItem(SOUND_KEY, on ? 'on' : 'off').catch(() => {})
}

async function play(kind: keyof typeof SOUNDS) {
  if (!(await getSoundEnabled())) return
  if (!modeSet) {
    modeSet = true
    await setAudioModeAsync({ playsInSilentMode: false, interruptionMode: 'mixWithOthers' }).catch(() => {})
  }
  const p = players[kind] ?? (players[kind] = createAudioPlayer(SOUNDS[kind]))
  p.seekTo(0).catch(() => {})
  p.play()
}

export function posFeedback(kind: Feedback) {
  try {
    if (kind === 'paid') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {})
    else if (kind === 'blocked') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {})
    else if (kind === 'offline') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {})
    else Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {})
    if (kind !== 'scan') play(kind).catch(() => {})
  } catch {
    // never let feedback break the flow
  }
}
