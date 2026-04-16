import { mkdirSync, existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import selfsigned from 'selfsigned'

// 証明書は書き込み可能な場所に置く:
//   - CERT_DIR 環境変数 (Electron からは userData 配下を渡す)
//   - それ以外は cwd/certs (開発時)
const CERT_DIR = process.env.CERT_DIR ?? join(process.cwd(), 'certs')
const KEY_PATH = join(CERT_DIR, 'key.pem')
const CERT_PATH = join(CERT_DIR, 'cert.pem')
const META_PATH = join(CERT_DIR, 'meta.json')

export type CertBundle = { key: string; cert: string }

/**
 * 自己署名証明書を取得する。ローカルIPが変わっていたら再生成する。
 */
export function ensureSelfSignedCert(ip: string): CertBundle {
  if (!existsSync(CERT_DIR)) {
    mkdirSync(CERT_DIR, { recursive: true })
  }

  if (existsSync(KEY_PATH) && existsSync(CERT_PATH) && existsSync(META_PATH)) {
    try {
      const meta = JSON.parse(readFileSync(META_PATH, 'utf8')) as { ip?: string; generatedAt?: string }
      if (meta.ip === ip) {
        return {
          key: readFileSync(KEY_PATH, 'utf8'),
          cert: readFileSync(CERT_PATH, 'utf8'),
        }
      }
    } catch {
      // メタ壊れていたら作り直す
    }
  }

  const attrs = [{ name: 'commonName', value: ip }]
  const extensions = [
    {
      name: 'subjectAltName',
      altNames: [
        { type: 7, ip }, // IPアドレス
        { type: 2, value: 'localhost' }, // DNS名
      ],
    },
  ]

  const pems = selfsigned.generate(attrs, {
    algorithm: 'sha256',
    keySize: 2048,
    days: 365,
    extensions,
  })

  writeFileSync(KEY_PATH, pems.private)
  writeFileSync(CERT_PATH, pems.cert)
  writeFileSync(META_PATH, JSON.stringify({ ip, generatedAt: new Date().toISOString() }, null, 2))

  return { key: pems.private, cert: pems.cert }
}
