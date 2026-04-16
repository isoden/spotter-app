/* eslint-disable @typescript-eslint/no-var-requires */
const { app, BrowserWindow, dialog, shell, Menu } = require('electron')
const { networkInterfaces } = require('node:os')
const net = require('node:net')
const path = require('node:path')

const PORT = Number(process.env.PORT ?? 3000)

// 二重起動防止: 2つ目の起動が来たら自分は終了 (既存ウィンドウをフォーカス)
const gotLock = app.requestSingleInstanceLock()
if (!gotLock) {
  app.quit()
  // app.quit() は非同期なのでここで明示終了
  process.exit(0)
}
app.on('second-instance', () => {
  const wins = BrowserWindow.getAllWindows()
  if (wins[0]) {
    if (wins[0].isMinimized()) wins[0].restore()
    wins[0].show()
    wins[0].focus()
  }
})

// Hono サーバーは Electron の main プロセス内で一緒に起動する。
//   APP_ROOT: asar 内の静的アセットを読む基点 (read only)
//   CERT_DIR: 自己署名証明書を保存する書き込み可能なディレクトリ
// (chdir は asar がファイルなので使えない)
process.env.APP_ROOT = app.getAppPath()
process.env.CERT_DIR = path.join(app.getPath('userData'), 'certs')

// 自己署名HTTPS を信頼扱いにする (BrowserWindow でも警告が出ないようにするため)
app.on('certificate-error', (event, _wc, _url, _err, _cert, callback) => {
  event.preventDefault()
  callback(true)
})

// Electron が PEM を自己検証する際の件
app.commandLine.appendSwitch('ignore-certificate-errors')

function getLocalIPv4() {
  const ifs = networkInterfaces()
  const preferred = ['en0', 'en1', 'wlan0', 'wlan1', 'eth0']
  for (const name of preferred) {
    const addrs = ifs[name]
    if (!addrs) continue
    for (const a of addrs) {
      if (a.family === 'IPv4' && !a.internal) return a.address
    }
  }
  for (const [name, addrs] of Object.entries(ifs)) {
    if (name.startsWith('utun') || name.startsWith('tun') || name.startsWith('bridge')) continue
    for (const a of addrs || []) {
      if (a.family === 'IPv4' && !a.internal) return a.address
    }
  }
  return '127.0.0.1'
}

function startServer() {
  // dist/server.cjs は esbuild 済みの Hono サーバー本体 (listen するサイドエフェクト付き)
  require(path.join(app.getAppPath(), 'dist', 'server.cjs'))
}

// ポートが空いているか短時間で判定 (既に他プロセスが使っていれば false)
function isPortFree(port) {
  return new Promise((resolve) => {
    const tester = net.createServer()
    tester.once('error', () => resolve(false))
    tester.once('listening', () => {
      tester.close(() => resolve(true))
    })
    tester.listen(port, '0.0.0.0')
  })
}

// TLS検証を挟まないように、ポートに TCP 接続できるかだけで判定する
function waitForServer(port, host, timeoutMs = 15_000) {
  const deadline = Date.now() + timeoutMs
  return new Promise((resolve) => {
    const attempt = () => {
      const sock = net.connect({ port, host })
      const done = (ok) => {
        sock.removeAllListeners()
        sock.destroy()
        if (ok) return resolve(true)
        if (Date.now() >= deadline) return resolve(false)
        setTimeout(attempt, 150)
      }
      sock.once('connect', () => done(true))
      sock.once('error', () => done(false))
    }
    attempt()
  })
}

async function createMainWindow() {
  const ip = getLocalIPv4()
  const url = `https://${ip}:${PORT}/receive`

  const win = new BrowserWindow({
    width: 1280,
    height: 800,
    backgroundColor: '#0d1117',
    title: 'Spotter',
    autoHideMenuBar: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
    },
  })

  // 外部リンクはOS既定ブラウザで開く
  win.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url)
    return { action: 'deny' }
  })

  // 読み込み失敗をログに出す (真っ黒画面のデバッグ用)
  win.webContents.on('did-fail-load', (_e, code, desc, validatedURL) => {
    console.error(`[loadURL] failed code=${code} desc=${desc} url=${validatedURL}`)
  })
  win.webContents.on('render-process-gone', (_e, details) => {
    console.error(`[renderer] gone reason=${details.reason} exitCode=${details.exitCode}`)
  })

  const ready = await waitForServer(PORT, '127.0.0.1')
  console.log(`[startup] server ready=${ready}, loading ${url}`)
  try {
    await win.loadURL(url)
  } catch (e) {
    console.error(`[loadURL] threw:`, e)
  }

  // デバッグ: dev 起動時 (app.isPackaged === false) のみ DevTools を開く
  if (!app.isPackaged) {
    win.webContents.openDevTools({ mode: 'detach' })
  }
}

app.whenReady().then(async () => {
  // ポート競合チェック (npm start や別プロセスが3000を掴んでいる場合は親切に通知)
  if (!(await isPortFree(PORT))) {
    dialog.showErrorBox(
      'Spotter を起動できません',
      `ポート ${PORT} は他のプロセスが使用中です。\n\n` +
        `別の Spotter プロセスや、開発用サーバー (npm start) が起動していないか確認してから、もう一度起動してください。`
    )
    app.quit()
    return
  }

  startServer()
  await createMainWindow()

  app.on('activate', async () => {
    if (BrowserWindow.getAllWindows().length === 0) await createMainWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})

// macOS では空ウィンドウのメニューを最小化
if (process.platform === 'darwin') {
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      { role: 'appMenu' },
      { role: 'editMenu' },
      { role: 'viewMenu' },
      { role: 'windowMenu' },
    ])
  )
}
