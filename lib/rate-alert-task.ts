/**
 * Background rate check. Android runs it through WorkManager about every 15 minutes (the OS decides
 * the exact time and may delay it on a low battery), even when DalloPay is closed. It asks the proxy
 * for the price, never CoinGecko directly, and notifies once when the armed target is crossed.
 *
 * defineTask must run at module load, so app/_layout.tsx imports this file.
 */
import * as TaskManager from 'expo-task-manager'
import * as BackgroundTask from 'expo-background-task'
import { getSimplePrice } from '@/lib/coingecko'
import { checkRateAlert, getRateAlert } from '@/lib/notify'

export const RATE_ALERT_TASK = 'dallopay-rate-alert'

TaskManager.defineTask(RATE_ALERT_TASK, async () => {
  try {
    const alert = await getRateAlert()
    if (!alert) return BackgroundTask.BackgroundTaskResult.Success
    const prices = await getSimplePrice([alert.coin], [alert.fiat])
    await checkRateAlert(prices)
    return BackgroundTask.BackgroundTaskResult.Success
  } catch {
    return BackgroundTask.BackgroundTaskResult.Failed
  }
})

/** Registers the background check while an alert is armed, and removes it when none is. */
export async function syncRateAlertTask(): Promise<'registered' | 'stopped' | 'unavailable'> {
  const status = await BackgroundTask.getStatusAsync().catch(() => null)
  if (status !== BackgroundTask.BackgroundTaskStatus.Available) return 'unavailable'
  const armed = !!(await getRateAlert())
  const registered = await TaskManager.isTaskRegisteredAsync(RATE_ALERT_TASK).catch(() => false)
  if (armed && !registered) await BackgroundTask.registerTaskAsync(RATE_ALERT_TASK, { minimumInterval: 15 })
  if (!armed && registered) await BackgroundTask.unregisterTaskAsync(RATE_ALERT_TASK)
  return armed ? 'registered' : 'stopped'
}
