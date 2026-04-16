# Spotter

筋トレのフォームチェック用。スマホのカメラを同一Wi-Fi内のPCへリアルタイム転送する個人用 Electron アプリ。ジムの鏡の代わりに、自宅トレーニングで自分のフォームを大画面で確認できる。

- 🎥 WebRTC で P2P 映像転送 (音声なし・映像のみ / 低遅延)
- 🪞 **水平反転** と **90° 回転** ボタンで鏡像化・向き調整
- 🔐 起動時に自己署名証明書を自動生成 (iOS/Android Safari の `getUserMedia` が HTTPS 必須のため)
- 📶 同一 Wi-Fi 内のローカル通信のみ (外部公開なし)
- 📱 PC 画面に QR コードを表示 → スマホでスキャンするだけで接続

## スタック

- **Hono** (Node.js) — Webサーバー / シグナリング
- **@hono/node-ws** — WebSocket エンドポイント
- **htmx** — 接続ステータス表示などの軽い DOM 更新
- 生 JS（WebRTC 制御） — `public/send.js` / `public/receive.js`

## セットアップ

```bash
npm install
```

## 起動方法

### A. Electron アプリ (推奨 - 起動がワンクリック)

```bash
# 開発実行 (ビルド込み)
npm run electron

# .app ビルド (release/mac-arm64/Spotter.app に出力、ad-hoc署名付き)
npm run pack
```

`Spotter.app` を `/Applications` にドラッグするか、Dockに置けばワンクリックで起動できる。
ウィンドウ自体が受信画面になっていて、証明書警告は自動で無視されるので、開くだけでQRが見られる。

### B. サーバー単体 (CLIのみ、ブラウザで受信)

```bash
npm start
```

コンソールに表示される `https://192.168.x.x:3000/receive` をPCのブラウザで開く。自己署名証明書の警告は「詳細設定 → アクセスする」で許可。

## 使い方

1. 起動する (Electron アプリなら `.app` をダブルクリック、CLI なら `npm start`)
2. PC画面に表示されるQRコードをスマホのカメラでスキャン
3. スマホ側で「保護されていない通信」警告を「詳細設定 → アクセスする」で許可
4. カメラ使用を許可 → 「📷 カメラを開始」をタップ
5. PC画面にスマホのカメラ映像が流れる

右上のボタンで **⇄ 左右反転** (鏡像化) / **⟳ 90° 回転** ができる。フォームチェック時は反転オンが自然。

## ポート / IP の変更

```bash
PORT=4000 npm start
```

IPは起動時に自動検出。複数ネットワークがある場合は `src/utils/local-ip.ts` の `preferredOrder` を編集。

## ファイル構成

```
src/
├── server.tsx           Hono + HTTPS + WebSocket 起動 (Hono JSX)
├── pages.tsx            /receive, /send のJSX + QR + ステータスfragment
├── signaling.ts         sender/receiver を1つずつ保持するリレー
└── utils/
    ├── local-ip.ts
    └── cert.ts          自己署名証明書の生成・キャッシュ
public/
├── send.js              スマホ側 WebRTC (offerer)
├── receive.js           PC側 WebRTC (answerer)
└── style.css
electron/
└── main.cjs             Electron main: BrowserWindow を開き、内部でHonoサーバー起動
dist/                    esbuildでバンドルされた dist/server.cjs (Electronから require)
certs/                   自動生成される証明書 (gitignore)
release/                 electron-builder の出力先 (.app)
```

## ビルドの流れ

`npm run pack` は内部的に:

1. `esbuild src/server.tsx --bundle --platform=node --format=cjs` → `dist/server.cjs`
2. `electron-builder --dir -m` → `release/mac-arm64/Spotter.app`
3. `codesign --sign -` で ad-hoc 署名を付与 (Apple Silicon 必須)

## 仕組み

```
[スマホ] /send  ────── WebRTC (SRTP) ──────→ [PC] /receive
   (offerer)                                  (answerer)
       │                                         │
       └───────── /ws (signaling) ───────────────┘
```

- `/ws?role=sender` / `/ws?role=receiver` の2本の WebSocket を単純リレー
- `offer`/`answer`/`ice`/`peer-joined`/`peer-left`/`waiting` の6種メッセージのみ
- 片方が切断して再接続しても自動でセッションが張り直される

## トラブルシュート

- **スマホで繋がらない**: PCとスマホが同じWi-Fiに居るか、PCのファイアウォールが3000番を通しているかを確認。
- **映像が真っ黒**: iOS Safari の場合、画面を前面に出していないとトラックが止まる仕様。送信ページはバックグラウンドにしないこと。
- **証明書の警告が毎回出る**: 自己署名なので毎回出ます。PCでは信頼済みに登録すれば消せます（macOSならキーチェーンに `certs/cert.pem` を読み込んで「常に信頼」）。
- **IPが変わった**: `certs/` ディレクトリを消してから `npm start` すれば新しいIPで再生成されます（通常は自動）。
