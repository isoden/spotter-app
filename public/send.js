// スマホ側: カメラ取得 → WebRTC offerer としてPCに映像を送る

const logEl = document.getElementById('log')
const videoEl = document.getElementById('local')
const startBtn = document.getElementById('start')
const overlayEl = document.getElementById('overlay')

const log = (m) => {
  console.log('[send]', m)
  if (logEl) logEl.textContent = m
}

const ICE = { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] }

// 画質設定 (ローカルLAN前提で高めに)
const VIDEO_CONSTRAINTS = {
  facingMode: { ideal: 'environment' },
  width:     { ideal: 1920 },
  height:    { ideal: 1080 },
  frameRate: { ideal: 30, max: 60 },
}
const MAX_BITRATE = 10_000_000 // 10 Mbps

let pc = null
let ws = null
let stream = null
let peerReady = false

function makeWs() {
  const u = new URL('/ws', location.href)
  u.protocol = u.protocol === 'https:' ? 'wss:' : 'ws:'
  u.searchParams.set('role', 'sender')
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

function closePeer() {
  if (pc) {
    try { pc.close() } catch {}
    pc = null
  }
}

async function startOffer() {
  closePeer()
  pc = new RTCPeerConnection(ICE)
  stream.getVideoTracks().forEach((t) => pc.addTrack(t, stream))
  pc.addEventListener('icecandidate', (e) => {
    if (e.candidate) send({ type: 'ice', candidate: e.candidate })
  })
  pc.addEventListener('connectionstatechange', () => {
    log(`接続状態: ${pc.connectionState}`)
  })

  // 送信側エンコーダのビットレート・劣化方針を設定
  for (const sender of pc.getSenders()) {
    if (sender.track?.kind !== 'video') continue
    const params = sender.getParameters()
    if (!params.encodings || params.encodings.length === 0) {
      params.encodings = [{}]
    }
    params.encodings[0].maxBitrate = MAX_BITRATE
    params.degradationPreference = 'maintain-resolution'
    try {
      await sender.setParameters(params)
    } catch (e) {
      console.warn('setParameters failed', e)
    }
  }

  const offer = await pc.createOffer()
  await pc.setLocalDescription(offer)
  send({ type: 'offer', sdp: pc.localDescription })
}

async function handleSignal(msg) {
  switch (msg.type) {
    case 'waiting':
      peerReady = false
      log('PCの接続を待っています…')
      break
    case 'peer-joined':
      peerReady = true
      log('PCと繋がりました')
      if (stream) await startOffer()
      break
    case 'peer-left':
      peerReady = false
      log('PCが切断しました')
      closePeer()
      break
    case 'answer':
      if (pc && msg.sdp) await pc.setRemoteDescription(msg.sdp)
      break
    case 'ice':
      if (pc && msg.candidate) {
        try { await pc.addIceCandidate(msg.candidate) }
        catch (e) { console.error('addIceCandidate failed', e) }
      }
      break
  }
}

startBtn?.addEventListener('click', async () => {
  startBtn.disabled = true
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      video: VIDEO_CONSTRAINTS,
      audio: false,
    })
    videoEl.srcObject = stream
    overlayEl?.classList.add('hidden')
    const t = stream.getVideoTracks()[0]
    const s = t?.getSettings?.() ?? {}
    log(`カメラ起動OK ${s.width ?? '?'}×${s.height ?? '?'} @${s.frameRate ?? '?'}fps`)
    if (peerReady) await startOffer()
  } catch (e) {
    startBtn.disabled = false
    log(`カメラ起動失敗: ${e?.message ?? e}`)
    console.error(e)
  }
})

ws = makeWs()

window.addEventListener('pagehide', () => {
  try { stream?.getTracks().forEach((t) => t.stop()) } catch {}
  try { pc?.close() } catch {}
  try { ws?.close() } catch {}
})
