import { useEffect } from 'react'
import { Text, View } from 'react-native'
import { Stack, router, type ErrorBoundaryProps } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import * as Notifications from 'expo-notifications'
import 'react-native-reanimated'
import { AppProviders } from '@/components/app-providers'
import { OfflineBanner } from '@/components/offline-banner'
import { RateAlertWatcher } from '@/components/rate-alert-watcher'
import { Button } from '@/components/ui'
import { C } from '@/constants/theme'
import type { Route } from '@/lib/notify'
// defines the background rate-alert task at start-up (TaskManager requires module scope)
import '@/lib/rate-alert-task'

/** A tapped notification opens the screen it names (rate alerts and the test alert: Pay-With-Anything). */
function useNotificationRouting() {
  useEffect(() => {
    let handled: string | null = null
    function open(response: Notifications.NotificationResponse | null) {
      if (!response) return
      const id = response.notification.request.identifier
      if (handled === id) return
      handled = id
      const route = response.notification.request.content.data?.route as Route | undefined
      if (!route?.pathname) return
      // let the navigator mount first on a cold start
      setTimeout(() => router.push({ pathname: route.pathname, params: route.params ?? {} }), 50)
    }
    open(Notifications.getLastNotificationResponse())
    const sub = Notifications.addNotificationResponseReceivedListener(open)
    return () => sub.remove()
  }, [])
}

export default function RootLayout() {
  useNotificationRouting()
  return (
    <AppProviders>
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: C.bg } }}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="pay" options={{ animation: 'slide_from_bottom' }} />
        <Stack.Screen name="send" options={{ animation: 'slide_from_bottom' }} />
        <Stack.Screen name="guard" options={{ animation: 'slide_from_bottom' }} />
        <Stack.Screen name="settings" />
      </Stack>
      <OfflineBanner />
      <RateAlertWatcher />
      <StatusBar style="light" />
    </AppProviders>
  )
}

/** Any render error lands here instead of closing the app. */
export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  return (
    <View style={{ flex: 1, backgroundColor: C.bg, padding: 24, justifyContent: 'center', gap: 14 }}>
      <Text style={{ color: C.text, fontSize: 22, fontWeight: '900' }}>Something went wrong</Text>
      <Text style={{ color: C.sub }}>Nothing was signed or sent. {error.message}</Text>
      <Button title="Try again" icon="refresh" onPress={retry} />
      <Button title="Go home" icon="home" variant="ghost" onPress={() => router.replace('/')} />
    </View>
  )
}
