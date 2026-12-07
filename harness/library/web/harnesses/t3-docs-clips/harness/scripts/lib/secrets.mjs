// 凭证与脱敏。脚本的全部文字输出（stdout、stderr、run.log、timeline.json、run-report.json、visible.md、answer-*.txt）都经过 redact：
// - 登记过的值：密码、token、模型 apiKey 换成 ***；账号、邮箱换成引用名（如 <public.account>），字幕核对照常可用。
// - URL：userinfo 和鉴权参数（ticket、code、access_token…）的值换成 ***。
// 画面上是否出现明文由用户人工审核，这里只管文字。
import fs from 'node:fs'
import path from 'node:path'
import { TV_HOME, loadCredentials, modelConfig } from './env.mjs'

/** 账号级字段：允许出现在画面上，文字输出里换成引用名；其余字段（password 等）一律按高敏处理 */
const ACCOUNT_FIELDS = new Set(['account', 'email'])
export const SECRET_FIELDS = ['account', 'email', 'password']
export const SECRET_REF = /^([a-z][a-z0-9-]*)\.(account|email|password)$/

const values = new Map()
let pattern = null

/** 登记一个要从文字输出里去掉的值。高敏值不论长短都登记；同时登记它的 URL 编码和 JSON 转义形式 */
export function registerSecret(value, replacement = '***') {
  if (typeof value !== 'string' || !value) return
  for (const v of new Set([value, encodeURIComponent(value), JSON.stringify(value).slice(1, -1)]))
    if (!values.has(v)) {
      values.set(v, replacement)
      pattern = null
    }
}

export function registeredValues() {
  return [...values.keys()]
}

/** 凭证文件里的值和模型 apiKey。生成型的值（含 {stamp}）在 run 展开后再登记 */
export function registerKnownSecrets() {
  const m = modelConfig()
  if (m.apiKey) registerSecret(m.apiKey)
  const c = loadCredentials()
  for (const [name, entry] of Object.entries(c.ok ? c.data : {}))
    for (const [field, v] of Object.entries(entry ?? {}))
      if (typeof v === 'string' && !v.includes('{stamp}'))
        registerSecret(v, ACCOUNT_FIELDS.has(field) ? `<${name}.${field}>` : '***')
}

export function replacementFor(ref) {
  const [, name, field] = SECRET_REF.exec(ref) ?? []
  return ACCOUNT_FIELDS.has(field) ? `<${name}.${field}>` : '***'
}

const SENSITIVE_PARAM =
  /^(code|ticket|state|nonce|session|sessionid|sid|jsessionid|sig|signature|auth|authorization|password|passwd|pwd|otp|samlresponse|samlrequest|assertion)$|token|secret|pass|key/i

function maskParams(qs) {
  return qs
    .split('&')
    .map((kv) => {
      const i = kv.indexOf('=')
      if (i < 0) return kv
      const k = kv.slice(0, i)
      const v = kv.slice(i + 1)
      let name = k
      try {
        name = decodeURIComponent(k)
      } catch {}
      if (!v || v === '***' || !SENSITIVE_PARAM.test(name)) return kv
      // 较长的值在别处出现时也替换；短值（state=home 这类）只在 URL 里替换，避免误伤正文
      if (v.length >= 8) {
        registerSecret(v)
        try {
          registerSecret(decodeURIComponent(v))
        } catch {}
      }
      return `${k}=***`
    })
    .join('&')
}

/** URL 里的 userinfo 与鉴权参数换成 ***。fragment 里的 #/callback?code=… 按 ? 之后的部分处理 */
export function sanitizeUrl(url) {
  const h = url.indexOf('#')
  let main = h < 0 ? url : url.slice(0, h)
  let hash = h < 0 ? null : url.slice(h + 1)
  main = main.replace(/^([a-z][a-z0-9+.-]*:\/\/)[^/?#@]*@/i, '$1***@')
  const q = main.indexOf('?')
  if (q >= 0) main = main.slice(0, q + 1) + maskParams(main.slice(q + 1))
  if (hash !== null) {
    const hq = hash.indexOf('?')
    if (hq >= 0) hash = hash.slice(0, hq + 1) + maskParams(hash.slice(hq + 1))
    else if (hash.includes('=')) hash = maskParams(hash)
  }
  return hash === null ? main : `${main}#${hash}`
}

const URL_IN_TEXT = /\b(?:https?|chrome-extension|wss?):\/\/[^\s"'<>|，。；）)\]]+/gi
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

export function redact(text) {
  if (typeof text !== 'string' || !text) return text
  let out = text.replace(URL_IN_TEXT, (u) => sanitizeUrl(u))
  if (values.size) {
    // 长的在前：账号是密码的前缀时，先整体替换密码
    pattern ??= new RegExp(
      [...values.keys()]
        .sort((a, b) => b.length - a.length)
        .map(escapeRe)
        .join('|'),
      'g'
    )
    out = out.replace(pattern, (m) => values.get(m) ?? '***')
  }
  return out
}

/** 对象在序列化前逐个字符串脱敏，不对序列化后的 JSON 做替换 */
export function redactDeep(v) {
  if (typeof v === 'string') return redact(v)
  if (Array.isArray(v)) return v.map(redactDeep)
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, redactDeep(x)]))
  return v
}

export function writeJson(file, obj) {
  fs.writeFileSync(file, JSON.stringify(redactDeep(obj), null, 2))
}

/** 进程的 stdout、stderr 和未捕获异常都经过 redact；console.* 都写到这两个流 */
export function installOutputRedaction() {
  for (const stream of [process.stdout, process.stderr]) {
    const write = stream.write.bind(stream)
    stream.write = (chunk, enc, cb) => {
      if (typeof chunk === 'string') chunk = redact(chunk)
      else if (Buffer.isBuffer(chunk)) chunk = redact(chunk.toString('utf8'))
      return write(chunk, enc, cb)
    }
  }
  const fatal = (e) => {
    process.stderr.write(`${e?.stack ?? e}\n`)
    process.exit(1)
  }
  process.on('uncaughtException', fatal)
  process.on('unhandledRejection', fatal)
}

const TEXT_FILE = /\.(json|txt|md|srt|log|ffmeta|csv|html)$/i

function textFiles(dir) {
  const out = []
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name)
    if (e.isDirectory()) out.push(...textFiles(p))
    else if (TEXT_FILE.test(e.name)) out.push(p)
  }
  return out
}

/** 按格式能认出的凭证：JWT、Bearer token、URL 里没有替换掉的鉴权参数。独立运行的 qa 拿不到 run 里读到的 token，靠这几条兜底 */
const SHAPES = [
  ['JWT', /eyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/],
  ['Bearer token', /Bearer\s+[A-Za-z0-9._~+/-]{16,}/],
  [
    'URL 鉴权参数',
    /[?&#](?:access_token|id_token|refresh_token|token|ticket|code|session|sid|jsessionid|signature|password|api_?key|secret)=(?!\*\*\*)[^&\s"'#]{4,}/i
  ]
]

/** 运行目录（含 render/）的文字文件里出现的凭证：[{ file, what }]。what 只写种类，不写值 */
export function findLeaks(dir, { shapes = true } = {}) {
  const hits = []
  const raw = [...values.entries()]
  for (const f of textFiles(dir)) {
    const text = fs.readFileSync(f, 'utf8')
    const rel = path.relative(dir, f)
    const v = raw.find(([val]) => text.includes(val))
    if (v) hits.push({ file: rel, what: v[1] === '***' ? '登记的凭证' : v[1] })
    if (shapes) for (const [what, re] of SHAPES) if (re.test(text)) hits.push({ file: rel, what })
  }
  return hits
}

/** 最近 15 分钟提交登录的次数按凭证名记在用户目录，登录接口按账号限流（公网 15 分钟 5 次，成功也计数） */
export const LOGIN_COUNTS_FILE = path.join(TV_HOME, 'login-counts.json')
export const LOGIN_WINDOW_MS = 15 * 60_000
export const LOGIN_LIMIT = 5
export function recentLogins(name) {
  let all = {}
  try {
    all = JSON.parse(fs.readFileSync(LOGIN_COUNTS_FILE, 'utf8'))
  } catch {}
  return (all[name] ?? []).filter((t) => Date.now() - t < LOGIN_WINDOW_MS)
}
export function recordLogin(name) {
  let all = {}
  try {
    all = JSON.parse(fs.readFileSync(LOGIN_COUNTS_FILE, 'utf8'))
  } catch {}
  all[name] = [...(all[name] ?? []).filter((t) => Date.now() - t < LOGIN_WINDOW_MS), Date.now()]
  fs.mkdirSync(TV_HOME, { recursive: true, mode: 0o700 })
  fs.writeFileSync(LOGIN_COUNTS_FILE, JSON.stringify(all, null, 2))
}
