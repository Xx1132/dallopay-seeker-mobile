import { PropsWithChildren, ReactNode } from 'react'
import {
  ActivityIndicator,
  Linking,
  Pressable,
  StyleProp,
  StyleSheet,
  Text,
  TextStyle,
  View,
  ViewStyle,
} from 'react-native'
import { LinearGradient } from 'expo-linear-gradient'
import { Ionicons } from '@expo/vector-icons'
import * as Haptics from 'expo-haptics'
import { C, R, levelColor } from '@/constants/theme'
import { AppConfig } from '@/constants/app-config'

export function Card({ children, style }: PropsWithChildren<{ style?: StyleProp<ViewStyle> }>) {
  return <View style={[s.card, style]}>{children}</View>
}

export function H1({ children, style }: PropsWithChildren<{ style?: StyleProp<TextStyle> }>) {
  return <Text style={[s.h1, style]}>{children}</Text>
}
export function H2({ children, style }: PropsWithChildren<{ style?: StyleProp<TextStyle> }>) {
  return <Text style={[s.h2, style]}>{children}</Text>
}
export function Sub({ children, style }: PropsWithChildren<{ style?: StyleProp<TextStyle> }>) {
  return <Text style={[s.sub, style]}>{children}</Text>
}
export function Label({ children, style }: PropsWithChildren<{ style?: StyleProp<TextStyle> }>) {
  return <Text style={[s.label, style]}>{children}</Text>
}

export function Row({ children, style }: PropsWithChildren<{ style?: StyleProp<ViewStyle> }>) {
  return <View style={[{ flexDirection: 'row', alignItems: 'center' }, style]}>{children}</View>
}

type BtnProps = {
  title: string
  onPress: () => void
  icon?: keyof typeof Ionicons.glyphMap
  variant?: 'primary' | 'ghost' | 'danger' | 'dark'
  loading?: boolean
  disabled?: boolean
  style?: StyleProp<ViewStyle>
  testID?: string
}

export function Button({ title, onPress, icon, variant = 'primary', loading, disabled, style, testID }: BtnProps) {
  const off = disabled || loading
  const content = (
    <Row style={{ justifyContent: 'center', gap: 8 }}>
      {loading ? (
        <ActivityIndicator color={variant === 'primary' ? '#061018' : C.text} />
      ) : icon ? (
        <Ionicons name={icon} size={18} color={variant === 'primary' ? '#061018' : C.text} />
      ) : null}
      <Text style={[s.btnText, variant === 'primary' ? { color: '#061018' } : null]}>{title}</Text>
    </Row>
  )
  const press = () => {
    if (off) return
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {})
    onPress()
  }
  if (variant === 'primary') {
    return (
      <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={title} onPress={press} style={({ pressed }) => [{ opacity: off ? 0.5 : pressed ? 0.85 : 1 }, style]}>
        <LinearGradient colors={[C.green, C.teal]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={s.btn}>
          {content}
        </LinearGradient>
      </Pressable>
    )
  }
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={title}
      onPress={press}
      style={({ pressed }) => [
        s.btn,
        variant === 'ghost' && { backgroundColor: 'transparent', borderWidth: 1, borderColor: C.border },
        variant === 'danger' && { backgroundColor: '#3A1424', borderWidth: 1, borderColor: C.red },
        variant === 'dark' && { backgroundColor: C.cardHi, borderWidth: 1, borderColor: C.border },
        { opacity: off ? 0.5 : pressed ? 0.8 : 1 },
        style,
      ]}
    >
      {content}
    </Pressable>
  )
}

export function Chip({ text, color = C.sub, icon }: { text: string; color?: string; icon?: keyof typeof Ionicons.glyphMap }) {
  return (
    <Row style={[s.chip, { borderColor: color + '66', backgroundColor: color + '1A' }]}>
      {icon ? <Ionicons name={icon} size={12} color={color} style={{ marginRight: 4 }} /> : null}
      <Text style={{ color, fontSize: 12, fontWeight: '700' }}>{text}</Text>
    </Row>
  )
}

export function SafetyBadge({ level, title, detail }: { level: keyof typeof levelColor; title: string; detail: string }) {
  const color = levelColor[level]
  const icon = level === 'good' ? 'shield-checkmark' : level === 'bad' ? 'warning' : level === 'warn' ? 'alert-circle' : 'information-circle'
  return (
    <Row style={[s.badge, { borderColor: color + '55' }]}>
      <View style={[s.badgeIcon, { backgroundColor: color + '22' }]}>
        <Ionicons name={icon} size={18} color={color} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={{ color: C.text, fontWeight: '700', fontSize: 14 }}>{title}</Text>
        <Text style={{ color: C.sub, fontSize: 12, marginTop: 2 }}>{detail}</Text>
      </View>
    </Row>
  )
}

/**
 * Required attribution, placed right above or below every block of CoinGecko data (the attribution guide:
 * "close to where the data is displayed"). Exact guide wording, linked to coingecko.com/en/api/.
 */
export function PoweredByCoinGecko({ compact }: { compact?: boolean }) {
  return (
    <Pressable
      testID="powered-by-coingecko"
      accessibilityRole="link"
      accessibilityLabel={`${AppConfig.coingeckoLabel}, opens coingecko.com`}
      onPress={() => Linking.openURL(AppConfig.coingeckoUrl)}
      style={[s.cg, compact && { paddingVertical: 6 }]}
    >
      <View style={s.cgDot} />
      <Text style={{ color: C.cg, fontSize: 12, fontWeight: '800' }}>{AppConfig.coingeckoLabel}</Text>
      <Ionicons name="open-outline" size={12} color={C.sub} />
    </Pressable>
  )
}

export function Stat({ label, value, color, sub }: { label: string; value: ReactNode; color?: string; sub?: ReactNode }) {
  return (
    <View style={{ flex: 1 }}>
      <Label>{label}</Label>
      <Text style={{ color: color ?? C.text, fontSize: 17, fontWeight: '800', marginTop: 2 }}>{value}</Text>
      {sub ? <Text style={{ color: C.dim, fontSize: 11, marginTop: 1 }}>{sub}</Text> : null}
    </View>
  )
}

export function ErrorNote({ error }: { error: unknown }) {
  if (!error) return null
  const msg = error instanceof Error ? error.message : String(error)
  return (
    <Row style={[s.badge, { borderColor: C.red + '66', backgroundColor: '#2A1020' }]}>
      <Ionicons name="cloud-offline" size={16} color={C.red} />
      <Text style={{ color: C.red, marginLeft: 8, flex: 1, fontSize: 12 }}>{msg}</Text>
    </Row>
  )
}

export const s = StyleSheet.create({
  card: {
    backgroundColor: C.card,
    borderRadius: R.lg,
    borderWidth: 1,
    borderColor: C.border,
    padding: 16,
    gap: 10,
  },
  h1: { color: C.text, fontSize: 26, fontWeight: '900', letterSpacing: -0.5 },
  h2: { color: C.text, fontSize: 17, fontWeight: '800' },
  sub: { color: C.sub, fontSize: 13, lineHeight: 18 },
  label: { color: C.dim, fontSize: 11, fontWeight: '700', letterSpacing: 0.8, textTransform: 'uppercase' },
  btn: {
    height: 52,
    borderRadius: R.md,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 18,
    backgroundColor: C.cardHi,
  },
  btnText: { color: C.text, fontWeight: '800', fontSize: 15 },
  chip: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, borderWidth: 1, alignSelf: 'flex-start' },
  badge: {
    gap: 10,
    padding: 12,
    borderRadius: R.md,
    borderWidth: 1,
    backgroundColor: C.bg2,
  },
  badgeIcon: { width: 34, height: 34, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  cg: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
  },
  cgDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: C.cg },
})
