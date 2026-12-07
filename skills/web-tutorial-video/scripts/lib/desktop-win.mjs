// 桌面录制的 Windows 实现：ffmpeg ddagrab 录屏；鼠标、键盘和系统界面元素定位由常驻的 PowerShell 辅助进程
// （desktop-win.ps1 编译 desktop-win.cs）通过 SendInput 与 UI Automation 完成。坐标单位是 DIP，与网页 screenX 相同。
// 对外接口与 desktop-mac.mjs 相同，由 desktop.mjs 按平台选用。
import { spawn, spawnSync } from 'node:child_process'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { sleep } from './env.mjs'

const HERE = path.dirname(fileURLToPath(import.meta.url))

const CHROME_CANDIDATES = [
  process.env.ProgramFiles && path.join(process.env.ProgramFiles, 'Google/Chrome/Application/chrome.exe'),
  process.env['ProgramFiles(x86)'] &&
    path.join(process.env['ProgramFiles(x86)'], 'Google/Chrome/Application/chrome.exe'),
  process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'Google/Chrome/Application/chrome.exe')
].filter(Boolean)
export const CHROME = CHROME_CANDIDATES.find((f) => fs.existsSync(f)) ?? CHROME_CANDIDATES[0]
/** ddagrab 只录光标不录点击，合成时画点击波纹 */
export const clickMarks = false
/** 资源管理器的解压流程（右键「全部解压缩」向导）还没有实现 */
export const canUnzip = false

// ---------- 辅助进程 ----------

let helper = null

/** 非 ASCII 字符转成 \uXXXX，不依赖 PowerShell 标准输入的编码 */
const asciiJson = (v) =>
  JSON.stringify(v).replace(/[\u007f-\uffff]/g, (c) => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'))

function startHelper() {
  const q = (s) => `'${s.replace(/'/g, "''")}'`
  const boot = `$TvCsPath = ${q(path.join(HERE, 'desktop-win.cs'))}; . ([ScriptBlock]::Create([IO.File]::ReadAllText(${q(path.join(HERE, 'desktop-win.ps1'))})))`
  const proc = spawn(
    'powershell.exe',
    ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(boot, 'utf16le').toString('base64')],
    { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true }
  )
  const h = { proc, waiting: [], stderr: '', seq: 0 }
  let buf = ''
  let readyResolve
  h.ready = new Promise((resolve, reject) => {
    // 编译 C# 通常几秒；60 秒还没就绪按失败处理
    const timer = setTimeout(() => reject(new Error('PowerShell 辅助进程 60 秒内没有启动完成')), 60_000)
    readyResolve = (msg) => {
      clearTimeout(timer)
      resolve(msg)
    }
    proc.on('error', reject)
    proc.on('exit', (code) => {
      clearTimeout(timer)
      reject(new Error(`PowerShell 辅助进程退出（退出码 ${code}）：${h.stderr.trim().split('\n').pop() || '没有输出'}`))
    })
  })
  h.ready.catch(() => {})
  proc.stderr.on('data', (d) => (h.stderr += d))
  proc.stdout.on('data', (d) => {
    buf += d
    const lines = buf.split('\n')
    buf = lines.pop()
    for (const raw of lines) {
      const line = raw.replace(/^\ufeff/, '').trim()
      if (!line.startsWith('{')) continue
      const msg = JSON.parse(line)
      if ('ready' in msg) {
        readyResolve(msg)
        continue
      }
      const w = h.waiting.shift()
      if (!w) continue
      if (msg.ok) w.resolve(msg.v)
      else w.reject(new Error(`${w.op}：${msg.error}`))
    }
  })
  proc.on('exit', () => {
    for (const w of h.waiting.splice(0)) w.reject(new Error(`${w.op}：PowerShell 辅助进程已退出`))
    if (helper === h) helper = null
  })
  return h
}

/** 启动辅助进程并等它编译完成。失败原因写成给执行模型看的说明 */
async function ensureHelper() {
  helper ??= startHelper()
  const h = helper
  const msg = await h.ready
  if (!msg.ready) {
    const clm = msg.languageMode && msg.languageMode !== 'FullLanguage'
    throw new Error(
      clm
        ? `PowerShell 处于 ${msg.languageMode} 模式（公司的应用控制策略），不能编译系统输入工具，桌面录制在这台机器上不可用：${msg.error}`
        : `PowerShell 辅助进程编译失败：${msg.error}`
    )
  }
  return h
}

async function call(op, ...args) {
  const h = await ensureHelper()
  return new Promise((resolve, reject) => {
    h.waiting.push({ op, resolve, reject })
    h.proc.stdin.write(asciiJson({ id: ++h.seq, op, args }) + '\n')
  })
}

// ---------- 鼠标与键盘 ----------

/** 虚拟键码。mod 是平台的主修饰键（Windows 上是 Ctrl） */
const VK = { 2: 0x32, g: 0x47, l: 0x4c, t: 0x54, w: 0x57, enter: 0x0d, esc: 0x1b, delete: 0x2e, a: 0x41 }
const MOD = { mod: 0x11, ctrl: 0x11, shift: 0x10, alt: 0x12 }

export const input = {
  where: () => call('Where'),
  glide: (x, y, ms) => call('Glide', x, y, Math.round(ms)),
  jump: (x, y) => call('Jump', x, y),
  click: (x, y) => call('Click', x, y),
  dbl: (x, y) => call('Dbl', x, y),
  key: (name, mods = '') => {
    if (!(name in VK)) throw new Error(`未定义的按键 ${name}`)
    const m = mods
      .split(',')
      .filter(Boolean)
      .map((k) => MOD[k])
    return call('Key', VK[name], m.join(','))
  }
}

/** 主显示器的大小（DIP）、工作区上沿；h 取工作区下沿，h - top 是去掉任务栏后的可用高度 */
export async function mainScreen() {
  const [w, fullH, top, bottom, scale, monitors] = await call('Screen')
  return { w, h: bottom, top, scale, fullH, monitors }
}

const NO_PRIMARY_OUTPUT =
  '默认显卡上找不到主显示器，ddagrab 录不到。请用户在「设置 → 屏幕」里换一台显示器设为主显示器，或断开其他显示器'

/** 主显示器的 ddagrab 输出序号，start() 里查询 */
let primaryOutput = null

/** ddagrab 录主显示器的录制区域。偏移和尺寸是相对主显示器左上角的物理像素，尺寸取偶数（yuv420p 要求） */
export function captureArgs(_ffmpeg, stage, scale) {
  const even = (v) => 2 * Math.round(v / 2)
  const g = [
    `offset_x=${Math.round(stage.x * scale)}`,
    `offset_y=${Math.round(stage.y * scale)}`,
    `video_size=${even(stage.w * scale)}x${even(stage.h * scale)}`
  ].join(':')
  return [
    '-filter_complex',
    `ddagrab=output_idx=${primaryOutput}:framerate=30:draw_mouse=1:${g},hwdownload,format=bgra`
  ]
}

/** 录制前的检查与准备：系统接口可用、桌面未锁定、找到主显示器的 ddagrab 输出、防止睡眠和关闭显示器 */
export async function start() {
  await ensureHelper()
  if (await call('Locked'))
    throw new Error(
      '桌面已锁定，或当前终端不在交互式桌面里（例如经 SSH 运行）：请用户解锁屏幕，在录制机桌面上打开的终端里运行'
    )
  primaryOutput = await call('PrimaryOutput')
  if (primaryOutput < 0) throw new Error(NO_PRIMARY_OUTPUT)
  await call('KeepAwake')
}

export function stop() {
  if (!helper) return
  helper.proc.stdin.end()
  helper.proc.kill()
  helper = null
}

export function chromeLaunch() {
  if (!fs.existsSync(CHROME)) throw new Error(`找不到本机 Chrome（查找过：${CHROME_CANDIDATES.join('、')}）`)
  return { executablePath: CHROME, args: ['--lang=zh-CN'] }
}

export async function chromePid(profile) {
  const pid = await call('chromePid', profile)
  if (!pid) throw new Error('找不到录制用 Chrome 的主进程')
  return pid
}

/** 窗口边界与可见边框的差（左、上、右、下）：Windows 的窗口四周有不可见的缩放边框，录制区域要对准可见边框 */
export const windowInsets = (pid) => call('Insets', pid)

export const app = {
  front: (pid) => call('Front', pid),
  /** 地址栏左侧的点击位置（DIP） */
  async omnibox(pid) {
    const [x, y, w, h] = await call('Omnibox', pid)
    return { x: x + Math.min(w / 2, 140), y: y + h / 2 }
  },
  /** 逐字输入网址。地址栏会把建议的后半段以选中状态补在后面，按 Delete 删掉；读回不一致时直接写入地址栏的值 */
  async typeUrl(pid, url) {
    await call('Text', url, 50)
    await input.key('delete')
    if ((await call('OmniboxValue', pid)) !== url) await call('SetOmnibox', pid, url)
  }
}

const FOLDER_BUTTONS = ['选择文件夹', 'Select Folder']

/** 在「加载未打包的扩展程序」弹出的文件夹对话框里：「文件夹」输入框填入 dir，点「选择文件夹」。返回点击的按钮名 */
export async function chooseFolder(pid, dir, { stage, clickScreen, progress }) {
  let r = null
  for (let i = 0; i < 30 && !r; i++) {
    r = await call('DialogRect', pid)
    if (!r) await sleep(250)
  }
  if (!r) throw new Error('点击「加载未打包的扩展程序」后没有弹出文件夹对话框')
  const fit = await call('FitDialog', pid, stage.x, stage.y, stage.w, stage.h, stage.w - 160, stage.h - 60)
  progress(`     文件夹对话框：${fit.map(Math.round).join(',')}`)
  await sleep(900)
  if (!(await call('SetDialogFolder', pid, dir))) throw new Error('文件夹对话框里找不到「文件夹」输入框')
  await sleep(1000)
  const b = await call('DialogButton', pid, FOLDER_BUTTONS.join('|'))
  if (!b) throw new Error(`文件夹对话框里找不到按钮（查找过：${FOLDER_BUTTONS.join('、')}）`)
  await clickScreen(b[0] + b[2] / 2, b[1] + b[3] / 2)
  return FOLDER_BUTTONS[b[4]]
}

/** 未打包扩展的 ID：manifest.key（公钥）的 SHA-256 前 16 字节，十六进制数字 0–f 映射成 a–p */
function extensionId(extensionDir) {
  try {
    const { key } = JSON.parse(fs.readFileSync(path.join(extensionDir, 'manifest.json'), 'utf8'))
    if (!key) return null
    const hex = crypto.createHash('sha256').update(Buffer.from(key, 'base64')).digest('hex').slice(0, 32)
    return [...hex].map((c) => String.fromCharCode(97 + parseInt(c, 16))).join('')
  } catch {
    return null
  }
}

/** 检查会让桌面录制失败的 Chrome 策略。返回问题列表 */
function policyProblems(pol, { extensionDir, notInstalled }) {
  const id = extensionDir && extensionId(extensionDir)
  const problems = []
  for (const [hive, p] of Object.entries(pol ?? {})) {
    if (p.DeveloperToolsAvailability === 2)
      problems.push(`${hive} DeveloperToolsAvailability=2：禁止开发者工具，脚本连不上浏览器`)
    if (p.RemoteDebuggingAllowed === 0)
      problems.push(`${hive} RemoteDebuggingAllowed=0：禁止远程调试，脚本连不上浏览器`)
    if (p.ExtensionDeveloperModeSettings === 1)
      problems.push(`${hive} ExtensionDeveloperModeSettings=1：不能打开开发者模式，也就不能加载未打包的扩展`)
    const allowed =
      id &&
      (p.ExtensionInstallAllowlist?.includes(id) ||
        ['allowed', 'force_installed', 'normal_installed'].includes(p.ExtensionSettings?.[id]))
    const blockAll = p.ExtensionInstallBlocklist?.includes('*') || p.ExtensionSettings?.['*'] === 'blocked'
    if (blockAll && !allowed) problems.push(`${hive} 扩展黑名单包含 *：未列入白名单的扩展装不上`)
    const forced =
      id &&
      (p.ExtensionInstallForcelist?.includes(id) ||
        ['force_installed', 'normal_installed'].includes(p.ExtensionSettings?.[id]))
    if (forced && notInstalled)
      problems.push(`${hive} 策略已强制安装这个扩展：录制用的新配置里也会自动装上，录不出「未安装」的起点`)
  }
  return problems
}

/** doctor 的桌面录制检查 */
export async function doctorRows(add, { ffmpeg, stage, spec, extensionDir }) {
  add(
    fs.existsSync(CHROME),
    '本机 Chrome',
    CHROME,
    `请用户安装 Google Chrome（查找过：${CHROME_CANDIDATES.join('、')}）`
  )
  try {
    await ensureHelper()
    add(true, 'Windows 系统接口', 'PowerShell 辅助进程可用（SendInput、UI Automation）')
  } catch (e) {
    add(false, 'Windows 系统接口', e.message, '停下把这一行原样告诉用户，不要尝试修改系统设置或绕过公司策略')
    return
  }
  try {
    const locked = await call('Locked')
    add(
      !locked,
      '桌面未锁定',
      locked ? '已锁定或不是交互式桌面' : '未锁定',
      '请用户解锁屏幕；命令要在录制机桌面上打开的终端里运行，不能经 SSH'
    )
    const scr = await mainScreen()
    const avail = scr.h - scr.top
    add(
      scr.w >= stage.w && avail >= stage.h,
      '主显示器',
      `${Math.round(scr.w)}×${Math.round(scr.fullH)} DIP，去掉任务栏可用 ${Math.round(avail)}，缩放 ${Math.round(scr.scale * 100)}%；录制窗口 ${stage.w}×${stage.h} DIP`,
      '主显示器放不下录制窗口。请用户在「设置 → 屏幕 → 缩放」里调小缩放比例（例如 150% 改为 125%），或换分辨率更高的显示器'
    )
    const output = await call('PrimaryOutput')
    add(
      output >= 0,
      '录制的显示器',
      `共 ${scr.monitors} 台显示器，录主显示器` + (output >= 0 ? `（ddagrab 输出 ${output}）` : '：默认显卡上找不到它'),
      NO_PRIMARY_OUTPUT
    )
    const problems = policyProblems(await call('policies'), {
      extensionDir,
      notInstalled: spec?.setup.extension === 'not-installed'
    })
    add(
      !problems.length,
      'Chrome 策略',
      problems.length ? problems.join('；') : '没有发现会挡住录制的策略',
      '这些是公司下发的策略，停下告诉用户，不要修改注册表'
    )
  } catch (e) {
    add(false, 'Windows 系统接口', e.message, '停下把这一行原样告诉用户')
  }
  if (ffmpeg) {
    const filters = spawnSync(ffmpeg, ['-hide_banner', '-filters'], { encoding: 'utf8' }).stdout ?? ''
    add(
      /\sddagrab\s/.test(filters),
      'ffmpeg 屏幕采集（ddagrab）',
      ffmpeg,
      '需要 ffmpeg 6.0 以上的 Windows 完整版构建（如 gyan.dev 的 full 版）'
    )
  }
}
