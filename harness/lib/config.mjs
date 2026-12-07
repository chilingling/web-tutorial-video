// harness 配置：执行器和编辑会话各自的模型渠道（环境变量）与时长上限。
// 配置文件里只写 ${变量名} 引用，密钥从当前进程的环境变量取值，不落盘。
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const DEFAULTS = {
  claude: 'claude',
  concurrency: 3,
  sessionConcurrency: 4,
  executor: { env: {}, timeoutMinutes: 40 },
  editor: { env: {}, timeoutMinutes: 25 }
}

const SECRET_KEY = /TOKEN|KEY|SECRET|PASSWORD/i

function expand(env, file) {
  const out = {}
  for (const [k, v] of Object.entries(env ?? {})) {
    out[k] = String(v).replace(/\$\{([A-Za-z_][A-Za-z0-9_]*)\}/g, (_, name) => {
      if (process.env[name] === undefined) throw new Error(`${file} 的 ${k} 引用了环境变量 ${name}，但它没有设置`)
      return process.env[name]
    })
  }
  return out
}

export function loadConfig(file) {
  const raw = file && fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {}
  const cfg = {
    ...DEFAULTS,
    ...raw,
    executor: { ...DEFAULTS.executor, ...raw.executor },
    editor: { ...DEFAULTS.editor, ...raw.editor }
  }
  cfg.executor.env = expand(cfg.executor.env, file)
  cfg.editor.env = expand(cfg.editor.env, file)
  // 轨迹和会话记录落盘前要替换掉的值
  cfg.secrets = [...Object.entries(cfg.executor.env), ...Object.entries(cfg.editor.env)]
    .filter(([k]) => SECRET_KEY.test(k))
    .map(([, v]) => v)
  return cfg
}

/** Playwright 浏览器的实际位置：隔离 HOME 之后默认位置会变，要显式传给执行器 */
export function playwrightBrowsersPath() {
  if (process.env.PLAYWRIGHT_BROWSERS_PATH) return process.env.PLAYWRIGHT_BROWSERS_PATH
  if (process.platform === 'darwin') return path.join(os.homedir(), 'Library/Caches/ms-playwright')
  if (process.platform === 'win32') return path.join(process.env.LOCALAPPDATA ?? os.homedir(), 'ms-playwright')
  return path.join(os.homedir(), '.cache/ms-playwright')
}
