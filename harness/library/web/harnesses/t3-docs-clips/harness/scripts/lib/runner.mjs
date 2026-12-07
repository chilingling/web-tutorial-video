// 执行分镜：逐步操作页面并写时间线。两种录制方式（setup.capture）：
// - page（默认）：无头 Chromium，逐个页面录像。不依赖屏幕、系统鼠标和系统权限，锁屏时也能运行，Windows 与 macOS 行为一致。
//   画面里的光标由后期合成统一绘制：这里真实移动鼠标（触发悬停效果），并把每段移动写进时间线。
// - desktop（macOS、Windows）：本机 Chrome 加整屏录像，鼠标是系统鼠标，能录到浏览器工具栏和系统文件夹对话框。见 desktop.mjs
import fs from 'node:fs'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { loadCredentials, loadPlaywright, profileDir, sleep, tvCmd } from './env.mjs'
import { SECRET_REF, recordLogin, redact, registerSecret, replacementFor } from './secrets.mjs'
import { productOf } from './product.mjs'
import { STAGE, ScreenRecorder, platform as desk, supported as deskSupported } from './desktop.mjs'
import { describeTarget, listCandidates, listControls, resolveTarget } from './targets.mjs'
import { MARK_LEAD_MS } from './marks.mjs'

/** 字幕至少停留的时间：每秒 6 字，最少 1.6 秒 */
const captionDwell = (text) => Math.max(1600, (text.length / 6) * 1000)

/** 收尾用：超时后不再等待，继续执行后面的清理 */
const withTimeout = (p, ms) => Promise.race([p.catch(() => {}), sleep(ms)])

/** 桌面录制用：记录页面收到的真实 mousemove 里屏幕坐标与页面坐标的差，用来把页面坐标换算成屏幕坐标 */
const PROBE = () => {
  if (window.__tvProbe) return
  window.__tvProbe = true
  addEventListener(
    'mousemove',
    (e) => (window.__tvOff = [e.screenX - e.clientX, e.screenY - e.clientY, Date.now()]),
    true
  )
}
/** 录制用的浏览器配置：关掉翻译（地址栏输入英文网址时 --disable-features=Translate 拦不住翻译气泡）和密码管理（不弹「保存密码」，也不把密码存进配置） */
const PREFERENCES = {
  translate: { enabled: false },
  credentials_enable_service: false,
  profile: { password_manager_enabled: false }
}
const PROFILE_PREFIX = 'tutorial-video-profile-'

/** 清理之前异常退出时留下的临时浏览器配置（里面有登录状态）：超过 6 小时的才删，避免删掉另一个正在录制的 */
function sweepStaleProfiles() {
  const tmp = os.tmpdir()
  for (const name of fs.readdirSync(tmp)) {
    if (!name.startsWith(PROFILE_PREFIX)) continue
    const dir = path.join(tmp, name)
    try {
      if (Date.now() - fs.statSync(dir).mtimeMs > 6 * 3600_000)
        fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3, retryDelay: 300 })
    } catch {}
  }
}

/** 注册页的用户名规则：3–20 个字符，字母开头，只含字母、数字和下划线 */
const ACCOUNT_RULE = /^[a-zA-Z][a-zA-Z0-9_]{2,19}$/

/** 凭证模板里的 {stamp}：月日时分秒 + 3 位随机字母数字，例如 1202193045k7q */
function accountStamp() {
  const d = new Date()
  const p = (n) => String(n).padStart(2, '0')
  const rnd = Array.from({ length: 3 }, () => 'abcdefghijkmnpqrstuvwxyz23456789'[Math.floor(Math.random() * 32)]).join(
    ''
  )
  return `${p(d.getMonth() + 1)}${p(d.getDate())}${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}${rnd}`
}

/** 光标移动时长：随距离变化 */
const moveMs = (dist) => Math.min(900, Math.max(320, 260 + dist * 0.9))

/** 两段文字共有的相邻字对数，用来找与字幕引用最接近的界面文字 */
function similarity(a, b) {
  const pairs = (s) => new Set([...s].slice(0, -1).map((c, i) => c + s[i + 1]))
  const pa = pairs(a)
  let n = 0
  for (const p of pairs(b)) if (pa.has(p)) n++
  return n
}

async function freePort() {
  const srv = net.createServer()
  await new Promise((r) => srv.listen(0, '127.0.0.1', r))
  const { port } = srv.address()
  await new Promise((r) => srv.close(r))
  return port
}

/**
 * 目标所在的弹窗或浮层的边框（视口坐标）：向上找（跨过 shadow DOM）第一个对话框、没有铺满视口的 fixed 元素，
 * 或铺满视口的 fixed 遮罩层下面的那一层（居中弹窗常见的结构）。边框要包含目标，否则不算。
 * 合成时推近框按它取景，推近弹窗边上的按钮时不切掉半个弹窗。找不到时为 undefined
 */
async function frameBox(loc) {
  const r = await loc
    .evaluate((el) => {
      const t = el.getBoundingClientRect()
      const rect = (n) => {
        const b = n.getBoundingClientRect()
        const ok =
          b.width > 0 &&
          b.height > 0 &&
          b.left <= t.left + 1 &&
          b.top <= t.top + 1 &&
          b.right >= t.right - 1 &&
          b.bottom >= t.bottom - 1
        return ok ? { x: b.x, y: b.y, width: b.width, height: b.height } : null
      }
      const small = (b) => b.width < innerWidth * 0.95 || b.height < innerHeight * 0.95
      let prev = null
      for (let n = el.parentElement ?? el.getRootNode().host; n; n = n.parentElement ?? n.getRootNode().host) {
        const b = n.getBoundingClientRect()
        const dialog =
          n.tagName === 'DIALOG' || n.getAttribute('role') === 'dialog' || n.getAttribute('aria-modal') === 'true'
        const fixed = getComputedStyle(n).position === 'fixed'
        if ((dialog || fixed) && small(b)) return rect(n)
        if (fixed) return prev && small(prev.getBoundingClientRect()) ? rect(prev) : null
        prev = n
      }
      return null
    })
    .catch(() => null)
  return r ?? undefined
}

export class Runner {
  constructor(spec, runDir, opts = {}) {
    this.spec = spec
    this.runDir = runDir
    // 产品适配层（products/<产品>/adapter.mjs）：产品专用的动作和启动配置
    this.product = productOf(spec)
    for (const [k, f] of Object.entries(this.product.methods)) this[k] = f
    this.opts = opts
    this.events = []
    this.videos = []
    this.pages = {}
    this.active = 'host'
    this.cursor = { page: 'host', x: 200, y: 200 }
    this.captionShownAt = 0
    this.captionText = ''
    this.answers = []
    this.labelChecks = []
    this.scrollChecks = []
    this.typeChecks = []
    this.clickedTexts = []
    this.desktop = spec.setup.capture === 'desktop'
    this.offsets = {}
    this.stamps = {}
    /** 本次 run 用凭证模板生成的账号：{ name, account, email }。值只写进用户目录的 created-accounts.txt */
    this.createdAccounts = []
    this.logFile = path.join(runDir, 'run.log')
    fs.writeFileSync(this.logFile, '')
    fs.mkdirSync(path.join(runDir, 'video'), { recursive: true })
    fs.mkdirSync(path.join(runDir, 'shots'), { recursive: true })
  }

  /** 运行过程中逐行输出，同时写进 run.log，进程挂起时也能看到进度 */
  progress(line) {
    console.log(line)
    fs.appendFileSync(this.logFile, redact(line) + '\n')
  }

  log(type, data = {}) {
    const e = { type, t: Date.now(), ...data }
    this.events.push(e)
    return e
  }

  /**
   * 凭证引用 "<名字>.<字段>" → 凭证文件里的值，并登记脱敏。值含 {stamp} 时按凭证名生成一次，本次 run 内不变。
   * 执行模型只写引用名，值只在这里读出来
   */
  secretValue(ref) {
    const [, name, field] = SECRET_REF.exec(ref) ?? []
    this.creds ??= loadCredentials()
    if (!this.creds.ok)
      throw new Error(
        `读取凭证失败：${this.creds.error}。停下请用户准备凭证文件（格式见 references/storyboard.md §凭证），不要自己创建或读取它`
      )
    let v = this.creds.data[name]?.[field]
    if (typeof v !== 'string' || !v)
      throw new Error(`凭证文件里没有 ${ref}。停下请用户在凭证文件里补上，不要自己创建或读取它`)
    if (v.includes('{stamp}')) {
      this.stamps[name] ??= accountStamp()
      v = v.replaceAll('{stamp}', this.stamps[name])
      if (field === 'account' && !ACCOUNT_RULE.test(v))
        throw new Error(
          `${ref} 的模板展开后不符合注册页的用户名规则（3–20 个字符、字母开头、只含字母数字下划线）。请用户缩短凭证文件里的模板，{stamp} 占 13 个字符`
        )
      if (!this.createdAccounts.some((a) => a.name === name)) this.createdAccounts.push({ name })
    }
    registerSecret(v, replacementFor(ref))
    return v
  }

  /** 生成型凭证（注册用）在本次 run 里展开后的账号和邮箱 */
  generatedAccount(name) {
    const entry = this.creds?.data[name] ?? {}
    const expand = (v) => (typeof v === 'string' ? v.replaceAll('{stamp}', this.stamps[name]) : '')
    return { account: expand(entry.account), email: expand(entry.email) }
  }

  /** Ctrl+C 或被结束时也删掉临时浏览器配置：里面有登录状态 */
  watchSignals() {
    const onSignal = async (sig) => {
      try {
        await withTimeout(this.context?.close() ?? Promise.resolve(), 5000)
      } finally {
        if (this.profile) fs.rmSync(this.profile, { recursive: true, force: true, maxRetries: 3, retryDelay: 200 })
        process.exit(sig === 'SIGINT' ? 130 : 143)
      }
    }
    for (const sig of ['SIGINT', 'SIGTERM']) process.once(sig, () => onSignal(sig))
    // Playwright 默认也处理 SIGINT，关掉浏览器后直接 process.exit，上面的删除来不及执行；exit 事件里同步再删一次
    process.once('exit', () => {
      if (this.profile) fs.rmSync(this.profile, { recursive: true, force: true })
    })
  }

  async launch() {
    sweepStaleProfiles()
    this.watchSignals()
    const { chromium } = loadPlaywright()
    this.chromium = chromium
    const { setup } = this.spec
    this.product.prepare(this)
    this.port = await freePort()
    if (this.desktop) return this.launchDesktop()
    // 录制用临时浏览器配置。setup.profile 指定时从 login 保存的已登录配置复制一份，录制不改动原配置
    let profile
    if (this.opts.profileDir) profile = this.opts.profileDir
    else {
      profile = fs.mkdtempSync(path.join(os.tmpdir(), PROFILE_PREFIX))
      this.profile = profile
      if (!setup.profile) {
        fs.mkdirSync(path.join(profile, 'Default'))
        fs.writeFileSync(path.join(profile, 'Default', 'Preferences'), JSON.stringify(PREFERENCES))
      } else {
        const src = profileDir(setup.profile)
        if (!fs.existsSync(src))
          throw new Error(
            `没有名为 "${setup.profile}" 的已登录配置。先请用户运行：${tvCmd('login', '<分镜>')}，在打开的浏览器里登录`
          )
        fs.cpSync(src, profile, { recursive: true, filter: (f) => !/Singleton|lockfile|LOCK$/.test(path.basename(f)) })
      }
    }
    const args = [
      '--force-device-scale-factor=2',
      `--window-size=${setup.window.width},${setup.window.height}`,
      `--remote-debugging-port=${this.port}`,
      '--lang=zh-CN',
      '--no-first-run',
      '--no-default-browser-check',
      '--enable-unsafe-extension-debugging'
    ]
    args.push(...this.product.launchArgs(this))
    this.context = await chromium.launchPersistentContext(profile, {
      channel: 'chromium',
      headless: !this.opts.headed,
      viewport: null,
      locale: 'zh-CN',
      ignoreDefaultArgs: [
        '--enable-automation',
        '--disable-extensions',
        '--disable-component-extensions-with-background-pages'
      ],
      args
    })
    this.cdp = await chromium.connectOverCDP(`http://127.0.0.1:${this.port}`)
    const host = this.context.pages()[0] ?? (await this.context.newPage())
    // AI 执行任务时可能新开标签页（browser_open_tab）。只在 ask 期间接管，其他动作自己管理新页面
    this.tabSeq = 0
    this.context.on('page', (p) => this.adoptTab(p).catch(() => {}))
    await this.product.afterLaunch(this)
    // setup（含 setup.login）完成后才开始录像，视频第一帧就是准备好的状态
    await this.attach('host', host)
    await host.bringToFront()
  }

  /** 本机 Chrome 放在主显示器中间，录制区域就是浏览器窗口；准备好画面后才开始录像 */
  async launchDesktop() {
    if (!deskSupported) throw new Error(`"capture": "desktop" 只支持 macOS 和 Windows（当前是 ${process.platform}）`)
    await desk.start()
    const scr = await desk.mainScreen()
    if (scr.w < STAGE.w || scr.h - scr.top < STAGE.h)
      throw new Error(`主显示器可用区域 ${scr.w}×${scr.h - scr.top} 点，放不下 ${STAGE.w}×${STAGE.h} 的录制窗口`)
    this.stage = {
      x: Math.round((scr.w - STAGE.w) / 2),
      y: Math.round(scr.top + (scr.h - scr.top - STAGE.h) / 2),
      ...STAGE
    }
    this.scale = scr.scale
    const work = path.join(this.runDir, 'desktop')
    fs.mkdirSync(work, { recursive: true })
    const profile = fs.mkdtempSync(path.join(os.tmpdir(), PROFILE_PREFIX))
    this.profile = profile
    fs.mkdirSync(path.join(profile, 'Default'))
    fs.writeFileSync(path.join(profile, 'Default', 'Preferences'), JSON.stringify(PREFERENCES))
    const launch = desk.chromeLaunch(work)
    this.context = await this.chromium.launchPersistentContext(profile, {
      executablePath: launch.executablePath,
      headless: false,
      viewport: null,
      locale: 'zh-CN',
      // --no-sandbox 会让 Chrome 顶部出现「不受支持的命令行标记」提示条
      ignoreDefaultArgs: [
        '--enable-automation',
        '--disable-extensions',
        '--disable-component-extensions-with-background-pages',
        '--no-sandbox'
      ],
      args: [
        `--remote-debugging-port=${this.port}`,
        `--window-position=${this.stage.x},${this.stage.y}`,
        `--window-size=${STAGE.w},${STAGE.h}`,
        '--no-first-run',
        '--no-default-browser-check',
        '--disable-features=Translate',
        '--enable-unsafe-extension-debugging',
        ...launch.args
      ]
    })
    await sleep(500)
    // 包装脚本传给 Chrome 的 "(zh-CN)" 也被当成网址打开，关掉这个错误页
    for (const p of this.context.pages()) if (p.url().startsWith('chrome-error://')) await p.close()
    const host = this.context.pages()[0] ?? (await this.context.newPage())
    const c = await this.context.newCDPSession(host)
    const { windowId } = await c.send('Browser.getWindowForTarget')
    await c.send('Browser.setWindowBounds', { windowId, bounds: { windowState: 'normal' } })
    this.pid = await desk.chromePid(profile)
    // 窗口边界比可见边框大时（Windows 的不可见缩放边框），按差值放大边界，让可见部分正好是录制区域
    const [il, it, ir, ib] = await desk.windowInsets(this.pid)
    await c.send('Browser.setWindowBounds', {
      windowId,
      bounds: { left: this.stage.x - il, top: this.stage.y - it, width: STAGE.w + il + ir, height: STAGE.h + it + ib }
    })
    await c.detach()
    this.cdp = await this.chromium.connectOverCDP(`http://127.0.0.1:${this.port}`)
    await this.attach('host', host)
    this.tabSeq = 0
    this.context.on('page', (p) => this.adoptTab(p).catch(() => {}))
    await this.product.afterLaunch(this)
    await desk.app.front(this.pid)
    // 系统光标会录进画面，起始位置沿用上一次运行或用户留下的位置，可能正停在链接上。
    // 放到标签栏右侧的空白处：启动时只有一个标签页，这里没有悬停效果
    await desk.input.jump(this.stage.x + Math.round(this.stage.w * 0.62), this.stage.y + 16)
    await sleep(800)
    this.recorder = new ScreenRecorder(path.join(this.runDir, 'video', 'screen.mp4'), this.stage, this.scale)
    await this.recorder.start()
    this.videos.push({ page: 'screen', file: 'video/screen.mp4' })
  }

  /** 页面坐标与屏幕坐标（点）的差。先按窗口位置估计，系统鼠标移进页面后按 mousemove 校准 */
  async estimateOffset(name) {
    const page = this.page(name)
    const [sx, sy, ow, oh, iw, ih] = await page.evaluate(() => [
      screenX,
      screenY,
      outerWidth,
      outerHeight,
      innerWidth,
      innerHeight
    ])
    if (name === this.product.dock) {
      const st = this.stage
      return [st.x + st.w - iw - 8, st.y + st.h - ih - 8]
    }
    return [sx + (ow - iw), sy + (oh - ih)]
  }

  /** 登记页面并开始录制。size 按当前视口的 2 倍；视口变小时画面停在左上角，合成时按记录的视口裁剪 */
  async attach(name, page) {
    this.pages[name] = page
    if (this.desktop) {
      page.on('framenavigated', (fr) => {
        if (fr !== page.mainFrame()) return
        this.log('url', { page: name, url: fr.url() })
        if (this.inAsk && (name === 'host' || name.startsWith('tab'))) this.setActive(name)
      })
      this.log('url', { page: name, url: page.url() })
      return
    }
    await page
      .addStyleTag({ content: '::-webkit-scrollbar{display:none!important}*{scrollbar-width:none!important}' })
      .catch(() => {})
    page.on('load', () => page.addStyleTag({ content: '::-webkit-scrollbar{display:none!important}' }).catch(() => {}))
    const [w, h] = await page.evaluate(() => [innerWidth, innerHeight])
    const file = path.join(this.runDir, 'video', `${name}-${this.videos.length}.webm`)
    const video = {
      page: name,
      file: path.relative(this.runDir, file),
      firstFrame: null,
      viewports: [],
      size: { w, h }
    }
    this.videos.push(video)
    let last = ''
    await page.screencast.start({
      path: file,
      size: { width: w * 2, height: h * 2 },
      fps: 30,
      onFrame: (f) => {
        video.firstFrame ??= f.timestamp
        const key = `${f.viewportWidth}x${f.viewportHeight}`
        if (key !== last) {
          video.viewports.push([f.timestamp, f.viewportWidth, f.viewportHeight])
          last = key
        }
      }
    })
    page.on('framenavigated', (fr) => {
      if (fr !== page.mainFrame()) return
      this.log('url', { page: name, url: fr.url() })
      // AI 在哪个标签页里跳转，画面就切到哪个标签页。headless 下 AI 新开的标签页不一定是浏览器的激活标签页
      if (this.inAsk && (name === 'host' || name.startsWith('tab'))) this.setActive(name)
    })
    this.log('url', { page: name, url: page.url() })
  }

  async adoptTab(page) {
    if (!this.inAsk) return
    await page.waitForLoadState('domcontentloaded', { timeout: 15_000 }).catch(() => {})
    if (!/^https?:/.test(page.url())) return
    const name = `tab${++this.tabSeq}`
    await this.attach(name, page)
    this.setActive(name)
  }

  setActive(name) {
    if (this.active === name) return
    this.active = name
    this.log('active', { page: name })
  }

  page(name = this.active) {
    const p = this.pages[name]
    if (!p) throw new Error(`页面 "${name}" 还没打开`)
    return p
  }

  async bring(name) {
    if (this.desktop && this.finderFront) {
      await desk.app.front(this.pid)
      this.finderFront = false
      await sleep(500)
    }
    if (name !== this.product.dock && name !== this.active) {
      await this.page(name).bringToFront()
      this.setActive(name)
      await sleep(300)
    }
  }

  /** 光标缓动移动到页面内坐标；真实派发 mousemove，时长随距离变化 */
  async moveTo(pageName, x, y) {
    if (this.desktop) return this.moveToDesktop(pageName, x, y)
    const page = this.page(pageName)
    const from = this.cursor.page === pageName ? this.cursor : { x: x - 120, y: y + 80 }
    const dist = Math.hypot(x - from.x, y - from.y)
    const ms = moveMs(dist)
    const start = Date.now()
    const steps = Math.max(2, Math.round(ms / 16))
    for (let i = 1; i <= steps; i++) {
      const k = i / steps
      const e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2
      await page.mouse.move(from.x + (x - from.x) * e, from.y + (y - from.y) * e)
      await sleep(Math.max(0, start + (ms * i) / steps - Date.now()))
    }
    this.log('move', { page: pageName, x, y, start, end: Date.now() })
    this.cursor = { page: pageName, x, y }
  }

  /** 系统鼠标移到页面坐标处。移动后读页面记录的真实 mousemove，估计有偏差时校准并补一小段移动 */
  async moveToDesktop(pageName, x, y) {
    const page = this.page(pageName)
    await page.evaluate(PROBE).catch(() => {})
    const off = this.offsets[pageName] ?? (await this.estimateOffset(pageName))
    let [sx, sy] = [x + off[0], y + off[1]]
    const [fx, fy] = await desk.input.where()
    const start = Date.now()
    await desk.input.glide(sx, sy, moveMs(Math.hypot(sx - fx, sy - fy)))
    await sleep(60)
    const got = await page.evaluate(() => window.__tvOff).catch(() => null)
    if (got && got[2] >= start) {
      this.offsets[pageName] = [got[0], got[1]]
      if (Math.abs(got[0] - off[0]) > 1.5 || Math.abs(got[1] - off[1]) > 1.5) {
        ;[sx, sy] = [x + got[0], y + got[1]]
        await desk.input.glide(sx, sy, 160)
      }
    }
    // Playwright 的鼠标位置也放到这里：滚轮事件按它的位置派发
    await page.mouse.move(x, y).catch(() => {})
    this.log('move', { page: pageName, x, y, sx, sy, start, end: Date.now() })
    this.cursor = { page: pageName, x, y, sx, sy }
  }

  /** 页面里的矩形换算成屏幕坐标（点），合成时画高亮框用 */
  screenBox(pageName, box) {
    const off = this.offsets[pageName]
    return off ? { x: box.x + off[0], y: box.y + off[1], width: box.width, height: box.height } : undefined
  }

  /** 桌面模式打开网页：点击地址栏，逐字输入网址，回车后等页面加载完。返回回车的时刻 */
  async typeUrlDesktop(name, url) {
    const page = this.page(name)
    let at
    try {
      at = await desk.app.omnibox(this.pid)
    } catch {
      throw new Error(
        '找不到 Chrome 的地址栏（工具栏的界面结构可能随 Chrome 版本变化）。这是录制脚本的问题，停下把这段输出报告给用户'
      )
    }
    await this.clickScreen(at.x, at.y)
    await desk.app.typeUrl(this.pid, url)
    await sleep(400)
    const before = page.url()
    const entered = Date.now()
    await desk.input.key('enter')
    for (let i = 0; i < 60 && page.url() === before; i++) await sleep(100)
    try {
      await page.waitForLoadState('load', { timeout: 45_000 })
    } catch {
      await page.waitForLoadState('domcontentloaded', { timeout: 15_000 })
    }
    return entered
  }

  /** 桌面模式新开标签页：按 Cmd+T（Windows 上 Ctrl+T），接管新出现的页面 */
  async newTabDesktop(name) {
    await this.bring(this.active)
    const next = this.context.waitForEvent('page', { timeout: 10_000 })
    await desk.input.key('t', 'mod')
    const page = await next
    await page.waitForLoadState('domcontentloaded', { timeout: 15_000 }).catch(() => {})
    await this.attach(name, page)
    this.setActive(name)
    await sleep(600)
  }

  /** 系统界面上的点击（Finder、文件夹对话框）：只有屏幕坐标 */
  async clickScreen(sx, sy, { dbl = false } = {}) {
    const [fx, fy] = await desk.input.where()
    const start = Date.now()
    await desk.input.glide(sx, sy, moveMs(Math.hypot(sx - fx, sy - fy)))
    this.log('move', { page: 'screen', sx, sy, start, end: Date.now() })
    await sleep(350)
    this.log('click', { page: 'screen', sx, sy })
    if (dbl) await desk.input.dbl(sx, sy)
    else await desk.input.click(sx, sy)
    await sleep(500)
  }

  async point(target) {
    const pageName = target.page ?? this.active
    await this.bring(pageName)
    const loc = await resolveTarget(this.page(pageName), target)
    await loc.scrollIntoViewIfNeeded({ timeout: 5000 }).catch(() => {})
    const box = await loc.boundingBox()
    if (!box) throw new Error(`目标没有可见区域：${describeTarget(target)}`)
    const x = box.x + box.width / 2
    const y = box.y + box.height / 2
    await this.moveTo(pageName, x, y)
    return { loc, pageName, x, y, box }
  }

  /** mark 为真时，光标到达后先记 mark 事件并停 MARK_LEAD_MS，合成时在这段时间画标注 */
  async click(target, { mark = false } = {}) {
    const { loc, pageName, x, y, box } = await this.point(target)
    if (mark) await this.markHold(pageName, box)
    await sleep(380)
    // 菜单项点击后会收起：记下点击时看到的文字，字幕引用检查把它算作画面上出现过。
    // 取不到文字时要等满超时，所以放在记录点击时刻之前
    this.clickedTexts.push((await loc.innerText({ timeout: 1000 }).catch(() => '')).trim())
    const extra = this.desktop
      ? { sx: this.cursor.sx, sy: this.cursor.sy, sbox: this.screenBox(pageName, box) }
      : { cbox: await frameBox(loc) }
    this.log('click', { page: pageName, x, y, box, ...extra })
    if (this.desktop) await desk.input.click(this.cursor.sx, this.cursor.sy)
    else await loc.click({ timeout: 5000 })
    await sleep(650)
    if (this.desktop) await this.leaveLink(pageName, x, y, box)
  }

  async markHold(pageName, box) {
    this.log('mark', { page: pageName, box, ...(this.desktop ? { sbox: this.screenBox(pageName, box) } : {}) })
    await sleep(MARK_LEAD_MS)
  }

  /** 桌面录制：光标停在链接上时，Chrome 在窗口左下角显示链接地址并录进画面。点击后把光标移到元素旁边不是链接的地方 */
  async leaveLink(pageName, x, y, box) {
    const page = this.page(pageName)
    const spots = await page
      .evaluate(
        ([x, y, b]) => {
          const link = (px, py) => !!document.elementFromPoint(px, py)?.closest('a[href]')
          if (!link(x, y)) return []
          return [
            [b.x + b.width + 24, y],
            [b.x - 24, y],
            [x, b.y + b.height + 24]
          ].filter(([px, py]) => px >= 0 && px < innerWidth && py >= 0 && py < innerHeight && !link(px, py))
        },
        [x, y, box]
      )
      .catch(() => [])
    if (spots.length) await this.moveTo(pageName, ...spots[0])
  }

  /** 当前字幕还没停留够时等待；切换字幕和进入下一章之前调用 */
  async holdCaption() {
    const need = captionDwell(this.captionText)
    const elapsed = Date.now() - this.captionShownAt
    if (this.captionText && elapsed < need) await sleep(need - elapsed)
  }

  /** 停留步骤的字幕引用了界面文字时，把光标移到这段文字的右侧，引导观众看向它 */
  async pointAtQuote(say) {
    const q = /「([^」]+)」/.exec(say ?? '')?.[1]
    if (!q) return
    const page = this.page(this.active)
    const loc = page.getByText(q, { exact: false }).filter({ visible: true }).first()
    const box = await loc.boundingBox({ timeout: 1000 }).catch(() => null)
    if (!box) return
    await this.moveTo(
      this.active,
      Math.min(box.x + box.width + 14, page.viewportSize()?.width ?? 1e9),
      box.y + box.height / 2
    )
  }

  /** 上一条字幕还要停留较久时，先把光标移向下一步的目标，避免画面静止 */
  async approach(step) {
    const t = step.target
    if (!t || !['click', 'hover', 'type'].includes(step.do)) return
    if ((t.page ?? this.active) !== this.active) return
    if (captionDwell(this.captionText) - (Date.now() - this.captionShownAt) < 700) return
    await this.point(t).catch(() => {})
  }

  async showCaption(text) {
    await this.holdCaption()
    this.captionText = text
    this.captionShownAt = Date.now()
    this.log('caption', { text })
  }

  /** 字幕里「」引用的界面文字必须出现在当前画面中（宿主页、当前页或侧边栏） */
  async checkQuotedLabels(step) {
    const quotes = [...(step.say ?? '').matchAll(/「([^」]+)」/g)].map((m) => m[1])
    for (const q of quotes) {
      const dock = this.product.dock
      const names = [...new Set([this.active, this.pages[dock] ? dock : null].filter(Boolean))]
      // 只算可见的元素：收起的菜单、折叠的面板仍在 DOM 里，不算出现在画面上
      let found = this.clickedTexts.some((t) => t.includes(q))
      for (const n of names) {
        const c = await this.page(n)
          .getByText(q, { exact: false })
          .filter({ visible: true })
          .count()
          .catch(() => 0)
        if (c > 0) found = true
      }
      const check = { step: step.id, label: q, found }
      if (!found) {
        const seen = (await Promise.all(names.map((n) => this.visibleText(n)))).flat()
        check.nearby = [...new Set(seen.filter((t) => t.length <= 40))]
          .map((t) => [t, similarity(q, t)])
          .filter(([, n]) => n >= Math.max(2, (q.length - 1) * 0.4))
          .sort((a, b) => b[1] - a[1])
          .slice(0, 3)
          .map(([t]) => t)
      }
      this.labelChecks.push(check)
    }
  }

  async exec(step) {
    const s = step
    switch (s.do) {
      case 'open': {
        const name = s.page ?? 'host'
        if (this.desktop) {
          if (!this.pages[name]) await this.newTabDesktop(name)
          else await this.bring(name)
          const entered = await this.typeUrlDesktop(name, s.url)
          const page = this.page(name)
          if (page.url().startsWith('chrome-error://'))
            throw new Error(`打开 ${s.url} 失败：浏览器显示错误页。检查网络、代理或证书`)
          // 输入网址时字幕已经显示了一段时间，加载完后多留一会儿，观众才看得清打开的页面
          await sleep(1500)
          // 加载期间画面多是空白或半截页面：剪掉，保留加载完成后 1.5 秒
          if (Date.now() - entered > 2500) {
            const loaded = Date.now() - 1500
            this.log('cut', { start: entered, end: loaded, reason: 'load' })
            this.captionShownAt += loaded - entered
          }
          if (s.menu) await this.click({ page: 'options', text: s.menu })
          break
        }
        if (!this.pages[name]) await this.attach(name, await this.context.newPage())
        const page = this.page(name)
        const background = name !== this.active
        const start = Date.now()
        // 不在前台的页面先在后台加载完再切过去：加载期间画面停在上一页，成片里剪掉这段，字幕在切换时才出现。
        // 在前台加载时等待段按加速处理。
        let resp
        try {
          resp = await page.goto(s.url, { waitUntil: 'load', timeout: 45_000 })
        } catch (e) {
          if (!/Timeout/i.test(e.message))
            throw new Error(
              `打开 ${s.url} 失败：${e.message.split('\n')[0]}。检查网址是否正确、本机能否访问（网络、代理、证书）`
            )
          await page.waitForLoadState('domcontentloaded', { timeout: 15_000 })
        }
        if (page.url().startsWith('chrome-error://'))
          throw new Error(`打开 ${s.url} 失败：浏览器显示错误页。检查网络、代理或证书`)
        if (resp && resp.status() >= 400)
          throw new Error(`打开 ${s.url} 返回 HTTP ${resp.status()}：换一个公开可访问的网址`)
        await sleep(800)
        if (background) {
          this.log('cut', { start, end: Date.now() })
          // 上一条字幕读完之前停在上一页；切到新页面的同时换字幕
          await this.holdCaption()
          await this.bring(name)
          if (s.say) await this.showCaption(s.say)
        } else if (Date.now() - start > 1000) {
          // 加载期间画面多是空白或半截页面，加速播放也是白屏：剪掉（合成时保留开头 0.2 秒），保留加载完成后 0.8 秒
          const loaded = Date.now() - 800
          this.log('cut', { start, end: loaded, reason: 'load' })
          this.captionShownAt += loaded - start
        }
        await sleep(700)
        break
      }
      case 'click':
        return this.click(s.target, { mark: !!s.mark })
      case 'hover': {
        const { loc, pageName, box } = await this.point(s.target)
        this.log('focus', { page: pageName, box, ...(this.desktop ? { sbox: this.screenBox(pageName, box) } : {}) })
        if (s.mark) await this.markHold(pageName, box)
        if (!this.desktop) await loc.hover({ timeout: 5000 })
        await sleep(700)
        break
      }
      case 'type': {
        const text = s.secret ? this.secretValue(s.secret) : s.text
        await this.click(s.target, { mark: !!s.mark })
        const page = this.page(s.target.page ?? this.active)
        // 输入框原来就有文字（预填的模板、上次的值）而没写 clear 时，新文字会接在后面，run 给 WARN。
        // 下拉框的 value 是当前选项，type 不能改变它，单独报
        if (!s.clear && !s.secret) {
          const before = await page
            .evaluate(() => {
              let a = document.activeElement
              while (a?.shadowRoot?.activeElement) a = a.shadowRoot.activeElement
              if (!a) return { text: '', tag: '' }
              return {
                text: 'value' in a && typeof a.value === 'string' ? a.value : a.isContentEditable ? a.innerText : '',
                tag: a.tagName
              }
            })
            .catch(() => ({ text: '', tag: '' }))
          if (before.text.trim())
            this.typeChecks.push({ step: s.id, before: before.text.trim().slice(0, 40), tag: before.tag })
        }
        if (s.clear) {
          await page.keyboard.press(process.platform === 'darwin' ? 'Meta+A' : 'Control+A')
          await page.keyboard.press('Backspace')
        }
        if (s.secret) {
          // 记下写入过凭证的输入框：采集可见文字时不收它的值（点了「显示密码」也一样）
          await page
            .evaluate(() => {
              let a = document.activeElement
              while (a?.shadowRoot?.activeElement) a = a.shadowRoot.activeElement
              if (a) (window.__tvSecretInputs ??= new WeakSet()).add(a)
            })
            .catch(() => {})
          // 人工审核用：成片里哪些步骤输入了凭证。只记引用名
          this.log('secret', { step: s.id, ref: s.secret })
          const [, name, field] = SECRET_REF.exec(s.secret)
          if (field === 'password' && !this.stamps[name]) recordLogin(name)
        }
        await page.keyboard.type(text, { delay: text.length > 40 ? 25 : 70 })
        if (s.enter) await page.keyboard.press('Enter')
        await sleep(600)
        break
      }
      case 'press':
        await this.page(s.page ?? this.active).keyboard.press(s.key)
        await sleep(500)
        break
      case 'wait': {
        const start = Date.now()
        const page = this.page(s.page ?? s.target?.page ?? this.active)
        const timeout = s.timeout ?? 30_000
        if (s.ms !== undefined) await sleep(s.ms)
        else if (s.target) {
          const loc = await resolveTarget(page, s.target, { wait: false })
          await loc.waitFor({ state: s.gone ? 'hidden' : 'visible', timeout })
          if (!s.gone) await this.logFocus(s.target.page ?? s.page ?? this.active, loc)
        } else
          await page
            .getByText(s.text)
            .first()
            .waitFor({ state: s.gone ? 'hidden' : 'visible', timeout })
        if (Date.now() - start > 3000 || s.speed)
          this.log('speed', { start, end: Date.now(), factor: s.speed ?? 'auto', reason: 'wait' })
        break
      }
      case 'scroll': {
        const name = s.page ?? s.target?.page ?? this.active
        const page = this.page(name)
        // 页面和所有可滚动容器（包括 shadow DOM 里的，例如插件弹窗）的滚动量之和；前后相同说明画面没有动
        const pos = () =>
          page.evaluate(() => {
            let sum = scrollY
            const visit = (root) => {
              for (const el of root.querySelectorAll('*')) {
                if (el !== document.scrollingElement) sum += el.scrollTop
                if (el.shadowRoot) visit(el.shadowRoot)
              }
            }
            visit(document)
            return sum
          })
        const before = await pos()
        if (s.target) {
          const { loc } = await this.point(s.target)
          // 目标滚到视口垂直居中：停在底部会落进字幕区，推近也会因此放弃
          await loc
            .evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'smooth' }))
            .catch(() => loc.scrollIntoViewIfNeeded())
          await sleep(700)
          await this.logFocus(name, loc)
        } else {
          // 滚轮作用在光标下的元素上，先把光标移到页面中间
          const { width, height } =
            page.viewportSize() ?? (await page.evaluate(() => ({ width: innerWidth, height: innerHeight })))
          // 光标停在侧栏上时滚的是侧栏：横向偏离中间较多也移过去
          if (
            this.cursor.page !== name ||
            Math.abs(this.cursor.y - height / 2) > height / 3 ||
            Math.abs(this.cursor.x - width / 2) > width / 4
          )
            await this.moveTo(name, width / 2, height / 2)
          const by = s.by ?? 400
          for (let i = 0; i < 12; i++) {
            await page.mouse.wheel(0, by / 12)
            await sleep(30)
          }
        }
        await sleep(700)
        this.scrollChecks.push({ step: s.id, page: name, moved: Math.round((await pos()) - before) })
        break
      }
      case 'pause': {
        const start = Date.now()
        await this.pointAtQuote(s.say)
        await sleep(Math.max(0, s.ms - (Date.now() - start)))
        break
      }
      case 'card':
        this.log('card', { title: s.title, lines: s.lines ?? [], ms: s.ms ?? 2400 })
        break
      default: {
        const action = this.product.actions[s.do]
        if (!action) throw new Error(`未实现的动作 ${s.do}`)
        return action.run(this, s)
      }
    }
  }

  /** 页面视口里看得见的文字，按出现顺序去重；给不能看图的执行模型核对字幕与画面 */
  async visibleText(name) {
    return this.page(name)
      .evaluate(() => {
        const out = []
        const seen = new Set()
        let len = 0
        let cut = false
        const inView = (el) => {
          const r = el.getBoundingClientRect()
          if (!r.width || r.bottom <= 0 || r.top >= innerHeight || r.right <= 0 || r.left >= innerWidth) return false
          return getComputedStyle(el).visibility !== 'hidden'
        }
        // 前 1500 字按顺序收；之后只收 20 字以内的短文字（长正文之后的按钮、标签仍要能核对）；3000 字封顶
        const add = (text, el) => {
          if (!text || seen.has(text)) return
          if (len >= 3000 || (len >= 1500 && text.length > 20)) {
            cut = true
            return
          }
          if (!inView(el)) return
          seen.add(text)
          out.push(text)
          len += text.length
        }
        // chrome://extensions 等页面的内容在 shadow DOM 里，逐层进入 shadowRoot
        const visit = (root) => {
          const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT)
          for (let n = walker.currentNode; n && len < 3000; n = walker.nextNode()) {
            if (n.nodeType === 1) {
              if (n.shadowRoot) visit(n.shadowRoot)
              // 输入框里的值不是文本节点。密码框、写入过凭证的输入框不收
              const secretInput =
                n.type === 'password' ||
                /password/i.test(n.getAttribute('autocomplete') ?? '') ||
                window.__tvSecretInputs?.has(n)
              if (((n.tagName === 'INPUT' && n.type !== 'hidden') || n.tagName === 'TEXTAREA') && !secretInput)
                add(
                  String(n.value ?? '')
                    .replace(/\s+/g, ' ')
                    .trim(),
                  n
                )
              continue
            }
            const el = n.parentElement
            if (!el || el.closest('script,style,noscript,template')) continue
            add(n.textContent.replace(/\s+/g, ' ').trim(), el)
          }
          if (len >= 3000) cut = true
        }
        visit(document.body)
        if (cut) out.push('（已截断）')
        return out
      })
      .then((list) => list.map(redact))
      .catch(() => [])
  }

  /** 记录目标框（focus 事件）：推近与聚光灯按它定位。目标不在视口里时不记录 */
  async logFocus(pageName, loc) {
    const box = await loc.boundingBox().catch(() => null)
    if (!box) return
    this.log('focus', { page: pageName, box, ...(this.desktop ? { sbox: this.screenBox(pageName, box) } : {}) })
  }

  /** 当前画面上的页面：激活页，以及与它同屏的侧边栏 */
  onScreen() {
    return [
      this.active,
      this.pages[this.product.dock] && (this.active === 'host' || this.active.startsWith('tab'))
        ? this.product.dock
        : null
    ].filter(Boolean)
  }

  async shot(step, ok) {
    const name = `${String(step.index + 1).padStart(2, '0')}-${step.id}${ok ? '' : '-FAILED'}`
    const files = []
    for (const n of this.onScreen()) {
      const f = path.join(this.runDir, 'shots', `${name}-${n}.png`)
      await this.page(n)
        .screenshot({ path: f })
        .catch(() => {})
      files.push(path.relative(this.runDir, f))
    }
    return files
  }

  async runAll({ until } = {}) {
    const planned = this.spec.chapters.flatMap((c) => c.steps).map((st) => st.id)
    if (until && !planned.includes(until))
      throw new Error(`--until 指定的步骤 "${until}" 不存在。可用的 id：${planned.join('、')}`)
    const report = { steps: [], ok: true, planned: planned.length, until: until ?? null }
    this.log('start')
    await sleep(800)
    outer: for (const ch of this.spec.chapters) {
      await this.holdCaption()
      this.log('chapter', { index: ch.steps[0].chapter, title: ch.title })
      for (const step of ch.steps) {
        const start = Date.now()
        this.log('step-start', { id: step.id, do: step.do })
        this.clickedTexts = []
        // 在后台打开的页面加载完才切过去，字幕在切换时显示
        const deferCaption =
          !this.desktop &&
          ((step.do === 'open' && (step.page ?? 'host') !== this.active) ||
            (step.do === 'openOptions' && !this.pages.options))
        if (step.say && !deferCaption && this.shownEarly !== step.id) {
          await Promise.all([this.holdCaption(), this.approach(step)])
          await this.showCaption(step.say)
        }
        let error
        try {
          await this.exec(step)
        } catch (e) {
          error = e
        }
        // 核对字幕、记录可见文字和截图都在画面静止时进行，大页面上可能要十几秒：成片里剪掉这段，字幕停留时间顺延
        const checkStart = Date.now()
        if (step.say && !error) await this.checkQuotedLabels(step)
        const visible = {}
        for (const n of this.onScreen()) visible[n] = (await this.visibleText(n)).join(' | ')
        const shots = await this.shot(step, !error)
        const checkMs = Date.now() - checkStart
        if (checkMs > 1000) {
          this.log('cut', { start: checkStart, end: Date.now(), reason: 'shot' })
          this.captionShownAt += checkMs
        }
        const entry = { id: step.id, do: step.do, ok: !error, ms: Date.now() - start - checkMs, shots, visible }
        const scrolled = this.scrollChecks.find((c) => c.step === step.id)
        if (scrolled) entry.scrolled = scrolled.moved
        this.log('step-end', { id: step.id, ok: !error })
        this.progress(
          `${error ? 'FAIL' : 'OK  '} ${step.id} ${step.do} ${(entry.ms / 1000).toFixed(1)}s${error ? `  ${String(error.message ?? error).split('\n')[0]}` : ''}`
        )
        if (error) {
          entry.error = String(error.message ?? error).split('\n')[0]
          // openOptions 的 menu 失败时按菜单文字找候选
          const failed =
            step.target ?? (step.do === 'openOptions' && step.menu ? { page: 'options', text: step.menu } : null)
          entry.target = failed ? describeTarget(failed) : undefined
          if (failed && this.pages[failed.page ?? this.active])
            entry.candidates = await listCandidates(this.page(failed.page ?? this.active), failed).catch(() => [])
          report.ok = false
          report.steps.push(entry)
          break outer
        }
        report.steps.push(entry)
        if (until && step.id === until) {
          // 探测时列出画面上各页面（激活页和同屏的侧边栏）的可交互控件，写下一步的 target 时直接取用
          report.controls = []
          for (const n of this.onScreen())
            report.controls.push(
              await listControls(this.page(n), n).then(
                (items) => ({ page: n, items }),
                (e) => ({ page: n, items: [], error: String(e.message ?? e).split('\n')[0] })
              )
            )
          break outer
        }
      }
    }
    if (this.captionText) await this.showCaption('')
    await sleep(1200)
    this.log('end')
    return report
  }

  async close() {
    if (this.recorder) {
      this.progress('正在停止屏幕录像…')
      const r = await this.recorder.stop()
      this.stopResults = [`screen ${r === 'ok' ? 'ok' : '超过 30 秒未停止，已强制结束'}`]
      if (this.finderWindow) desk.finder.close(this.finderWindow)
      desk.stop()
      if (this.cdp) await withTimeout(this.cdp.close(), 5000)
      if (this.context) await withTimeout(this.context.close(), 10_000)
      this.removeProfile()
      return
    }
    // 几个页面同时编码 2 倍分辨率的画面时编码跟不上，帧会积压，停止时才全部写盘：耗时随录制时长和画面复杂度增长，
    // 可能超过录制时长（实测录 123 秒、AI 打开 GitHub 仓库，三个页面停止耗时 104–161 秒）。
    // 超时只防 AI 仍在操作页面时（例如 ask 超时）一直不返回，所以放到录制时长的 2 倍；录像是否写出由 tv.mjs 检查
    const secs = (Date.now() - (this.events[0]?.t ?? Date.now())) / 1000
    const limit = 60_000 + secs * 2000
    this.progress(`正在写出录像文件（共录了 ${Math.round(secs)} 秒，录得越久写出越慢）…`)
    this.stopResults = await Promise.all(
      Object.entries(this.pages).map(async ([name, p]) => {
        const t = Date.now()
        const r = await Promise.race([
          p.screencast.stop().then(
            () => 'ok',
            (e) => `报错：${String(e.message ?? e).split('\n')[0]}`
          ),
          sleep(limit).then(() => `超过 ${Math.round(limit / 1000)} 秒未返回`)
        ])
        return `${name} ${r}（${((Date.now() - t) / 1000).toFixed(1)} 秒）`
      })
    )
    // AI 还在操作页面时，关闭浏览器也可能一直不返回
    if (this.cdp) await withTimeout(this.cdp.close(), 5000)
    if (this.context) await withTimeout(this.context.close(), 10_000)
    this.removeProfile()
  }

  /** 临时浏览器配置里有登录状态。Windows 上浏览器退出后文件可能短暂被占用，删不掉时提示用户，下次 run 启动时也会清理 */
  removeProfile() {
    if (!this.profile) return
    try {
      fs.rmSync(this.profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 })
    } catch (e) {
      console.log(
        `提示：临时浏览器配置没有删掉（${e.code ?? e.message}），里面有登录状态，请用户稍后手动删除：${this.profile}`
      )
    }
  }

  timeline() {
    const t0 = this.events[0]?.t ?? Date.now()
    if (this.recorder) this.videos[0].firstFrame = this.recorder.firstFrame
    return {
      t0,
      spec: this.spec,
      ...this.product.timelineInfo(this),
      window: this.spec.setup.window,
      videos: this.videos,
      capture: this.desktop ? 'desktop' : 'page',
      // 桌面录像里是否已有系统画的点击标记；没有时合成补画点击波纹
      clickMarks: this.desktop ? desk.clickMarks : undefined,
      stage: this.stage,
      scale: this.scale,
      offsets: this.offsets,
      spSize: this.spSize,
      events: this.events,
      answers: this.answers,
      labelChecks: this.labelChecks,
      scrollChecks: this.scrollChecks
    }
  }
}
