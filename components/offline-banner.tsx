import { useEffect, useRef } from 'react'
import { Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Ionicons } from '@expo/vector-icons'
import { C } from '@/constants/theme'
import { useOnline } from '@/hooks/use-online'
import { posFeedback } from '@/lib/feedback'

/** One place for "you went offline": a banner on every screen, and one warning haptic + tone per drop. */
export function OfflineBanner() {
  const online = useOnline()
  const insets = useSafeAreaInsets()
  const was = useRef<boolean | null>(null)
  useEffect(() => {
    if (was.current === true && online === false) posFeedback('offline')
    if (online !== null) was.current = online
  }, [online])
  if (online !== false) return null
  return (
    <View
      testID="offline-banner"
      pointerEvents="none"
      style={{
        position: 'absolute',
        top: insets.top + 4,
        left: 12,
        right: 12,
        backgroundColor: '#3A2A08',
        borderColor: C.amber,
        borderWidth: 1,
        borderRadius: 12,
        padding: 10,
        flexDirection: 'row',
        gap: 8,
        alignItems: 'center',
      }}
    >
      <Ionicons name="cloud-offline" size={18} color={C.amber} />
      <Text style={{ color: C.amber, fontWeight: '800', flex: 1, fontSize: 12 }}>
        Offline · quotes paused, nothing can be signed. Saved QR and history still work.
      </Text>
    </View>
  )
}
