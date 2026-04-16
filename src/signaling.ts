import type { WSContext } from 'hono/ws'

export type Role = 'sender' | 'receiver'

type Peer = { ws: WSContext; role: Role }

/**
 * 送信者(スマホ) / 受信者(PC) を各1つずつ保持し、
 * 片方から来たシグナリングメッセージをもう片方にリレーするだけの単純ルーター。
 * 同じroleで新規接続が来たら、古い方を切断して新しい方を優先する（リロード時などのため）。
 */
class SignalingRouter {
  private peers = new Map<Role, Peer>()

  register(role: Role, ws: WSContext) {
    const existing = this.peers.get(role)
    if (existing && existing.ws !== ws) {
      try {
        existing.ws.close(4000, 'superseded')
      } catch {
        // ignore
      }
    }
    this.peers.set(role, { ws, role })

    const other = this.getOther(role)
    if (other) {
      // 両者揃ったので、お互いに "peer-joined" を通知
      this.send(ws, { type: 'peer-joined' })
      this.send(other.ws, { type: 'peer-joined' })
    } else {
      this.send(ws, { type: 'waiting' })
    }
    this.logStatus()
  }

  unregister(role: Role, ws: WSContext) {
    const current = this.peers.get(role)
    if (!current || current.ws !== ws) return
    this.peers.delete(role)
    const other = this.getOther(role)
    if (other) this.send(other.ws, { type: 'peer-left' })
    this.logStatus()
  }

  relay(from: Role, msg: unknown) {
    const other = this.getOther(from)
    if (!other) return
    this.send(other.ws, msg)
  }

  status() {
    return {
      sender: this.peers.has('sender'),
      receiver: this.peers.has('receiver'),
    }
  }

  private getOther(role: Role): Peer | undefined {
    const otherRole: Role = role === 'sender' ? 'receiver' : 'sender'
    return this.peers.get(otherRole)
  }

  private send(ws: WSContext, msg: unknown) {
    try {
      ws.send(JSON.stringify(msg))
    } catch {
      // ignore broken socket
    }
  }

  private logStatus() {
    const s = this.status()
    console.log(`[signaling] sender=${s.sender ? '●' : '○'} receiver=${s.receiver ? '●' : '○'}`)
  }
}

export const router = new SignalingRouter()
