# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## プロジェクト概要

Spotter — スマホのカメラ映像を同一 Wi-Fi 内の PC に WebRTC で転送し、ジムの鏡の代わりに使う個人用 Electron アプリ。映像のみ・音声なし・外部公開なし。

## よく使うコマンド

```bash
npm run dev          # tsx watch で src/server.tsx を起動 (サーバー単体、開発用)
npm start            # ワンショットでサーバー起動 (本番相当の CLI 実行)
npm run electron     # CSS/サーバーをビルドして Electron を dev 起動
npm run pack         # esbuild + electron-builder + ad-hoc codesign → release/mac-arm64/Spotter.app
npm run typecheck    # tsc --noEmit (テストは無いのでこれが唯一の静的チェック)
npm run build:css    # Tailwind → public/style.css (--minify)
npm run build:css:watch
npm run build:server # esbuild で src/server.tsx → dist/server.cjs (Electron から require)
PORT=4000 npm start  # ポート変更
```

- **テストフレームワークは導入されていない**。変更を検証するには `npm run typecheck` と実起動での手動確認が基本。
- `npm start` 系と Electron 版は両方とも **3000 番ポート** を掴む。Electron は起動時に `isPortFree` で衝突をチェックしてダイアログ表示して終了するので、開発中に両方を同時起動しない。

## アーキテクチャ

### 全体像

```
[Phone /send]  ──── WebRTC (映像のみ, P2P) ────→  [PC /receive]
   offerer                                           answerer
      │                                                 │
      └────── WSS /ws (signaling relay) ────────────────┘
                     (Hono + @hono/node-ws)
```

- 1 つの Node プロセスが **HTTPS サーバー + WebSocket シグナリング** を兼ねる (`@hono/node-server` + `createNodeWebSocket`)。
- HTTPS は必須 (iOS/Android Safari の `getUserMedia` 要件)。起動時に `selfsigned` で自己署名証明書を生成・キャッシュ。
- **音声なし / 外部 STUN は `stun.l.google.com:19302` のみ**。LAN 内 ICE だけで確立する前提。

### シグナリング (`src/signaling.ts`)

- `SignalingRouter` は `sender` / `receiver` を **各 1 枠だけ** 保持する超単純リレー。
- 同じ role の新規接続が来たら古い方を `close(4000, 'superseded')` して差し替える (スマホリロードや PC 側の再接続対応)。
- `peer-joined` / `peer-left` / `waiting` / `offer` / `answer` / `ice` の 6 種のみ。`offer`/`answer`/`ice` は中身を解釈せず丸ごとリレー。
- `/status` エンドポイントが現在の接続状態 JSX fragment を返し、`htmx` が 2 秒おきに polling してバッジ更新。

### ページとクライアント JS

- **サーバー側 JSX**: `hono/jsx` (`tsconfig.json` で `jsxImportSource: hono/jsx`)。`pages.tsx` が `<ReceivePage>` / `<SendPage>` / `<StatusFragment>` を返す。**React ではない**ので hooks 等は使えない。
- **クライアント側 JS は素の ES モジュール** (`public/receive.js`, `public/send.js`)。バンドラを通さないので、ブラウザで直接動く ES2022 範囲で書く。
- **receive.js の画面変換**: 回転 (0/90/180/270) は video 要素に `transform: rotate(…)` を掛けつつ、90/270° のときは `width/height` を親要素の逆サイズに入れ替えて `object-fit: contain` と整合させる。水平反転は `scaleX(-1)` を **rotate より前** に書くことで「画面上の X 軸反転」が回転角に依らず成立する (`public/receive.js:19-39` のコメント参照)。
- **送信側の画質**: `send.js` で `1920×1080@30fps`, `maxBitrate: 10 Mbps`, `degradationPreference: 'maintain-resolution'`。LAN 前提の強気設定。

### 静的アセット配信の特殊事情

`src/server.tsx` は起動時に **`public/*.js`, `public/style.css`, `node_modules/htmx.org/dist/htmx.min.js`, `node_modules/lucide-static/icons/*.svg` を全てメモリに読み込む**。これは electron-builder が asar にパックした状態でも `readFileSync` ベースで動くようにするため。ファイルを追加したら:

1. `src/server.tsx` の `publicAssets` か、対応する箇所に登録する
2. `package.json` の `build.files` に含まれているか確認 (asar に入らないと Electron 版で 404 になる)
3. アイコンを増やす場合は `src/icons.tsx` の `ICON_NAMES` に追加

### Electron 統合 (`electron/main.cjs`)

- `electron/main.cjs` は **CommonJS で書かれている** (`"type": "module"` だが main は `.cjs`)。
- Electron main プロセス内で `dist/server.cjs` (esbuild 済み Hono サーバー) を `require` してそのまま起動する。別プロセスではない。
- main → server に渡す env:
  - `APP_ROOT = app.getAppPath()` … asar 内の静的アセット読み込みの基点 (`src/server.tsx` / `src/icons.tsx` / `src/utils/cert.ts` が参照)
  - `CERT_DIR = userData/certs` … 書き込み可能な証明書キャッシュ先 (asar は read-only なので cwd に書けない)
- `certificate-error` イベントで自己署名を信頼、`ignore-certificate-errors` スイッチも併用。
- シングルインスタンスロック (`requestSingleInstanceLock`) で二重起動を防止。
- Electron が TCP で 3000 に繋がるまで `waitForServer` でポーリングしてから `loadURL`。

### 証明書生成 (`src/utils/cert.ts`)

- IP ごとに証明書を生成し `meta.json` に現在の IP を保存。**ローカル IP が変わった場合は再生成**。
- 証明書を完全に作り直したいときは `certs/` (または userData の `certs/`) ディレクトリを削除する。

### ローカル IP 検出 (`src/utils/local-ip.ts` / `electron/main.cjs`)

- 優先インターフェース順: `en0, en1, wlan0, wlan1, eth0` → それ以外 (`utun*`/`tun*`/`bridge*` は除外)。
- **src 側と electron/main.cjs 側に同じロジックが重複している** (Electron は起動時に URL を組み立てるのに使う)。変更する場合は両方を同期させる必要がある。

## JSX の注意点

- `hono/jsx` は `htmx` 属性 (`hx-get`, `hx-trigger` 等) を型で知らない。`{...htmxStatus}` のように spread で渡す (`src/pages.tsx:29-33`)。
- クラス属性は `class` (React の `className` ではない)。
