import { serve } from '@hono/node-server'
import { createNodeWebSocket } from '@hono/node-ws'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createServer as createHttpsServer } from 'node:https'
import { Hono } from 'hono'
import { ensureSelfSignedCert } from './utils/cert.js'
import { getLocalIPv4 } from './utils/local-ip.js'
import { ReceivePage, SendPage, StatusFragment } from './pages.js'
import { router, type Role } from './signaling.js'

// プロジェクトルートは APP_ROOT 環境変数 (Electron から渡される) か cwd を使う
const projectRoot = process.env.APP_ROOT ?? process.cwd()

const PORT = Number(process.env.PORT ?? 3000)
const ip = getLocalIPv4()
const { key, cert } = ensureSelfSignedCert(ip)
const baseUrl = `https://${ip}:${PORT}`

// 静的アセットは起動時にメモリに読み込む (Electron asar内でも問題なく動くようにするため)
const htmxJs = readFileSync(join(projectRoot, 'node_modules', 'htmx.org', 'dist', 'htmx.min.js'), 'utf8')

const publicDir = join(projectRoot, 'public')
const publicAssets: Record<string, { mime: string; data: string }> = {
  'send.js':    { mime: 'application/javascript; charset=utf-8', data: readFileSync(join(publicDir, 'send.js'), 'utf8') },
  'receive.js': { mime: 'application/javascript; charset=utf-8', data: readFileSync(join(publicDir, 'receive.js'), 'utf8') },
  'style.css':  { mime: 'text/css; charset=utf-8',               data: readFileSync(join(publicDir, 'style.css'), 'utf8') },
}

const app = new Hono()
const { injectWebSocket, upgradeWebSocket } = createNodeWebSocket({ app })

app.get('/', (c) => c.redirect('/receive'))

app.get('/receive', (c) => c.html(<ReceivePage sendUrl={`${baseUrl}/send`} />))

app.get('/send', (c) => c.html(<SendPage />))

app.get('/status', (c) => c.html(<StatusFragment status={router.status()} />))

app.get(
  '/ws',
  upgradeWebSocket((c) => {
    const q = c.req.query('role')
    const role: Role = q === 'sender' ? 'sender' : 'receiver'
    return {
      onOpen: (_evt, ws) => {
        router.register(role, ws)
      },
      onMessage: (evt, ws) => {
        let msg: unknown
        try {
          msg = JSON.parse(typeof evt.data === 'string' ? evt.data : evt.data.toString())
        } catch {
          return
        }
        router.relay(role, msg)
        void ws
      },
      onClose: (_evt, ws) => {
        router.unregister(role, ws)
      },
      onError: (_evt, ws) => {
        router.unregister(role, ws)
      },
    }
  })
)

app.get('/vendor/htmx.min.js', (c) => {
  return c.body(htmxJs, 200, {
    'Content-Type': 'application/javascript; charset=utf-8',
    'Cache-Control': 'public, max-age=86400',
  })
})

app.get('/public/:file', (c) => {
  const asset = publicAssets[c.req.param('file')]
  if (!asset) return c.notFound()
  return c.body(asset.data, 200, {
    'Content-Type': asset.mime,
    'Cache-Control': 'public, max-age=86400',
  })
})

const server = serve(
  {
    fetch: app.fetch,
    port: PORT,
    hostname: '0.0.0.0',
    createServer: createHttpsServer,
    serverOptions: { key, cert },
  },
  () => {
    const bar = '━'.repeat(60)
    console.log(`\n${bar}`)
    console.log(`  📹  mirroring-app is running on HTTPS`)
    console.log(bar)
    console.log(`  PC側 (受信):   ${baseUrl}/receive`)
    console.log(`  スマホ側 (送信): ${baseUrl}/send`)
    console.log(`  → PC画面に表示されるQRをスマホでスキャンしてください`)
    console.log(`${bar}\n`)
    if (ip === '127.0.0.1') {
      console.warn('⚠  ローカルIPを検出できませんでした。Wi-Fi接続を確認してください。')
    }
  }
)

injectWebSocket(server)
