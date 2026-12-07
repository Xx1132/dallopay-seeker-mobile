import { Tabs } from 'expo-router'
import { Ionicons } from '@expo/vector-icons'
import { View } from 'react-native'
import { LinearGradient } from 'expo-linear-gradient'
import { C } from '@/constants/theme'

export default function TabsLayout() {
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarStyle: { backgroundColor: C.bg2, borderTopColor: C.border, height: 68, paddingTop: 6, paddingBottom: 10 },
        tabBarActiveTintColor: C.green,
        tabBarInactiveTintColor: C.dim,
        tabBarLabelStyle: { fontWeight: '700', fontSize: 11 },
        sceneStyle: { backgroundColor: C.bg },
      }}
    >
      <Tabs.Screen name="index" options={{ title: 'Home', tabBarIcon: ({ color }) => <Ionicons name="wallet" size={22} color={color as string} /> }} />
      <Tabs.Screen
        name="scan"
        options={{
          title: 'Scan & Pay',
          tabBarIcon: () => (
            <View style={{ marginTop: -18 }}>
              <LinearGradient colors={[C.green, C.purple]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ width: 52, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center', borderWidth: 3, borderColor: C.bg2 }}>
                <Ionicons name="scan" size={24} color="#061018" />
              </LinearGradient>
            </View>
          ),
        }}
      />
      <Tabs.Screen name="check" options={{ title: 'Token Check', tabBarIcon: ({ color }) => <Ionicons name="shield-checkmark" size={22} color={color as string} /> }} />
      <Tabs.Screen name="merchant" options={{ title: 'Merchant', tabBarIcon: ({ color }) => <Ionicons name="storefront" size={22} color={color as string} /> }} />
    </Tabs>
  )
}
