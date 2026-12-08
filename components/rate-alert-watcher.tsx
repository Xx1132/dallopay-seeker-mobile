import { useEffect } from 'react'
import { usePrices } from '@/hooks/use-prices'
import { checkRateAlert } from '@/lib/notify'

/** Foreground half of the rate alert: every 30 s price refresh is checked against the armed target. */
export function RateAlertWatcher() {
  const prices = usePrices()
  useEffect(() => {
    if (prices.data) checkRateAlert(prices.data).catch(() => {})
  }, [prices.data])
  return null
}
