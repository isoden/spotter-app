// PC側: WebRTC answerer としてスマホからの映像を受け取り video 要素に接続

const logEl = document.getElementById('log')
const videoEl = document.getElementById('remote')
const panelEl = document.getElementById('connect-panel')
const rotateBtn = document.getElementById('rotate')
const flipBtn = document.getElementById('flip')
const rotLabelEl = document.getElementById('rot-label')
const stageEl = videoEl?.parentElement?.parentElement // .rotator → .stage

// 画面変換:
//   - 回転: 0 / 90 / 180 / 270 をサイクル。
//     90/270 の時は video の width/height を親の逆サイズに入れ替えて、
//     object-fit:contain と組み合わせて stage にピッタリ収まるようにする。
//   - 水平反転: scaleX(-1) を合成して鏡像に (筋トレのフォームチェック用途向け)。
let rotation = 0
let flipped = false

function applyTransform() {
  if (!videoEl || !stageEl) return
  const w = stageEl.clientWidth
  const h = stageEl.clientHeight
  // CSS transform は右から適用されるので、
  // 回転 → 反転 (scaleX) の順で効かせたいなら scaleX を先に書く。
  // これにより「画面上のX軸で左右反転」が rotation に関係なく成立する。
  const parts = []
  if (flipped) parts.push('scaleX(-1)')
  parts.push(`rotate(${rotation}deg)`)
  videoEl.style.transform = parts.join(' ')
  if (rotation % 180 === 0) {
    videoEl.style.width = w + 'px'
    videoEl.style.height = h + 'px'
  } else {
    videoEl.style.width = h + 'px'
    videoEl.style.height = w + 'px'
  }
  if (rotLabelEl) rotLabelEl.textContent = `${rotation}°`
  if (flipBtn) flipBtn.classList.toggle('active', flipped)
}

rotateBtn?.addEventListener('click', () => {
  rotation = (rotation + 90) % 360
  applyTransform()
})

flipBtn?.addEventListener('click', () => {
  flipped = !flipped
  applyTransform()
})

window.addEventListener('resize', applyTransform)
// 初回レイアウト反映
queueMicrotask(applyTransform)

const log = (m) => {
  console.log('[recv]', m)
  if (logEl) logEl.textContent = m
}

const ICE = { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] }

let pc = null
let ws = null

function makeWs() {
  const u = new URL('/ws', location.href)
  u.protocol = u.protocol === 'https:' ? 'wss:' : 'ws:'
  u.searchParams.set('role', 'receiver')
  const w = new WebSocket(u)
  w.addEventListener('open', () => log('シグナリング接続OK'))
  w.addEventListener('close', (e) => log(`シグナリング切断 (${e.code})`))
  w.addEventListener('error', () => log('シグナリングでエラー発生'))
  w.addEventListener('message', async (evt) => {
    let msg
    try { msg = JSON.parse(evt.data) } catch { return }
    await handleSignal(msg)
  })
  return w
}

function send(msg) {
  if (ws && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(msg))
  }
}

function ensurePc() {
  if (pc && pc.connectionState !== 'closed') return pc
  pc = new RTCPeerConnection(ICE)
  pc.addEventListener('track', (e) => {
    videoEl.srcObject = e.streams[0]
    panelEl?.classList.add('hidden')
    log('映像受信中')
  })
  pc.addEventListener('icecandidate', (e) => {
    if (e.candidate) send({ type: 'ice', candidate: e.candidate })
  })
  pc.addEventListener('connectionstatechange', () => {
    log(`接続状態: ${pc.connectionState}`)
    if (['failed', 'disconnected', 'closed'].includes(pc.connectionState)) {
      showPanel()
    }
  })
  return pc
}

function showPanel() {
  panelEl?.classList.remove('hidden')
  videoEl.srcObject = null
}

async function handleSignal(msg) {
  switch (msg.type) {
    case 'waiting':
      log('スマホの接続を待っています…')
      break
    case 'peer-joined':
      log('スマホが接続しました')
      break
    case 'peer-left':
      log('スマホが切断しました')
      try { pc?.close() } catch {}
      pc = null
      showPanel()
      break
    case 'offer': {
      const p = ensurePc()
      await p.setRemoteDescription(msg.sdp)
      const ans = await p.createAnswer()
      await p.setLocalDescription(ans)
      send({ type: 'answer', sdp: p.localDescription })
      break
    }
    case 'ice':
      if (msg.candidate) {
        const p = ensurePc()
        try { await p.addIceCandidate(msg.candidate) }
        catch (e) { console.error('addIceCandidate failed', e) }
      }
      break
  }
}

ws = makeWs()

window.addEventListener('pagehide', () => {
  try { pc?.close() } catch {}
  try { ws?.close() } catch {}
})
