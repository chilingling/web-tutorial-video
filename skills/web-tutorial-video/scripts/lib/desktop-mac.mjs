// 桌面录制的 macOS 实现：系统输入通过 osascript 调用 CoreGraphics；系统界面元素通过 System Events 的辅助功能接口读取位置。
// 坐标单位是屏幕点，与网页 screenX 的单位相同。对外接口与 desktop-win.mjs 相同，由 desktop.mjs 按平台选用
import { execFileSync, spawn, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { sleep } from './env.mjs'

export const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
/** 录像里不录系统的点击标记，合成时与 Windows 一样画品牌点击波纹 */
export const clickMarks = false
/** 支持 unzip 步骤（在 Finder 里双击压缩包） */
export const canUnzip = true

const osa = (args) =>
  execFileSync('osascript', args, { encoding: 'utf8', timeout: 30_000, stdio: ['ignore', 'pipe', 'pipe'] }).trim()
const jxa = (src, ...argv) => osa(['-l', 'JavaScript', '-e', src, ...argv.map(String)])
/** AppleScript 按进程号操作：本机同时开着用户自己的 Chrome，按进程名会落到用户的浏览器上 */
const asPid = (pid, body) =>
  osa(['-e', `tell application "System Events" to tell (first process whose unix id is ${pid}) to ${body}`])
const quote = (s) => `"${String(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`

const INPUT = `
ObjC.import('CoreGraphics')
function run(argv) {
  const op = argv[0]
  const n = argv.slice(1).map(Number)
  const at = () => { const p = $.CGEventGetLocation($.CGEventCreate(null)); return [p.x, p.y] }
  const mouse = (type, x, y, clicks) => {
    const e = $.CGEventCreateMouseEvent(null, type, $.CGPointMake(x, y), 0)
    if (clicks) $.CGEventSetIntegerValueField(e, 1, clicks)
    $.CGEventPost(0, e)
  }
  if (op === 'where') return at().map(Math.round).join(' ')
  if (op === 'glide') {
    const [x, y, ms] = n
    const [x0, y0] = at()
    const steps = Math.max(2, Math.round(ms / 16))
    for (let i = 1; i <= steps; i++) {
      const k = i / steps
      const e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2
      mouse(5, x0 + (x - x0) * e, y0 + (y - y0) * e)
      delay(ms / steps / 1000)
    }
    return 'ok'
  }
  if (op === 'jump') { mouse(5, n[0], n[1]); return 'ok' }
  if (op === 'click' || op === 'dbl') {
    const [x, y] = n
    mouse(1, x, y, 1); delay(0.06); mouse(2, x, y, 1)
    if (op === 'dbl') { delay(0.09); mouse(1, x, y, 2); delay(0.06); mouse(2, x, y, 2) }
    return 'ok'
  }
  if (op === 'key') {
    const masks = { cmd: 0x100000, shift: 0x20000, alt: 0x80000, ctrl: 0x40000 }
    const flags = (argv[2] || '').split(',').filter(Boolean).reduce((a, k) => a | masks[k], 0)
    for (const down of [true, false]) {
      const e = $.CGEventCreateKeyboardEvent(null, n[0], down)
      $.CGEventSetFlags(e, flags)
      $.CGEventPost(0, e)
      delay(0.03)
    }
    return 'ok'
  }
  throw new Error('unknown op ' + op)
}`

const KEYS = { 2: 19, g: 5, l: 37, t: 17, enter: 36, esc: 53, w: 13 }

export const input = {
  where: () => jxa(INPUT, 'where').split(' ').map(Number),
  glide: (x, y, ms) => jxa(INPUT, 'glide', Math.round(x), Math.round(y), Math.round(ms)),
  jump: (x, y) => jxa(INPUT, 'jump', Math.round(x), Math.round(y)),
  click: (x, y) => jxa(INPUT, 'click', Math.round(x), Math.round(y)),
  dbl: (x, y) => jxa(INPUT, 'dbl', Math.round(x), Math.round(y)),
  /** name 见 KEYS；mods 用逗号分隔，mod 是平台的主修饰键（macOS 上是 Cmd） */
  key: (name, mods = '') => {
    if (!(name in KEYS)) throw new Error(`未定义的按键 ${name}`)
    const flags = mods
      .split(',')
      .filter(Boolean)
      .map((m) => (m === 'mod' ? 'cmd' : m))
      .join(',')
    return jxa(INPUT, 'key', KEYS[name], flags)
  }
}

/** 主显示器的大小（点）、可用区域上沿（菜单栏下沿）和缩放倍数。h - top 是可用高度 */
export function mainScreen() {
  const [w, h, top, scale] = jxa(`
ObjC.import('AppKit')
function run() {
  const s = $.NSScreen.mainScreen
  const f = s.frame, v = s.visibleFrame
  return [f.size.width, f.size.height, f.size.height - (v.origin.y + v.size.height), s.backingScaleFactor].join(' ')
}`)
    .split(' ')
    .map(Number)
  return { w, h, top, scale }
}

/** 环境检查用：屏幕是否锁定、是否有辅助功能与屏幕录制权限 */
export function desktopChecks() {
  const locked =
    jxa(`
ObjC.import('CoreGraphics')
function run() {
  const d = ObjC.deepUnwrap(ObjC.castRefToObject($.CGSessionCopyCurrentDictionary()))
  return String(!!(d && d.CGSSessionScreenIsLocked))
}`) === 'true'
  let accessibility = false
  try {
    accessibility = osa(['-e', 'tell application "System Events" to get UI elements enabled']) === 'true'
  } catch {}
  let recording = false
  try {
    recording =
      jxa(`
ObjC.import('CoreGraphics')
ObjC.bindFunction('CGPreflightScreenCaptureAccess', ['bool', []])
function run() { return String($.CGPreflightScreenCaptureAccess()) }`) === 'true'
  } catch {}
  // 深色外观下浏览器和 Finder 都是深色，与浅色的片头、卡片交替出现。defaults 在浅色外观下读不到这个键，退出码非 0
  const dark =
    spawnSync('defaults', ['read', '-g', 'AppleInterfaceStyle'], { encoding: 'utf8' }).stdout.trim() === 'Dark'
  return { locked, accessibility, recording, dark }
}

/** avfoundation 里主显示器（Capture screen 0）的设备序号；前面的序号是摄像头 */
export function screenDevice(ffmpeg) {
  let out = ''
  try {
    execFileSync(ffmpeg, ['-hide_banner', '-f', 'avfoundation', '-list_devices', 'true', '-i', ''], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe']
    })
  } catch (e) {
    out = String(e.stderr ?? '')
  }
  const m = /\[(\d+)\] Capture screen 0/.exec(out)
  if (!m) throw new Error('ffmpeg 没有列出「Capture screen 0」：确认 ffmpeg 带 avfoundation 支持')
  return m[1]
}

/** ffmpeg 的采集参数：avfoundation 录主显示器，录制时就裁到录制区域（stage 是屏幕点，录像是像素） */
export function captureArgs(ffmpeg, stage, scale) {
  const crop = `crop=${stage.w * scale}:${stage.h * scale}:${stage.x * scale}:${stage.y * scale}`
  return [
    '-f',
    'avfoundation',
    '-capture_cursor',
    '1',
    '-framerate',
    '30',
    '-i',
    `${screenDevice(ffmpeg)}:none`,
    '-vf',
    crop
  ]
}

/** 录制前的检查与准备：屏幕解锁、系统权限、防止熄屏。不满足时抛出给执行模型看的说明 */
export async function start() {
  const chk = desktopChecks()
  if (chk.locked) throw new Error('屏幕已锁定：桌面录制需要解锁屏幕，并且录制期间不要操作鼠标')
  // 录真实屏幕：录制中途熄屏会接着锁屏，录到的是锁屏画面。caffeinate 跟随本进程，进程退出时自动结束
  spawn('caffeinate', ['-dims', '-w', String(process.pid)], { stdio: 'ignore', detached: true }).unref()
  if (!chk.accessibility || !chk.recording)
    throw new Error('终端缺少「辅助功能」或「屏幕录制」权限：运行 doctor 查看，请用户在系统设置里授予')
}

export function stop() {}

/** 启动 Chrome 用的可执行文件和额外参数 */
export function chromeLaunch(workDir) {
  return { executablePath: chromeWrapper(workDir), args: [] }
}

/** 窗口边界外沿与可见边框的差（左、上、右、下）。macOS 的窗口没有不可见边框 */
export async function windowInsets() {
  return [0, 0, 0, 0]
}

/** 启动 Chrome 的包装脚本：macOS 上 --lang 对 Chrome 不起作用，界面语言由 AppleLanguages 决定 */
function chromeWrapper(dir) {
  const file = path.join(dir, 'chrome-zh.sh')
  fs.writeFileSync(file, `#!/bin/sh\nexec ${quote(CHROME)} -AppleLanguages "(zh-CN)" "$@"\n`)
  fs.chmodSync(file, 0o755)
  return file
}

/** 用户目录为 profile 的 Chrome 主进程号 */
export function chromePid(profile) {
  const pids = execFileSync('pgrep', ['-f', `user-data-dir=${profile}`], { encoding: 'utf8' })
    .trim()
    .split('\n')
  for (const p of pids) {
    let cmd = ''
    try {
      cmd = execFileSync('ps', ['-o', 'command=', '-p', p], { encoding: 'utf8' })
    } catch {
      continue
    }
    if (!cmd.includes('--type=')) return Number(p)
  }
  throw new Error('找不到录制用 Chrome 的主进程')
}

// 地址栏输入时弹出的建议列表是单独的窗口，会排到 window 1，所以按 subrole 找浏览器主窗口
const OMNIBOX =
  'text field 1 of group 1 of toolbar 1 of group 1 of group 1 of group 1 of group 1 of group 1 of (first window whose subrole is "AXStandardWindow")'

export const app = {
  front: (pid) => asPid(pid, 'set frontmost to true'),
  sheets: (pid) => Number(asPid(pid, 'count sheets of window 1')),
  /** 对话框沿用上次的大小，可能比录制窗口还宽：缩到 w×h 以内，返回调整后的位置和大小 */
  async fitSheet(pid, w, h) {
    const read = () => {
      const [x, y, sw, sh] = asPid(pid, 'get {position, size} of sheet 1 of window 1').split(', ').map(Number)
      return { x, y, w: sw, h: sh }
    }
    // 对话框弹出动画期间设置的大小会被动画覆盖：等两次读到的大小相同再设置，读回不符就重试
    let cur = read()
    for (let i = 0; i < 10; i++) {
      await sleep(150)
      const next = read()
      if (next.w === cur.w && next.h === cur.h) break
      cur = next
    }
    for (let i = 0; i < 5 && cur.w > w; i++) {
      try {
        asPid(pid, `set size of sheet 1 of window 1 to {${w}, ${h}}`)
      } catch {}
      await sleep(300)
      cur = read()
    }
    return cur
  },
  /** 地址栏左侧的点击位置（屏幕坐标，点） */
  omnibox(pid) {
    const [x, y, w, h] = asPid(pid, `get {position, size} of ${OMNIBOX}`).split(', ').map(Number)
    return { x: x + Math.min(w / 2, 140), y: y + h / 2 }
  },
  /** 逐字写入地址栏。写的是辅助功能接口的值而不是按键，不经过输入法（中文输入法下按键会变成拼音） */
  typeUrl(pid, url) {
    osa([
      '-e',
      `tell application "System Events" to tell (first process whose unix id is ${pid})
  set u to ${quote(url)}
  repeat with i from 1 to count of u
    set value of ${OMNIBOX} to (text 1 thru i of u)
    delay 0.05
  end repeat
end tell`
    ])
  },
  /** 文件夹对话框里 Cmd+Shift+G 打开的「前往文件夹」输入框 */
  setGoto: (pid, value) => asPid(pid, `set value of text field 1 of sheet 1 of sheet 1 of window 1 to ${quote(value)}`),
  /** 对话框按钮的中心点；按钮名随界面语言变化，依次尝试 */
  sheetButton(pid, names) {
    for (const n of names) {
      try {
        const [x, y, w, h] = asPid(pid, `get {position, size} of button ${quote(n)} of sheet 1 of window 1`)
          .split(', ')
          .map(Number)
        return { x: x + w / 2, y: y + h / 2, name: n }
      } catch {}
    }
    return null
  }
}

/**
 * 在「加载未打包的扩展程序」弹出的文件夹对话框里选中 dir：Cmd+Shift+G 打开「前往文件夹」，填入目录，回车，点「选择」。
 * clickScreen 是 runner 的屏幕点击（带光标移动和时间线记录）。返回点击的按钮名
 */
export async function chooseFolder(pid, dir, { stage, clickScreen, progress }) {
  let n = 0
  for (let i = 0; i < 30 && !n; i++) {
    n = app.sheets(pid)
    if (!n) await sleep(250)
  }
  if (!n) throw new Error('点击「加载未打包的扩展程序」后没有弹出文件夹对话框')
  const sheet = await app.fitSheet(pid, stage.w - 160, 460)
  progress(`     文件夹对话框：${sheet.x},${sheet.y} ${sheet.w}×${sheet.h}`)
  await sleep(900)
  input.key('g', 'mod,shift')
  await sleep(900)
  app.setGoto(pid, dir)
  await sleep(800)
  input.key('enter')
  await sleep(1300)
  const b = app.sheetButton(pid, ['选择', 'Select', '打开', 'Open'])
  if (!b) throw new Error('文件夹对话框里找不到「选择」按钮')
  await clickScreen(b.x, b.y)
  return b.name
}

/** doctor 的桌面录制检查：本机 Chrome、屏幕解锁、终端的两项系统权限、主显示器放得下录制窗口、ffmpeg 能采集屏幕 */
export async function doctorRows(add, { ffmpeg, stage }) {
  add(fs.existsSync(CHROME), '本机 Chrome', CHROME, '请用户安装 Google Chrome 到「应用程序」目录')
  const chk = desktopChecks()
  add(!chk.locked, '屏幕未锁定', chk.locked ? '已锁定' : '未锁定', '请用户解锁屏幕，录制期间不要操作鼠标和键盘')
  const grant = (name) =>
    `请用户在「系统设置 → 隐私与安全性 → ${name}」里允许运行这个命令的终端应用，然后重启该终端应用`
  add(chk.accessibility, '辅助功能权限', chk.accessibility ? '已允许' : '未允许', grant('辅助功能'))
  add(chk.recording, '屏幕录制权限', chk.recording ? '已允许' : '未允许', grant('屏幕与系统录音'))
  add(
    !chk.dark,
    '系统外观',
    chk.dark ? '深色' : '浅色',
    '请用户在「系统设置 → 外观」里选「浅色」（选了「自动」时也改成「浅色」），录完再改回'
  )
  const scr = await mainScreen()
  add(
    scr.w >= stage.w && scr.h - scr.top >= stage.h,
    '主显示器',
    `${scr.w}×${scr.h} 点，菜单栏 ${scr.top} 点，缩放 ${scr.scale} 倍；录制窗口 ${stage.w}×${stage.h} 点`,
    '主显示器的可用区域放不下录制窗口。请用户把分辨率调高，或换一台显示器作为主显示器'
  )
  if (ffmpeg)
    try {
      screenDevice(ffmpeg)
    } catch (e) {
      add(false, 'ffmpeg 屏幕采集', e.message, '换一个带 avfoundation 支持的 ffmpeg（Homebrew 的 ffmpeg 自带）')
    }
}

const FINDER_FIND = `
function run(argv) {
  const [win, text] = argv
  const p = Application('System Events').processes.byName('Finder')
  const w = p.windows.byName(win)
  const hit = []
  const walk = (el, d) => {
    if (d > 12 || hit.length) return
    let kids = []
    try { kids = el.uiElements() } catch (e) { return }
    for (const k of kids) {
      let n = '', v = ''
      try { n = k.name() || '' } catch (e) {}
      try { v = String(k.value() || '') } catch (e) {}
      if (n === text || v === text) { const [x, y] = k.position(); const [ww, hh] = k.size(); hit.push([x, y, ww, hh].join(' ')); return }
      walk(k, d + 1)
    }
  }
  walk(w, 0)
  return hit[0] || ''
}`

export const finder = {
  /** 打开目录并把 Finder 窗口放到录制区域里 */
  async open(dir, bounds) {
    execFileSync('open', [dir])
    const name = path.basename(dir)
    for (let i = 0; i < 40; i++) {
      try {
        osa([
          '-e',
          `tell application "System Events" to tell process "Finder" to tell window ${quote(name)}
  set position to {${bounds.x}, ${bounds.y}}
  set size to {${bounds.w}, ${bounds.h}}
end tell`
        ])
        osa(['-e', 'tell application "System Events" to set frontmost of process "Finder" to true'])
        // 图标视图里解压出的文件夹会叠在压缩包图标上，按 Cmd+2 换成列表视图逐行排开。
        // 不用 tell application "Finder"：那要另外的「自动化」权限，没授权时会一直等系统弹窗
        await sleep(300)
        input.key(2, 'mod')
        await sleep(400)
        return name
      } catch {
        await sleep(250)
      }
    }
    throw new Error(`Finder 没有打开目录 ${dir}`)
  },
  /** 窗口里文件或文件夹的中心点。先按列表视图的结构直接查（约 0.2 秒），查不到再遍历整个窗口（数秒） */
  find(win, item) {
    let r = ''
    try {
      r = osa([
        '-e',
        `tell application "System Events" to tell process "Finder" to tell window ${quote(win)}
  set c to UI element 1 of (first row of outline 1 of scroll area 1 of splitter group 1 of splitter group 1 whose value of text field 1 of UI element 1 is ${quote(item)})
  set {x, y} to position of c
  set {w, h} to size of c
  return (x as string) & " " & (y as string) & " " & (w as string) & " " & (h as string)
end tell`
      ])
    } catch {}
    if (!r) r = jxa(FINDER_FIND, win, item)
    if (!r) return null
    const [x, y, w, h] = r.split(' ').map(Number)
    return { x: x + w / 2, y: y + h / 2 }
  },
  close(win) {
    try {
      osa([
        '-e',
        `tell application "System Events" to tell process "Finder" to click (first button of window ${quote(win)} whose subrole is "AXCloseButton")`
      ])
    } catch {}
  }
}
