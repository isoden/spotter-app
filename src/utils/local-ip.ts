import { networkInterfaces } from 'node:os'

/**
 * 同一Wi-Fi内から到達できるIPv4アドレスを探す。
 * 見つからない場合は 127.0.0.1 を返す（スマホからは届かないので警告はサーバー側で出す）。
 */
export function getLocalIPv4(): string {
  const ifaces = networkInterfaces()
  // en0/wlan0 など物理インターフェース優先
  const preferredOrder = ['en0', 'en1', 'wlan0', 'wlan1', 'eth0']

  for (const name of preferredOrder) {
    const addr = pickIPv4(ifaces[name])
    if (addr) return addr
  }

  // それ以外のインターフェースを順に見る
  for (const [name, addrs] of Object.entries(ifaces)) {
    if (name.startsWith('utun') || name.startsWith('tun') || name.startsWith('bridge')) continue
    const addr = pickIPv4(addrs)
    if (addr) return addr
  }

  return '127.0.0.1'
}

function pickIPv4(addrs: ReturnType<typeof networkInterfaces>[string]): string | null {
  if (!addrs) return null
  for (const net of addrs) {
    // Node 18以降は family が 'IPv4' | 'IPv6'（文字列）
    if (net.family === 'IPv4' && !net.internal) {
      return net.address
    }
  }
  return null
}
