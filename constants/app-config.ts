import { clusterApiUrl } from '@solana/web3.js'
import { SolanaCluster } from '@wallet-ui/react-native-web3js'

/**
 * The proxy URL is public on purpose — it is NOT a secret. The CoinGecko API key lives only
 * inside the Cloudflare Worker (see /proxy). Nothing secret is bundled into the APK.
 */
const DEFAULT_PROXY = 'https://dallopay-seeker-proxy.nanna5934.workers.dev'

export class AppConfig {
  static name = 'DalloPay Seeker'
  // MWA requires an absolute https identity URI (custom schemes end Seeker wallet sessions).
  static uri = 'https://dallopay.app'
  static icon = 'favicon.ico'
  static proxyUrl = (process.env.EXPO_PUBLIC_PROXY_URL || DEFAULT_PROXY).replace(/\/$/, '')
  /**
   * CoinGecko attribution (brand.coingecko.com/resources/attribution-guide, read 2026-12-12): the text
   * "Powered by CoinGecko API" links to coingecko.com/en/api/; the guide allows a referral UTM on the link.
   */
  static coingeckoUrl = 'https://www.coingecko.com/en/api/?utm_source=dallopay-seeker&utm_medium=referral'
  static coingeckoLabel = 'Powered by CoinGecko API'
  static networks: SolanaCluster[] = [
    { id: 'solana:devnet', label: 'Devnet', url: clusterApiUrl('devnet') },
    { id: 'solana:testnet', label: 'Testnet', url: clusterApiUrl('testnet') },
  ]
}

/** Devnet USDC (Circle faucet: https://faucet.circle.com) */
export const DEVNET_USDC_MINT = '4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU'
/** Mainnet mints used for live CoinGecko onchain data */
export const MAINNET_USDC_MINT = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'
export const WSOL_MINT = 'So11111111111111111111111111111111111111112'
/** SKR — Seeker ecosystem token (mainnet) */
export const SKR_MINT = 'SKRbvo6Gf7GondiT3BbTfuRDPqLWei4j2Qy2NPGZhW3'

/** A devnet demo merchant so a single phone / emulator can run the full flow. */
export const DEMO_MERCHANT = '7xWpyaeUtWPA3SddcUeqkNZnRsSsfYQAuQDPCWidoPhb'

export const SAMPLE_TOKENS = [
  { label: 'BONK', mint: 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263' },
  { label: 'JUP', mint: 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN' },
  { label: 'WIF', mint: 'EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm' },
  { label: 'USDC', mint: MAINNET_USDC_MINT },
]

/** Pay-With-Anything quick picks (mainnet mints; each is checked by the Rug-Pull Circuit Breaker). */
export const PAY_WITH_TOKENS = [
  { label: 'BONK', mint: 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263' },
  { label: 'WIF', mint: 'EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm' },
  { label: 'SKR', mint: SKR_MINT },
  { label: 'JUP', mint: 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN' },
]
