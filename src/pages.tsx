import QRCode from 'qrcode'
import { raw } from 'hono/html'
import type { FC } from 'hono/jsx'
import { Icon } from './icons.js'

type LayoutProps = {
  title: string
  bodyClass: string
  children?: any
}

const Layout: FC<LayoutProps> = ({ title, bodyClass, children }) => (
  <>
    {raw('<!doctype html>')}
    <html lang="ja" class="h-full">
      <head>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
        <title>{title}</title>
        <link rel="stylesheet" href="/public/style.css" />
        <script src="/vendor/htmx.min.js" defer></script>
      </head>
      <body class={`${bodyClass} h-full`}>{children}</body>
    </html>
  </>
)

// htmx 属性は hono/jsx の型に無いので spread で渡す
const htmxStatus = {
  'hx-get': '/status',
  'hx-trigger': 'load, every 2s',
  'hx-swap': 'innerHTML',
}

const topbarCls =
  'flex items-center justify-between px-5 py-3 border-b border-bd bg-panel'
const logCls =
  'px-5 py-2.5 text-xs text-muted min-h-[1.4em] border-t border-bd bg-panel font-mono'

export async function ReceivePage({ sendUrl }: { sendUrl: string }) {
  const qrDataUrl = await QRCode.toDataURL(sendUrl, {
    margin: 1,
    width: 320,
    errorCorrectionLevel: 'M',
  })

  return (
    <Layout title="Spotter – 受信 (PC)" bodyClass="overflow-hidden flex flex-col">
      <main class="flex-1 flex flex-col min-h-0">
        <header class={topbarCls}>
          <h1 class="m-0 text-base font-semibold flex items-center gap-2">
            <Icon name="dumbbell" size={18} />
            Spotter
          </h1>
          <div class="flex items-center gap-2.5">
            <button id="flip" class="icon-btn" title="左右反転" aria-label="左右反転">
              <Icon name="flip-horizontal" size={16} />
            </button>
            <button id="rotate" class="icon-btn" title="90° 回転" aria-label="90度回転">
              <Icon name="rotate-cw" size={16} />
              <span id="rot-label" class="tabular-nums text-muted min-w-[2.5em] text-right">
                0°
              </span>
            </button>
            <span class="flex items-center" {...htmxStatus}>
              <span class="badge">起動中…</span>
            </span>
          </div>
        </header>

        <section class="flex-1 relative flex items-center justify-center bg-black overflow-hidden min-h-0">
          <div
            id="rotator"
            class="w-full h-full flex items-center justify-center"
          >
            <video
              id="remote"
              autoplay
              playsinline
              muted
              class="w-full h-full object-contain bg-black transition-[transform,width,height] duration-200 ease-out origin-center"
            ></video>
          </div>

          <aside
            id="connect-panel"
            class="absolute inset-0 flex flex-col items-center justify-center gap-3 p-5 bg-bg/90 backdrop-blur-md overflow-hidden"
          >
            <h2 class="m-0 text-xl font-semibold flex items-center gap-2">
              <Icon name="qr-code" size={20} />
              スマホから接続
            </h2>
            <img
              class="bg-white p-2.5 rounded-xl shrink-0"
              style={`width: min(280px, 70vmin); height: min(280px, 70vmin);`}
              src={qrDataUrl}
              alt="接続用QRコード"
            />
            <p class="m-0">
              <a href={sendUrl} class="text-accent no-underline hover:underline font-mono text-sm">
                {sendUrl}
              </a>
            </p>
            <ol class="text-muted text-[13px] leading-7 max-w-sm m-0 pl-5 list-decimal">
              <li>スマホのカメラでQRをスキャン</li>
              <li>
                「保護されていない通信」警告 →{' '}
                <b class="text-white">詳細設定</b> →{' '}
                <b class="text-white">アクセスする</b>
              </li>
              <li>カメラの使用を許可</li>
            </ol>
          </aside>
        </section>

        <footer id="log" class={logCls}></footer>
      </main>
      <script type="module" src="/public/receive.js"></script>
    </Layout>
  )
}

export function SendPage() {
  return (
    <Layout title="Spotter – 送信 (Phone)" bodyClass="overflow-hidden flex flex-col">
      <main class="flex-1 flex flex-col min-h-0">
        <header class={topbarCls}>
          <h1 class="m-0 text-base font-semibold flex items-center gap-2">
            <Icon name="smartphone" size={18} />
            Spotter
          </h1>
          <span class="flex items-center" {...htmxStatus}>
            <span class="badge">接続中…</span>
          </span>
        </header>

        <div class="flex-1 relative flex items-center justify-center bg-black overflow-hidden min-h-0">
          <video
            id="local"
            autoplay
            playsinline
            muted
            class="w-full h-full object-cover bg-black"
          ></video>
          <div
            id="overlay"
            class="absolute inset-0 flex items-center justify-center bg-bg/85"
          >
            <button
              id="start"
              class="inline-flex items-center gap-2 px-7 py-4 rounded-full bg-accent text-white text-lg font-semibold shadow-[0_4px_16px_rgba(47,129,247,0.4)] active:translate-y-px disabled:opacity-60"
            >
              <Icon name="camera" size={22} />
              カメラを開始
            </button>
          </div>
        </div>

        <div class="flex items-center justify-end gap-3 px-5 py-2.5 border-t border-bd bg-panel">
          <span class="text-muted text-xs">画面を閉じると送信が止まります</span>
        </div>

        <footer id="log" class={logCls}></footer>
      </main>
      <script type="module" src="/public/send.js"></script>
    </Layout>
  )
}

export function StatusFragment({
  status,
}: {
  status: { sender: boolean; receiver: boolean }
}) {
  if (status.sender && status.receiver) {
    return (
      <span class="badge badge-ok">
        <span class="dot bg-ok"></span>
        接続済み
      </span>
    )
  }
  if (status.receiver && !status.sender) {
    return (
      <span class="badge badge-wait">
        <span class="dot bg-warn"></span>
        スマホ待ち
      </span>
    )
  }
  if (!status.receiver && status.sender) {
    return (
      <span class="badge badge-wait">
        <span class="dot bg-warn"></span>
        PC待ち
      </span>
    )
  }
  return (
    <span class="badge">
      <span class="dot bg-muted"></span>
      待機
    </span>
  )
}
