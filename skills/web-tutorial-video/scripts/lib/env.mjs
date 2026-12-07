// 运行环境：工作目录、Playwright、ffmpeg、用户配置目录的定位。
import { createRequire } from 'node:module'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

export const SKILL_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')

/** 工作目录的根：当前目录所在的 git 仓库根目录，不在 git 仓库里时就是当前目录 */
function workRoot() {
  try {
    return execFileSync('git', ['rev-parse', '--show-toplevel'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore']
    }).replace(/\r?\n$/, '')
  } catch {
    return process.cwd()
  }
}

/** 产物（tmp/tutorial-video/）和分镜里相对路径的基准目录 */
export const REPO = workRoot()

/** 输出里提示的下一条命令：从当前目录可以原样运行，PowerShell 与 bash 写法相同 */
export function tvCmd(...args) {
  const script = path.relative(process.cwd(), path.join(SKILL_DIR, 'scripts/tv.mjs')).split(path.sep).join('/')
  // 含空格或 shell 特殊字符的参数加双引号；<分镜> 这类占位符原样输出
  return ['node', script, ...args]
    .map((a) => (/^<[^>]+>$/.test(a) || /^[\w@%+=:,./\\-]+$/.test(a) ? a : `"${a}"`))
    .join(' ')
}

/** 依次从当前目录、skill 目录解析 @playwright/test */
export function loadPlaywright() {
  return playwrightEntry().load()
}

/** 已加载的那份 @playwright/test 的命令行（cli.js）；安装 Chromium 要用它，版本才对得上。没装时为 undefined */
export function playwrightCli() {
  try {
    return playwrightEntry().cli
  } catch {
    return undefined
  }
}

function playwrightEntry() {
  const from = [process.cwd(), SKILL_DIR]
  for (const dir of from) {
    const req = createRequire(path.join(dir, 'package.json'))
    let file
    try {
      file = req.resolve('@playwright/test')
    } catch {
      continue // 这个目录没有装，换下一个
    }
    return { load: () => req('@playwright/test'), cli: path.join(path.dirname(file), 'cli.js') }
  }
  throw new Error(
    `无法加载 @playwright/test（查找过：${from.join('、')}）。在 skill 目录运行 npm install，再运行 doctor`
  )
}

export function which(cmd) {
  const finder = process.platform === 'win32' ? 'where' : 'which'
  try {
    return execFileSync(finder, [cmd], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })
      .split(/\r?\n/)
      .find(Boolean)
  } catch {
    return undefined
  }
}

/** ffmpeg 可用 TV_FFMPEG / TV_FFPROBE 指定完整路径（ffmpeg 不在 PATH 里时） */
export function ffmpegPaths() {
  const ffmpeg = process.env.TV_FFMPEG || which('ffmpeg')
  const ffprobe = process.env.TV_FFPROBE || (ffmpeg ? siblingProbe(ffmpeg) : undefined) || which('ffprobe')
  return { ffmpeg, ffprobe }
}

function siblingProbe(ffmpeg) {
  const p = path.join(path.dirname(ffmpeg), process.platform === 'win32' ? 'ffprobe.exe' : 'ffprobe')
  return fs.existsSync(p) ? p : undefined
}

export function run(cmd, args, opts = {}) {
  return execFileSync(cmd, args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, ...opts })
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

export function stamp() {
  return new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)
}

/** 用户自己的配置目录，在仓库外：模型配置、凭证、登录会话、已登录的浏览器配置 */
// TV_HOME 环境变量只供验收脚本隔离登录计数和会话缓存
export const TV_HOME = process.env.TV_HOME
  ? path.resolve(process.env.TV_HOME)
  : path.join(os.homedir(), '.tutorial-video')
export const MODEL_FILE_DEFAULT = path.join(TV_HOME, 'model.json')
export const CREDENTIALS_FILE_DEFAULT = path.join(TV_HOME, 'credentials.json')
/**
 * 存放密钥的文件不能在仓库目录里（执行模型的工作区），也不能是软链接；POSIX 上不能让 group、other 读取。
 * 返回不满足的原因，满足时返回空串
 */
export function secretFileProblem(file) {
  const st = fs.lstatSync(file)
  if (st.isSymbolicLink()) return `${file} 是软链接，改成普通文件`
  const real = fs.realpathSync(file)
  const repo = fs.realpathSync(REPO)
  const within = (dir) => real === dir || real.startsWith(dir + path.sep)
  // 工作目录可能是用户主目录，TV_HOME 本身就在它下面
  const home = fs.existsSync(TV_HOME) ? fs.realpathSync(TV_HOME) : TV_HOME
  if (within(repo) && !within(home)) return `${file} 在工作目录 ${REPO} 里，移到 ${TV_HOME}`
  if (process.platform !== 'win32' && st.mode & 0o077) return `${file} 的权限允许其他用户读取，运行 chmod 600 "${file}"`
  return ''
}

/**
 * 分镜 "model": "env" 使用的模型配置。来源依次是：环境变量 TV_MODEL_*，TV_MODEL_FILE 指向的 JSON 文件，
 * ~/.tutorial-video/model.json。JSON 字段：baseURL、apiKey、model、label（可选）、provider（可选）。
 * 部分 agent 的 shell 会过滤名字里带 KEY 的环境变量，所以文件是必要的来源。
 */
export function modelConfig() {
  const file = process.env.TV_MODEL_FILE ? path.resolve(process.env.TV_MODEL_FILE) : MODEL_FILE_DEFAULT
  let fromFile = {}
  if (fs.existsSync(file)) {
    const problem = secretFileProblem(file)
    if (problem) return { ok: false, source: file, missing: [], error: problem }
    try {
      fromFile = JSON.parse(fs.readFileSync(file, 'utf8'))
    } catch (e) {
      return { ok: false, source: file, missing: [], error: `${file} 不是合法的 JSON：${e.message}` }
    }
  }
  const env = process.env
  const cfg = {
    baseURL: env.TV_MODEL_BASE_URL || fromFile.baseURL,
    apiKey: env.TV_MODEL_API_KEY || fromFile.apiKey,
    model: env.TV_MODEL || fromFile.model,
    label: env.TV_MODEL_LABEL || fromFile.label,
    provider: env.TV_MODEL_PROVIDER || fromFile.provider
  }
  const missing = ['baseURL', 'apiKey', 'model'].filter((k) => !cfg[k])
  return {
    ok: !missing.length,
    ...cfg,
    label: cfg.label || cfg.model,
    source: fs.existsSync(file) ? file : '环境变量',
    file,
    missing
  }
}

/** login 保存的已登录浏览器配置目录 */
export function profileDir(name) {
  return path.join(TV_HOME, 'profiles', name)
}

/**
 * 凭证文件：{ "<名字>": { "account": "…", "email": "…", "password": "…" } }。分镜用 "<名字>.<字段>" 引用，
 * 执行模型只知道引用名。路径由 TV_CREDENTIALS_FILE 指定，默认 ~/.tutorial-video/credentials.json
 */
export function loadCredentials() {
  const file = process.env.TV_CREDENTIALS_FILE
    ? path.resolve(process.env.TV_CREDENTIALS_FILE)
    : CREDENTIALS_FILE_DEFAULT
  if (!fs.existsSync(file)) return { ok: false, file, data: {}, error: `没有凭证文件 ${file}` }
  const problem = secretFileProblem(file)
  if (problem) return { ok: false, file, data: {}, error: problem }
  try {
    const data = JSON.parse(fs.readFileSync(file, 'utf8'))
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('顶层必须是对象')
    return { ok: true, file, data }
  } catch (e) {
    return { ok: false, file, data: {}, error: `${file} 不是合法的凭证文件：${e.message}` }
  }
}
