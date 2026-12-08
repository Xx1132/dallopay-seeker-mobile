import { ActivityIndicator, Text, View } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { Row } from '@/components/ui'
import { C } from '@/constants/theme'
import { short } from '@/lib/format'
import type { Recipient } from '@/hooks/use-recipient'

/** The recipient as the payer sees it: `seoulcoffee.skr` with the mainnet address it resolved to. */
export function RecipientLine({ recipient, long }: { recipient: Recipient; long?: boolean }) {
  if (recipient.state === 'address') {
    return (
      <Text style={{ color: C.sub, fontFamily: 'monospace', fontSize: 12 }}>
        {long ? recipient.address : short(recipient.address, 6)}
      </Text>
    )
  }
  if (recipient.state === 'resolving') {
    return (
      <Row style={{ gap: 6 }}>
        <ActivityIndicator size="small" color={C.sub} />
        <Text style={{ color: C.sub, fontSize: 12 }}>Resolving {recipient.name} on Solana mainnet…</Text>
      </Row>
    )
  }
  if (recipient.state === 'resolved') {
    return (
      <View testID="recipient-resolved" style={{ gap: 2 }}>
        <Row style={{ gap: 6 }}>
          <Ionicons name="at-circle" size={14} color={C.green} />
          <Text style={{ color: C.green, fontWeight: '800', fontSize: 13 }}>{recipient.name}</Text>
          <Text style={{ color: C.dim, fontSize: 11 }}>
            {recipient.resolved.service}
            {recipient.resolved.viaNft ? ' · NFT holder' : ''} · mainnet
          </Text>
        </Row>
        <Text style={{ color: C.sub, fontFamily: 'monospace', fontSize: 12 }}>
          → {long ? recipient.address : short(recipient.address, 6)}
        </Text>
      </View>
    )
  }
  if (recipient.state === 'failed') {
    return (
      <Row style={{ gap: 6 }}>
        <Ionicons name="alert-circle" size={14} color={C.red} />
        <Text style={{ color: C.red, fontSize: 12, flex: 1 }}>
          {recipient.name}: {recipient.error.message}
        </Text>
      </Row>
    )
  }
  return <Text style={{ color: C.red, fontSize: 12 }}>Not a Solana address or .skr / .sol name</Text>
}
