// 把 run 的录像与时间线合成成片。版式由分镜的 template 决定（templates.mjs），颜色与动效取自 brand/brand.json。
// 第一遍按原始时间合成整段画面（composed.mp4），分两层：
//   下层：外框、各页面录像、侧边栏、地址栏、高亮框、聚光灯、点击波纹、光标；之后整体推近（zoom.mjs）。
//   上层：字幕和章节编号、步骤条、品牌条，不随推近放大。
// 第二遍按时间线切段：等待段加速并加角标，插入片头、章节过渡、说明卡与片尾（动画片段），再拼接成 final.mp4。
// tutorial 的步骤指示和章节过渡有几种做法（templates.mjs 的 INDICATORS、TRANSITIONS），render 的参数可以换，
// 换做法只需重新 render，不用重新录制。
// 视觉风格（styles/，分镜的 style 或 render 的 --style）决定片头片尾、字幕、转场、标注和封面怎么画；
// 非 studio 风格的步骤指示和章节过渡是风格自己的做法。
// 桌面录制（capture 为 desktop）的第一遍只有一路整屏录像：浏览器界面和系统光标都已录在画面里，
// 不叠加光标，点击波纹按时间线里的屏幕坐标补画；其余与页面录制相同。
// ffmpeg 一律在 render/ 目录下用相对路径运行，避免 Windows 盘符里的冒号破坏滤镜参数。
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { ffmpegPaths, run, tvCmd } from './env.mjs'
import { CHAPTER_TITLE_H, Painter } from './cards.mjs'
import { ENC_MID } from './motion.mjs'
import { BRAND, identity } from './brand.mjs'
import { TRANSITIONS, lookError, templateOf } from './templates.mjs'
import { captionLength, loadSpec } from './spec.mjs'
import { planZoom, perspectiveFilter } from './zoom.mjs'
import * as scene from './scenes.mjs'
import { STYLES, STYLE_NAMES, styleOf } from './styles/index.mjs'
import { MARK_MS, placeMark } from './marks.mjs'
import { productOf } from './product.mjs'

// 版式坐标：画面按 1920×1080 排版，成片分辨率是它的 RESOLUTIONS 倍，图层按倍数截图、滤镜里的像素值在写出时乘倍数
const OW = 1920
const OH = 1080
const FPS = 30
const BAR = 46
/** --resolution 的取值 → 成片相对 1920×1080 的倍数 */
export const RESOLUTIONS = { 1080: 1, 1440: 4 / 3, 2160: 2 }
/** 成片的 CRF 默认值；--crf 可以改，数值越小画质越高、文件越大 */
const CRF = 18
// 中间文件（composed.mp4、seg-*.mp4）还要再编码一次，用接近无损的质量，画质损失只发生在成片这一次编码
const ENC = [...ENC_MID, '-r', String(FPS), '-an']
const encFinal = (crf) => [
  '-c:v',
  'libx264',
  '-preset',
  'medium',
  '-crf',
  String(crf),
  '-pix_fmt',
  'yuv420p',
  '-r',
  String(FPS),
  '-an'
]
const P_IN = BRAND.motion.productive.in / 1000
const P_OUT = BRAND.motion.productive.out / 1000

const ease = (k) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2)
const r = (v) => Math.round(v)

/** [from, to] 区间列表 → enable 表达式 */
function enableExpr(list) {
  if (!list.length) return '0'
  return list.map(([a, b]) => `between(t,${a.toFixed(3)},${b.toFixed(3)})`).join('+')
}

/** 区间 [a, b] 去掉 holes 覆盖的部分，丢弃短于 0.3 秒的碎片 */
function without([a, b], holes) {
  let parts = [[a, b]]
  for (const [x, y] of holes)
    parts = parts.flatMap(([p, q]) =>
      y <= p || x >= q
        ? [[p, q]]
        : [
            [p, Math.min(q, x)],
            [Math.max(p, y), q]
          ].filter(([u, v]) => v - u > 0)
    )
  return parts.filter(([u, v]) => v - u >= 0.3)
}

export function autoFactor(dur) {
  return Math.min(16, Math.max(2, Math.round(dur / 3.5)))
}

function srtTime(s) {
  const ms = Math.max(0, Math.round(s * 1000))
  const h = String(Math.floor(ms / 3600000)).padStart(2, '0')
  const m = String(Math.floor((ms % 3600000) / 60000)).padStart(2, '0')
  const sec = String(Math.floor((ms % 60000) / 1000)).padStart(2, '0')
  return `${h}:${m}:${sec},${String(ms % 1000).padStart(3, '0')}`
}

/** 只影响合成、改了不用重新 run 的分镜字段（步骤的 focus 和章节标题另行比较） */
const RENDER_ONLY = ['title', 'subtitle', 'end', 'style', 'cover', 'brand', 'productName']
const stripFocus = (st) => {
  const { focus, ...rest } = st
  return rest
}

/**
 * render --spec：录制后改了标题、片尾、风格、封面、章节标题或步骤的 focus 时，按改过的分镜合成，不用重新 run。
 * 其余字段（字幕、目标、动作、setup 等）决定录制内容，与 run 时不同就报错，要重新 run
 */
function mergeRenderOnly(recorded, file) {
  const { spec: edited, errors } = loadSpec(file)
  if (errors.length) return { error: `--spec 的分镜校验没有通过：\n${errors.map((e) => `  - ${e}`).join('\n')}` }
  // 键的顺序不算差异：timeline.json 里的分镜由当时版本的 normalize 生成
  const canon = (v) =>
    Array.isArray(v)
      ? v.map(canon)
      : v && typeof v === 'object'
        ? Object.fromEntries(
            Object.keys(v)
              .sort()
              .map((k) => [k, canon(v[k])])
          )
        : v
  const same = (a, b) => JSON.stringify(canon(a)) === JSON.stringify(canon(b))
  const changed = []
  for (const k of Object.keys({ ...recorded, ...edited }))
    if (![...RENDER_ONLY, 'chapters'].includes(k) && !same(recorded[k], edited[k])) changed.push(k)
  const shape = (sp) => sp.chapters.map((c) => c.steps.map(stripFocus))
  if (!same(shape(recorded), shape(edited))) changed.push('chapters 里的步骤（focus 以外的字段）')
  if (changed.length)
    return {
      error: `--spec 与 run 时的分镜在这些地方不同，它们决定录制内容，要重新 run 才生效：${changed.join('、')}`
    }
  const used = RENDER_ONLY.filter((k) => !same(recorded[k], edited[k]))
  if (recorded.chapters.some((c, i) => c.title !== edited.chapters[i].title)) used.push('章节标题')
  const focus = recorded.chapters.flatMap((c, i) =>
    c.steps.filter((st, j) => st.focus !== edited.chapters[i].steps[j].focus).map((st) => st.id)
  )
  if (focus.length) used.push(`focus（${focus.join('、')}）`)
  return {
    spec: { ...recorded, ...Object.fromEntries(RENDER_ONLY.map((k) => [k, edited[k]])), chapters: edited.chapters },
    used
  }
}

/**
 * render 的参数（--style、--indicator、--transition、--cover-title、--cover-step）是否可用于这份分镜。
 * make 在录制前也调用它，参数写错时不浪费一次录制。返回错误说明，没有错误时返回空串
 */
export function optsError(spec, opts) {
  if (opts.style !== undefined && !Object.hasOwn(STYLES, opts.style))
    return `--style 只能是 ${STYLE_NAMES.map((n) => `${n}（${STYLES[n].label}）`).join('、')}，当前是 ${JSON.stringify(opts.style)}`
  if (opts.resolution !== undefined && !Object.hasOwn(RESOLUTIONS, opts.resolution))
    return `--resolution 只能是 ${Object.keys(RESOLUTIONS).join('、')}（成片高度），当前是 ${JSON.stringify(opts.resolution)}`
  if (opts.crf !== undefined && !(/^\d+$/.test(opts.crf) && Number(opts.crf) <= 30))
    return `--crf 写 0–30 的整数（越小画质越高、文件越大，默认 ${CRF}），当前是 ${JSON.stringify(opts.crf)}`
  const studio = styleOf(opts.style ?? spec.style).name === 'studio'
  const tpl = templateOf(spec)
  return (
    lookError(spec, opts) ||
    (!studio && (opts.indicator !== undefined || opts.transition !== undefined)
      ? `--indicator、--transition 只用于 studio 风格；"${styleOf(opts.style ?? spec.style).name}" 风格的步骤指示和章节过渡是固定的`
      : '') ||
    (opts.coverTitle === undefined && opts.coverStep === undefined
      ? ''
      : tpl.intro.kind === 'none'
        ? `--cover-title、--cover-step 不用于 "${spec.template}" 模板：它的封面是成片第一帧`
        : opts.coverTitle !== undefined && !(opts.coverTitle.trim() && captionLength(opts.coverTitle) <= 16)
          ? `--cover-title 写一个不超过 16 字的短标题，当前 ${captionLength(opts.coverTitle ?? '')} 字`
          : opts.coverStep !== undefined && !spec.chapters.some((c) => c.steps.some((s) => s.id === opts.coverStep))
            ? `--cover-step 没有 id 为 "${opts.coverStep}" 的步骤，可用：${spec.chapters.flatMap((c) => c.steps.map((s) => s.id)).join('、')}`
            : '')
  )
}

/**
 * @param opts.indicator 步骤指示，INDICATORS 的键；不写用模板默认值
 * @param opts.transition 章节过渡，TRANSITIONS 的键；不写用模板默认值
 * @param opts.style 视觉风格，STYLES 的键；不写用分镜的 style
 * @param opts.coverTitle 封面标题，覆盖分镜的 cover.title
 * @param opts.coverStep 封面截图取哪一步，覆盖分镜的 cover.step
 * @param opts.resolution 成片高度，RESOLUTIONS 的键；不写为 1440
 * @param opts.crf 成片的 CRF；不写为 CRF
 */
export async function render(runDir, opts = {}) {
  const tlFile = path.join(runDir, 'timeline.json')
  if (!fs.existsSync(tlFile)) {
    console.log(`没有 ${tlFile}，先执行 run`)
    return 2
  }
  const report = JSON.parse(fs.readFileSync(path.join(runDir, 'run-report.json'), 'utf8'))
  if (!report.ok) {
    console.log('run 没有全部通过，不能合成。先修改分镜并重新 run。')
    return 2
  }
  if (report.until && report.steps.length < report.planned) {
    console.log(
      `这次 run 用了 --until，只执行了 ${report.steps.length}/${report.planned} 步，不能合成成片。去掉 --until 重新 run。`
    )
    return 2
  }
  const { ffmpeg } = ffmpegPaths()
  if (!ffmpeg) {
    console.log('找不到 ffmpeg。安装后放进 PATH，或设置环境变量 TV_FFMPEG 为 ffmpeg 可执行文件的完整路径。')
    return 2
  }
  const tl = JSON.parse(fs.readFileSync(tlFile, 'utf8'))
  let spec = tl.spec
  if (opts.spec !== undefined) {
    const m = mergeRenderOnly(tl.spec, opts.spec)
    if (m.error) {
      console.log(m.error)
      return 2
    }
    spec = m.spec
    console.log(m.used.length ? `按 ${opts.spec} 改用：${m.used.join('、')}` : `${opts.spec} 里没有只影响合成的改动`)
  }
  const tpl = templateOf(spec)
  const steps = tpl.chapter.kind === 'steps'
  const wrong = optsError(spec, opts)
  if (wrong) {
    console.log(wrong)
    return 2
  }
  const S = styleOf(opts.style ?? spec.style)
  const studio = S.name === 'studio'
  // X：成片像素与版式坐标的倍数。几何、图层尺寸都按版式坐标计算，写进 ffmpeg 滤镜的像素值用 px() 换算
  const X = RESOLUTIONS[opts.resolution ?? 1440]
  const px = (v) => Math.round(v * X)
  const crf = Number(opts.crf ?? CRF)
  // 封面标题和截图步骤：分镜写在 run 时已存进 timeline.json，交付后改封面用 --cover-title、--cover-step，不用重新 run
  const cover = {
    ...spec.cover,
    ...(opts.coverTitle !== undefined && { title: opts.coverTitle }),
    ...(opts.coverStep !== undefined && { step: opts.coverStep })
  }
  const indicator = steps ? (studio ? (opts.indicator ?? tpl.chapter.indicator) : 'caption') : null
  const transition = steps ? (studio ? (opts.transition ?? tpl.chapter.transition) : 'style') : null
  const transitionMs = transition === 'style' ? S.transitionMs : TRANSITIONS[transition]?.ms
  // 字幕字号：风格可以按自己的字体调整（像素字体只用 12 的整数倍）
  const capSize = S.captionSize ? S.captionSize(tpl.captionSize) : tpl.captionSize
  const band = indicator === 'band'
  const ev = tl.events
  const sec = (t) => (t - tl.t0) / 1000
  const D = sec(ev.find((e) => e.type === 'end').t)
  const rd = path.join(runDir, 'render')
  fs.rmSync(rd, { recursive: true, force: true })
  fs.mkdirSync(rd, { recursive: true })
  const rel = (f) => path.relative(rd, path.join(runDir, f)).split(path.sep).join('/')

  // ---------- 几何 ----------
  const desk = tl.capture === 'desktop'
  // 页面录制默认画窗口外框和地址栏；模板不要外框时（doc-clip）网页铺满画面
  const framed = !desk && tpl.frame !== false
  const bar = framed ? BAR : 0
  // 桌面录像没有录系统点击标记时补画点击波纹；旧时间线没有 clickMarks，按已画处理
  const drawClicks = !desk || tl.clickMarks === false
  const stage = tl.stage
  const hostVideo = desk
    ? { size: { w: stage.w, h: stage.h }, viewports: [] }
    : tl.videos.find((v) => v.page === 'host')
  const W = hostVideo.size.w
  const H = hostVideo.size.h
  // 步骤条（--indicator band）占画面顶部，窗口在它下方
  const top = band ? scene.BAND.top + scene.BAND.h + scene.BAND.gap : 0
  // 桌面录制：录像就是浏览器窗口，铺满画面（有步骤条时缩小放在步骤条下方）；k 是屏幕点到成片像素的倍数
  const full = desk && !band
  const k = full
    ? OW / W
    : framed || desk
      ? Math.min((OW - 2 * 64) / W, (OH - 2 * 40 - bar - top) / H)
      : Math.min(OW / W, OH / H)
  const cw = full ? OW : r(W * k)
  const chh = full ? OH : r(H * k)
  const x0 = full ? 0 : r((OW - cw) / 2)
  const y0 = full ? 0 : band ? top + r((OH - 40 - top - (chh + bar)) / 2) : r((OH - (chh + bar)) / 2)
  const cx = x0
  const cy = y0 + bar
  // 停靠面板（产品适配层的 dock，例如浏览器侧边栏）：与网页并排，放在画面右侧
  const product = productOf(spec)
  const dock = product.dock
  const spVideo = desk ? undefined : tl.videos.find((v) => v.page === dock)
  // 原生侧边栏在窗口右侧，宽度是侧边栏页面宽度加两侧留白
  const SPW = desk ? (tl.spSize?.[0] ?? 360) + 16 : (spVideo?.size.w ?? 360)
  const SPH = spVideo?.size.h ?? H
  const origin = (page) => (page === dock ? { x: cx + (W - SPW) * k, y: cy + (H - SPH) * k } : { x: cx, y: cy })
  const toOut = (page, x, y) => {
    const o = origin(page)
    return { x: o.x + x * k, y: o.y + y * k }
  }
  /** 桌面录制的屏幕坐标（点）→ 成片坐标 */
  const sOut = (sx, sy) => ({ x: x0 + (sx - stage.x) * k, y: y0 + (sy - stage.y) * k })

  // ---------- 区间 ----------
  const activeList = []
  let cur = { page: 'host', from: 0 }
  for (const e of ev.filter((e) => e.type === 'active')) {
    activeList.push([cur.page, cur.from, sec(e.t)])
    cur = { page: e.page, from: sec(e.t) }
  }
  activeList.push([cur.page, cur.from, D])
  const activeAt = (t) => activeList.find(([, a, b]) => t >= a && t < b)?.[0] ?? 'host'
  const spOpenEv = ev.find((e) => e.type === dock && e.open)
  const spOpen = spOpenEv ? sec(spOpenEv.t) : Infinity
  // 宿主页开始收窄（侧边栏滑出）的时刻早于侧边栏录像的第一帧，这段时间先画侧边栏的白底与标题条
  const openClick = spOpenEv ? ev.filter((e) => e.type === 'click' && e.t <= spOpenEv.t).at(-1) : undefined
  const shrink = openClick ? hostVideo.viewports.find(([ts]) => ts >= openClick.t) : undefined
  const spStart = !desk && shrink ? Math.min(spOpen, sec(shrink[0])) : spOpen
  // AI 新开的标签页（tab1、tab2…）和宿主页在同一个窗口里，侧边栏同样可见
  const hostLike = (p) => p === 'host' || /^tab\d+$/.test(p)
  const spVisible = activeList
    .filter(([p]) => hostLike(p))
    .map(([, a, b]) => [Math.max(a, spStart), b])
    .filter(([a, b]) => b > a)
  const spVisibleAt = (t) => spVisible.some(([a, b]) => t >= a && t < b)
  // 侧边栏打开后宿主页视口变小，录像右侧和底部补的是灰色；按打开后的最小宽高覆盖
  const afterOpen = hostVideo.viewports.filter(([ts]) => sec(ts) >= spStart - 0.05)
  const hostLastVp = afterOpen.length ? Math.min(...afterOpen.map((v) => v[1])) : W - SPW
  const hostMinH = afterOpen.length ? Math.min(...afterOpen.map((v) => v[2])) : H

  // 每个页面的地址变化
  const urlOf = {}
  const urlSegs = []
  const pageUrlEvents = ev.filter((e) => e.type === 'url' && e.url && e.url !== 'about:blank')
  const changes = [...new Set([0, ...pageUrlEvents.map((e) => sec(e.t)), ...activeList.map(([, a]) => a)])].sort(
    (a, b) => a - b
  )
  for (let i = 0; i < changes.length; i++) {
    const a = changes[i]
    const b = changes[i + 1] ?? D
    for (const e of pageUrlEvents) if (sec(e.t) <= a) urlOf[e.page] = e.url
    const url = urlOf[activeAt(a)]
    if (url && b > a) {
      const last = urlSegs.at(-1)
      if (last && last.url === url && Math.abs(last.b - a) < 1e-6) last.b = b
      else urlSegs.push({ url, a, b })
    }
  }

  // 章节与字幕
  // 章节标题取分镜（render --spec 可以改），事件里记的是 run 时的标题
  const chapters = ev
    .filter((e) => e.type === 'chapter')
    .map((e) => ({ ...e, title: spec.chapters[e.index]?.title ?? e.title, s: sec(e.t) }))
  const chapterEnd = (s) => chapters.find((c) => c.s > s + 1e-3)?.s ?? D
  const capEvents = ev.filter((e) => e.type === 'caption')
  const captions = []
  for (let i = 0; i < capEvents.length; i++) {
    const e = capEvents[i]
    if (!e.text) continue
    const s = sec(e.t)
    const end = Math.min(capEvents[i + 1] ? sec(capEvents[i + 1].t) : D, chapterEnd(s))
    captions.push({ text: e.text, s, e: end })
  }
  // 不离开产品画面的章节过渡（pullback、dim）用章节边界前后的两帧做画面，这两帧里不能有字幕：
  // 边界前的字幕提前 0.2 秒淡出完，边界后的第一条字幕推迟 0.25 秒出现
  if (steps && transition !== 'card')
    for (const ch of chapters.slice(tpl.intro.kind === 'none' ? 0 : 1))
      for (const c of captions) {
        if (Math.abs(c.e - ch.s) < 1e-3 && c.e - c.s > 1.2) c.e = ch.s - 0.2
        if (c.s >= ch.s - 1e-3 && c.s < ch.s + 0.25) c.s = ch.s + 0.25
      }

  // ---------- 步骤、强调与推近 ----------
  const stepDefs = new Map(spec.chapters.flatMap((c) => c.steps).map((s) => [s.id, s]))
  const stepTimes = []
  for (const e of ev.filter((e) => e.type === 'step-start')) {
    const end = ev.find((x) => x.type === 'step-end' && x.id === e.id && x.t >= e.t)
    const def = stepDefs.get(e.id) ?? {}
    stepTimes.push({
      id: e.id,
      chapter: def.chapter ?? 0,
      do: def.do,
      focus: def.focus,
      a: sec(e.t),
      b: sec(end?.t ?? e.t)
    })
  }
  const stepAt = (t) => stepTimes.find((s) => t >= s.a - 1e-3 && t <= s.b + 1e-3)
  /** 时间线里的目标框 → 成片坐标 {x, y, w, h} */
  const outBox = (e) => {
    if (desk) {
      if (!e.sbox) return null
      const p = sOut(e.sbox.x, e.sbox.y)
      return { x: p.x, y: p.y, w: e.sbox.width * k, h: e.sbox.height * k }
    }
    if (!e.box) return null
    const p = toOut(e.page, e.box.x, e.box.y)
    return { x: p.x, y: p.y, w: e.box.width * k, h: e.box.height * k }
  }
  const targets = []
  for (const e of ev.filter((e) => ['click', 'highlight', 'focus'].includes(e.type))) {
    const st = stepAt(sec(e.t))
    const box = outBox(e)
    if (!st || !box) continue
    let kind = 'click'
    if (st.do === 'type' && e.type === 'click') kind = 'type'
    else if (st.do === 'ask' && e.type === 'highlight') kind = 'answer'
    else if (st.do === 'ask') continue
    // 自动小目标推近只算 click 步骤自己的点击；open、openOptions 等内部的点击和 hover、wait 的目标不算
    else if (st.do === 'click' && e.type === 'click' && box.w * box.h < 0.005 * OW * OH) kind = 'small'
    // frame：目标所在弹窗或浮层的边框（录制时记的 cbox），推近按它取景
    const frame = e.cbox && !desk ? outBox({ page: e.page, box: e.cbox }) : undefined
    targets.push({ step: st.id, kind, t: sec(e.t), box, page: e.page, ...(frame && { frame }) })
  }
  const speeds = ev
    .filter((e) => e.type === 'speed')
    .map((e) => ({
      a: sec(e.start),
      b: sec(e.end),
      f: e.factor === 'auto' ? autoFactor(sec(e.end) - sec(e.start)) : e.factor
    }))
    .filter((s) => s.b - s.a > 0.5 && s.f > 1)
  const cuts = ev.filter((e) => e.type === 'cut').map((e) => ({ a: sec(e.start), b: sec(e.end) }))
  // 品牌条在章节开始后出现；章节开头是被剪掉的加载段时，推迟到剪切段之后
  const visibleFrom = (t) => cuts.find((c) => t >= c.a && t < c.b)?.b ?? t
  const lowerFrom = (c) => visibleFrom(c.s + 0.2)
  // 章节开始、页面切换和说明卡：推近和聚光灯不跨过这些时刻
  const shotBounds = [
    ...chapters.map((c) => c.s),
    ...activeList.slice(1).map(([, a]) => a),
    ...stepTimes.filter((s) => s.do === 'card').map((s) => s.a)
  ].sort((a, b) => a - b)
  // 字幕底边到成片底边留出 safe.captionBottom：嵌入网页后，播放器的控制栏和底部渐变不盖住字幕
  const capBottom = OH - BRAND.safe.captionBottom
  // 字幕盒左侧的编号块让字幕变宽：30 px 字号时实测宽 68 px
  const chipW = indicator === 'caption' ? Math.round(capSize * 2.3) : 0
  // 推近用 perspective 滤镜；ffmpeg 缺少它时不推近（doctor 会提示）
  const hasPerspective = /\sperspective\s/.test(
    spawnSync(ffmpegPaths().ffmpeg, ['-hide_banner', '-filters'], { encoding: 'utf8' }).stdout ?? ''
  )
  const shots = !hasPerspective
    ? []
    : planZoom({
        dock,
        steps: stepTimes,
        targets,
        // 加速段、剪切段，以及章节品牌条显示的时间（同一时刻只有一个强调）
        blocked: [
          ...[...speeds, ...cuts].map((s) => [s.a, s.b]),
          ...(tpl.chapter.kind === 'lowerThird'
            ? chapters.map((c) => [lowerFrom(c), lowerFrom(c) + tpl.chapter.ms / 1000])
            : [])
        ],
        bounds: shotBounds,
        // 两行字幕的上沿；字幕带章节编号时，每章第一条字幕上方还有章节名
        captionTop: capBottom - 2 * capSize * 1.45 - 24 - (indicator === 'caption' ? CHAPTER_TITLE_H : 0),
        topReserve: band ? scene.BAND.top + scene.BAND.h + 8 : 0,
        // 字幕水平居中；宽度按字数估上界，不超过字幕图层的最大宽度（cards.mjs 的 caption），另加章节编号的宽度
        captions: captions.map((c) => {
          const size = capSize
          const w = Math.min(16 * size + 56, captionLength(c.text) * (size + 1) + 56) + chipW
          const areaW = spVisibleAt(c.s) ? (W - SPW) * k : cw
          return { s: c.s, e: c.e, x0: cx + (areaW - w) / 2, x1: cx + (areaW + w) / 2 }
        }),
        tpl: tpl.zoom,
        D
      })
  const zoom = perspectiveFilter(shots, FPS, X)
  // 聚光灯：步骤 focus 为 spotlight 时，压暗目标以外的区域
  // 点击会打开菜单或弹窗，压暗会盖住它们，点击后马上结束；其他步骤不超过步骤结束和下一个镜头边界
  const spots = []
  for (const st of stepTimes) {
    if (st.focus !== 'spotlight') continue
    const g = targets.find((x) => x.step === st.id) ?? targets.find((x) => x.t >= st.a && x.t <= st.b + 3)
    if (!g) continue
    const next = shotBounds.find((c) => c > g.t + 1e-3) ?? D
    const b = st.do === 'click' ? g.t + 0.35 : Math.min(g.t + 1.8, Math.max(st.b, g.t + 0.8), next)
    spots.push({ step: st.id, box: g.box, a: Math.max(0, g.t - 0.5), b: Math.min(D, b) })
  }

  // ---------- 图层 ----------
  const clipOpt = { ffmpeg, cwd: rd }
  const painter = new Painter(path.join(rd, 'layers'), S, clipOpt, X)
  await painter.open()
  const L = {}
  try {
    if (!full) L.frame = await painter.frame({ x0, y0, ww: cw, wh: chh + bar, bar, plain: !framed && !desk })
    if (!desk) L.cursor = await painter.cursor()
    if (drawClicks) {
      const R = S.ripple ?? scene.RIPPLE
      L.ripple = await painter.clip('ripple', (S.rippleScene ?? scene.rippleScene)(), R.ms, {
        ...clipOpt,
        alpha: true,
        ...R
      })
    }
    // 片头、片尾、结束卡用署名（产品默认署名与分镜 brand 指定的变体）；分镜的 productName 优先于署名里的产品名。
    const who = identity(spec.brand, product)
    if (spec.productName) who.name = spec.productName
    // 产品 logo、图标和名称（由产品适配层的 appearance 提供）；
    // icon 为 null 时片头片尾和封面不画产品 logo。侧边栏标题条模仿浏览器界面，用产品自己的名称和图标
    const look = product.appearance(tl, who.name ?? '')
    const icon = look.icon === null ? null : { svg: look.logo, png: look.icon }
    const extName = look.name
    if (spVideo)
      L.spHeader = await painter.sidePanelHeader(r(SPW * k), Math.max(1, r((H - SPH) * k)), look.icon, extName)
    if (framed) for (const u of urlSegs) u.layer = await painter.urlPill(u.url, Math.min(760, r(cw * 0.46)), extName)
    // 步骤指示。caption：字幕左端带章节编号，每章第一条字幕上方带章节名，章内没有字幕的时段编号单独显示；
    // band：每章一张步骤条
    const titles = chapters.map((c) => c.title)
    const chapterOf = (t) => chapters.findLast((c) => c.s <= t + 1e-3)
    const chipGaps = []
    for (const c of captions) {
      const ch = indicator === 'caption' ? chapterOf(c.s) : undefined
      const first = ch && captions.find((x) => x.s >= ch.s - 1e-3) === c
      c.layer = await painter.caption(
        c.text,
        capSize,
        ch ? { chip: `${ch.index + 1}/${chapters.length}`, title: first ? ch.title : '' } : {}
      )
    }
    for (const ch of indicator === 'caption' ? chapters : []) {
      const end = chapterEnd(ch.s)
      // 章节边界前后各留一小段不显示编号：章节过渡取边界前后的两帧做画面
      const gaps = without(
        [ch.s + 0.25, end - 0.2],
        captions.filter((c) => c.e > ch.s && c.s < end).map((c) => [c.s, c.e])
      ).filter(([a, b]) => b - a >= 0.5)
      if (!gaps.length) continue
      const layer = await painter.chapterChip(`${ch.index + 1}/${chapters.length}`, ch.title, capSize)
      for (const [a, b] of gaps) chipGaps.push({ a, b, layer })
    }
    for (const c of band ? chapters : []) c.band = await painter.stepBand(titles, c.index, cw)
    const boxes = []
    for (const e of ev.filter((e) => e.type === 'highlight' || e.type === 'click')) {
      const b = outBox(e)
      if (!b) continue
      const t = sec(e.t)
      // 聚光灯或标注（mark）已经标出目标，这一步不再画高亮框
      const sid = stepAt(t)?.id
      if (spots.some((s) => s.step === sid) || stepDefs.get(sid)?.mark) continue
      const [a, z] = e.type === 'click' ? [Math.max(0, t - 0.35), t + 0.6] : [t, t + (e.ms ?? 1800) / 1000]
      const layer = await painter.highlightBox(b.w + 8 * k, b.h + 8 * k)
      // 风格的高亮框自带外边距：按目标中心对齐
      const [bx, by] = S.highlightHtml
        ? [b.x + b.w / 2 - layer.w / 2, b.y + b.h / 2 - layer.h / 2]
        : [b.x - 4 * k, b.y - 4 * k]
      boxes.push({ a, b: z, x: bx, y: by, layer })
    }
    for (const s of spots) s.layer = await painter.spotlight(s.box)
    // 标注（步骤的 mark）：箭头、强调圈、下划线。录制时 click、hover、type 带 mark 的步骤会在点击前停顿并记 mark 事件；
    // 其余步骤（ask 的回答、wait 和 scroll 的目标）取这一步自己记录的目标框，从记录时刻开始画
    // 字幕与章节编号的位置。弹窗底部的按钮常落在字幕区：字幕显示期间要点击或输入的目标、或字幕开始前 3 秒内
    // 刚点过的目标（「复制」变成「已复制」，字幕说的就是这个结果）被字幕盒盖住时，这条字幕改放到窗口内容区的上沿。
    // 整条字幕都在推近里时不用改：推近已经把目标移到字幕上方；推近中途结束时目标回到原位，仍会被盖住
    const zoomedAt = (t) => shots.some((z) => t >= z.a && t <= z.b)
    for (const c of captions) {
      const areaW = spVisibleAt(c.s) ? (W - SPW) * k : cw
      c.x = cx + (areaW - c.layer.w) / 2
      c.y = capBottom - c.layer.h
      c.w = c.layer.w
      c.h = c.layer.h
      const covered = targets.some(
        (g) =>
          ['click', 'type', 'small'].includes(g.kind) &&
          g.t >= c.s - 3 &&
          g.t <= c.e + 0.2 &&
          !(zoomedAt(c.s + 0.1) && zoomedAt(c.e - 0.1)) &&
          g.box.y + g.box.h > c.y - 8 &&
          g.box.x < c.x + c.w &&
          g.box.x + g.box.w > c.x
      )
      if (covered) {
        c.y = cy + 24
        c.top = true
      }
    }
    for (const g of chipGaps) {
      const areaW = spVisibleAt(g.a) ? (W - SPW) * k : cw
      g.x = cx + (areaW - g.layer.w) / 2
      g.y = capBottom - g.layer.h
    }
    const annots = []
    for (const st of stepTimes) {
      const kind = stepDefs.get(st.id)?.mark
      if (!kind) continue
      const me = ev.find((e) => e.type === 'mark' && sec(e.t) >= st.a - 1e-3 && sec(e.t) <= st.b + 1e-3)
      const g = me ? null : targets.find((x) => x.step === st.id)
      const raw = me ? outBox(me) : g?.box
      if (!raw) {
        annots.push({ step: st.id, kind, dropped: '这一步没有记录到目标位置' })
        continue
      }
      // 只标画面里看得见的部分：wait 的目标可能在视口外（有布局、没滚进来）
      const vx0 = Math.max(raw.x, cx)
      const vy0 = Math.max(raw.y, cy)
      const vx1 = Math.min(raw.x + raw.w, cx + cw)
      const vy1 = Math.min(raw.y + raw.h, cy + chh)
      if (vx1 - vx0 < 4 || vy1 - vy0 < 4) {
        annots.push({ step: st.id, kind, dropped: '目标不在画面里（在视口外）' })
        continue
      }
      const box = { x: vx0, y: vy0, w: vx1 - vx0, h: vy1 - vy0 }
      const t0 = me ? sec(me.t) : g.t
      const spX = cx + (W - SPW) * k
      const area = { x0: cx + 16, y0: cy + 16, x1: cx + cw - 16, y1: cy + chh - 16 }
      // click、type 带 mark 时，点击会让菜单收起或页面跳转：标注在点击后 0.12 秒内淡出完，不留在已经变化的画面上
      const hit = me && ev.find((e) => e.type === 'click' && e.t >= me.t && sec(e.t) <= st.b + 1e-3)
      const ms = hit ? Math.min(MARK_MS, Math.round(hit.t - me.t + 120)) : MARK_MS
      // 禁区：标注显示期间实际出现的字幕盒和章节编号（外扩 12），以及步骤条
      const t1 = t0 + ms / 1000
      const avoid = [
        ...captions.filter((c) => c.e > t0 && c.s < t1),
        ...chipGaps.filter((g) => g.b > t0 && g.a < t1).map((g) => ({ ...g, w: g.layer.w, h: g.layer.h }))
      ].map((r) => ({ x0: r.x - 12, y0: r.y - 12, x1: r.x + r.w + 12, y1: r.y + r.h + 12 }))
      if (band) avoid.push({ x0: 0, y0: 0, x1: OW, y1: scene.BAND.top + scene.BAND.h + 8 })
      const place = placeMark({ kind, box, area, avoid, preferLeft: !desk && spVisibleAt(t0) && box.x >= spX - 4 })
      const layer = await painter.mark(
        S.markScene({ kind: place.kind, w: place.canvas.w, h: place.canvas.h, box: place.box, arrow: place.arrow, ms }),
        place.canvas.w,
        place.canvas.h,
        ms
      )
      annots.push({
        step: st.id,
        kind: place.kind,
        asked: kind,
        note: place.note,
        a: t0,
        b: t0 + ms / 1000,
        canvas: place.canvas,
        layer
      })
    }
    if (tpl.chapter.kind === 'lowerThird')
      for (const c of chapters)
        c.lower = await painter.clip(
          'lower-third',
          (S.lowerThirdScene ?? scene.lowerThirdScene)({
            index: c.index,
            total: chapters.length,
            title: c.title,
            ms: tpl.chapter.ms
          }),
          tpl.chapter.ms,
          { ...clipOpt, alpha: true, ...(S.lowerThird ?? scene.LOWER_THIRD), fitLines: 1 }
        )

    // 片头、章节卡（--transition card）、说明卡、片尾
    const endInfo = spec.end ?? { title: '完成', lines: [] }
    if (tpl.intro.kind === 'title')
      L.title = await painter.clip(
        'title',
        (S.titleScene ?? scene.titleScene)({
          title: spec.title,
          subtitle: spec.subtitle,
          kicker: tpl.intro.kicker,
          icon,
          who
        }),
        tpl.intro.ms,
        clipOpt
      )
    if (tpl.intro.kind === 'sting')
      L.title = await painter.clip(
        'sting',
        (S.stingScene ?? scene.stingScene)({
          title: spec.title,
          subtitle: spec.subtitle,
          kicker: tpl.intro.kicker,
          icon,
          who
        }),
        tpl.intro.ms,
        clipOpt
      )
    // 章节过渡：第 1 章紧跟标题卡，不插。card 现在渲染；其余过渡要用第一遍合成的画面，在第二遍渲染
    const carded = steps ? chapters.slice(L.title ? 1 : 0) : []
    for (const c of transition === 'card' ? carded : [])
      c.card = await painter.clip(
        'chapter',
        scene.chapterScene({ title: c.title, kicker: `第 ${c.index + 1} 步` }),
        TRANSITIONS.card.ms,
        clipOpt
      )
    const inserts = ev.filter((e) => e.type === 'card').map((e) => ({ ...e, s: sec(e.t) }))
    for (const c of inserts)
      c.layer = await painter.clip(
        'insert',
        (S.insertScene ?? scene.insertScene)({ title: c.title, lines: c.lines, files: c.files ?? [] }),
        c.ms ?? 2400,
        clipOpt
      )
    for (const s of speeds) s.layer = await painter.badge(s.f)
    // 片尾带二维码时至少停 5 秒，留出扫码的时间；署名的 outro.ms 优先
    const outroMs = who.outro.ms ?? (who.outro.qrcodes?.length ? Math.max(5000, tpl.outro.ms) : tpl.outro.ms)
    const outro = { title: endInfo.title ?? '完成', lines: endInfo.lines ?? [], icon, who }
    if (tpl.outro.kind === 'end')
      L.end = await painter.clip('end', (S.endScene ?? scene.endScene)(outro), outroMs, clipOpt)
    if (tpl.outro.kind === 'logo')
      L.end = await painter.clip('outro', (S.logoOutroScene ?? scene.logoOutroScene)(outro), outroMs, clipOpt)

    // ---------- 第一遍：composed.mp4 ----------
    const inputs = []
    const addImage = (file) => {
      inputs.push(['-i', path.relative(rd, file).split(path.sep).join('/')])
      return inputs.length
    }
    /** 一段时间内显示的输入：静态 PNG 循环 [a, b]，动画片段从 a 开始播放。返回输入序号 */
    const addTimed = (file, a, b) => {
      const f = path.relative(rd, file).split(path.sep).join('/')
      if (f.endsWith('.png'))
        inputs.push(['-loop', '1', '-framerate', String(FPS), '-t', Math.max(0.05, b - a).toFixed(3), '-i', f])
      else inputs.push(['-i', f])
      return inputs.length - 1
    }
    if (full) inputs.push(['-f', 'lavfi', '-i', `color=c=0xF1F4F8:s=${px(OW)}x${px(OH)}:r=${FPS}:d=${D.toFixed(3)}`])
    else
      inputs.push(['-loop', '1', '-framerate', String(FPS), '-t', D.toFixed(3), '-i', path.relative(rd, L.frame.file)])
    const filters = []
    let last = '0:v'
    let n = 0
    const overlayInput = (idx, x, y, enable, extra = '') => {
      const out = `v${++n}`
      filters.push(`[${last}][${idx}:v]overlay=x=${px(x)}:y=${px(y)}:enable='${enable}'${extra}[${out}]`)
      last = out
    }
    /**
     * 定时图层：从 a 显示到 b。fade 为真时进场淡入并上移 rise 像素、离场淡出（productive 动效）；
     * 动画片段自带进出场，只定位时间。
     */
    const overlayTimed = (file, x, y, a, b, { fade = true, fadeIn = true, rise = 0 } = {}) => {
      const idx = addTimed(file, a, b)
      const src = `t${++n}`
      const d = b - a
      const fades =
        fade && file.endsWith('.png')
          ? `${fadeIn ? `,fade=t=in:st=${a.toFixed(3)}:d=${Math.min(P_IN, d / 3).toFixed(3)}:alpha=1` : ''},fade=t=out:st=${Math.max(a, b - P_OUT).toFixed(3)}:d=${Math.min(P_OUT, d / 3).toFixed(3)}:alpha=1`
          : ''
      filters.push(`[${idx}:v]format=rgba,setpts=PTS-STARTPTS+${a.toFixed(3)}/TB${fades}[${src}]`)
      const yExpr = rise ? `'${px(y)}+${px(rise)}*max(0\\,1-(t-${a.toFixed(3)})/${P_IN})'` : px(y)
      const out = `v${++n}`
      filters.push(
        `[${last}][${src}]overlay=x=${px(x)}:y=${yExpr}:eof_action=pass:enable='between(t,${a.toFixed(3)},${b.toFixed(3)})'[${out}]`
      )
      last = out
    }
    const chain = (expr) => {
      const out = `v${++n}`
      filters.push(`[${last}]${expr}[${out}]`)
      last = out
    }
    filters.push(`[0:v]format=yuv420p[v0]`)
    last = 'v0'

    if (desk) {
      const v = tl.videos[0]
      inputs.push(['-i', rel(v.file)])
      const off = sec(v.firstFrame)
      const head =
        off >= 0 ? `setpts=PTS-STARTPTS+${off.toFixed(3)}/TB` : `trim=start=${(-off).toFixed(3)},setpts=PTS-STARTPTS`
      filters.push(`[1:v]${head},fps=${FPS},scale=${px(cw)}:${px(chh)}:flags=lanczos[scr]`)
      const out = `v${++n}`
      filters.push(`[${last}][scr]overlay=x=${px(x0)}:y=${px(y0)}:eof_action=pass[${out}]`)
      last = out
    }
    // 页面录像（非侧边栏）：按激活区间显示
    for (const v of desk ? [] : tl.videos.filter((v) => v.page !== dock)) {
      const spans = activeList.filter(([p]) => p === v.page).map(([, a, b]) => [a, b])
      if (!spans.length || !v.firstFrame) continue
      inputs.push(['-i', rel(v.file)])
      const idx = inputs.length - 1
      const off = sec(v.firstFrame)
      filters.push(
        `[${idx}:v]setpts=PTS-STARTPTS+${off.toFixed(3)}/TB,fps=${FPS},scale=${px(v.size.w * k)}:${px(v.size.h * k)}:flags=lanczos[p${idx}]`
      )
      const out = `v${++n}`
      filters.push(
        `[${last}][p${idx}]overlay=x=${px(cx)}:y=${px(cy)}:enable='${enableExpr(spans)}':eof_action=pass[${out}]`
      )
      last = out
    }
    // 侧边栏：宿主页与侧边栏之间的分隔区、标题条、录像
    if (!desk && spVideo?.firstFrame && spVisible.length) {
      const gx = cx + hostLastVp * k
      const gw = (W - SPW - hostLastVp) * k
      if (gw > 0.5)
        chain(
          `drawbox=x=${px(gx)}:y=${px(cy)}:w=${Math.max(1, px(gw))}:h=${px(chh)}:color=0xF3F4F6:t=fill:enable='${enableExpr(spVisible)}'`
        )
      chain(
        `drawbox=x=${px(gx + gw - 1)}:y=${px(cy)}:w=${px(1)}:h=${px(chh)}:color=0xD1D5DB:t=fill:enable='${enableExpr(spVisible)}'`
      )
      if (H - hostMinH > 0.5)
        chain(
          `drawbox=x=${px(cx)}:y=${px(cy + hostMinH * k)}:w=${px(hostLastVp * k)}:h=${px((H - hostMinH) * k) + px(1)}:color=0xFFFFFF:t=fill:enable='${enableExpr(spVisible)}'`
        )
      const o = origin(dock)
      chain(
        `drawbox=x=${px(o.x)}:y=${px(cy)}:w=${px(SPW * k)}:h=${px(chh)}:color=0xFFFFFF:t=fill:enable='${enableExpr(spVisible)}'`
      )
      if (L.spHeader && H - SPH > 0) overlayInput(addImage(L.spHeader.file) - 1, o.x, cy, enableExpr(spVisible))
      inputs.push(['-i', rel(spVideo.file)])
      const idx = inputs.length - 1
      filters.push(
        `[${idx}:v]setpts=PTS-STARTPTS+${sec(spVideo.firstFrame).toFixed(3)}/TB,fps=${FPS},scale=${px(SPW * k)}:${px(SPH * k)}:flags=lanczos[sp]`
      )
      const out = `v${++n}`
      filters.push(
        `[${last}][sp]overlay=x=${px(o.x)}:y=${px(o.y)}:enable='${enableExpr(spVisible)}':eof_action=pass[${out}]`
      )
      last = out
    }
    // 地址栏
    for (const u of framed ? urlSegs : [])
      overlayInput(addImage(u.layer.file) - 1, x0 + 18, y0 + (BAR - u.layer.h) / 2, enableExpr([[u.a, u.b]]))
    // 聚光灯、高亮框、点击波纹（随推近放大）
    for (const s of spots) overlayTimed(s.layer.file, 0, 0, s.a, s.b)
    for (const b of boxes) overlayTimed(b.layer.file, b.x, b.y, b.a, b.b)
    for (const m of annots.filter((m) => m.layer))
      overlayTimed(m.layer.file, m.canvas.x, m.canvas.y, m.a, Math.min(D, m.b), { fade: false })
    for (const c of drawClicks ? ev.filter((e) => e.type === 'click' && (!desk || e.sx !== undefined)) : []) {
      const p = desk ? sOut(c.sx, c.sy) : toOut(c.page, c.x, c.y)
      const t = sec(c.t)
      overlayTimed(L.ripple.file, p.x - L.ripple.w / 2, p.y - L.ripple.h / 2, t, t + L.ripple.ms / 1000, {
        fade: false
      })
    }
    // 推近
    if (zoom) chain(`${zoom.filter}:enable='${enableExpr(zoom.spans)}'`)
    // 上层：光标（坐标按推近轨迹换算，不随画面放大）、品牌条、字幕。步骤条在第二遍按录像段叠加
    if (!desk) {
      // 光标图片里尖端的位置
      const [tipX, tipY] = S.cursorTip ?? [6, 3]
      const cursorIdx = addImage(L.cursor.file) - 1
      // 原始光标轨迹：每次移动按 ease 插值，其余时间停在上次的终点
      const moves = ev
        .filter((e) => e.type === 'move')
        .map((m) => ({ a: sec(m.start), b: Math.max(sec(m.start) + 0.05, sec(m.end)), to: toOut(m.page, m.x, m.y) }))
      let from = { x: cx + cw * 0.62, y: cy + chh * 0.55 }
      const track = []
      for (const m of moves) {
        track.push({ ...m, from })
        from = m.to
      }
      let mi = 0
      let rest = { x: cx + cw * 0.62, y: cy + chh * 0.55 }
      // 光标坐标写成按帧时间 t 累加位移的表达式：x0 + Σ Δx·gte(t, tᵢ)。
      // 不用 sendcmd：命令在帧经过 sendcmd 时生效，与 overlay 实际处理的帧之间隔几帧取决于执行时序，两次合成的结果会不同
      const steps = []
      let prev = null
      for (let f = 0; f <= Math.ceil(D * FPS); f++) {
        const t = f / FPS
        while (mi < track.length && track[mi].b <= t) rest = track[mi++].to
        const m = track[mi]
        let p = rest
        if (m && t >= m.a) {
          const q = ease((t - m.a) / (m.b - m.a))
          p = { x: m.from.x + (m.to.x - m.from.x) * q, y: m.from.y + (m.to.y - m.from.y) * q }
        }
        if (zoom) p = zoom.map(t, p)
        const q = { t, x: px(p.x - tipX), y: px(p.y - tipY) }
        if (!prev || q.x !== prev.x || q.y !== prev.y) steps.push(q)
        prev = q
      }
      // ffmpeg 表达式的嵌套深度有上限，一条加法链超过约 98 项就无法解析：各项用括号组成平衡二叉树
      const sum = (a) =>
        a.length <= 8 ? a.join('+') : `(${sum(a.slice(0, a.length >> 1))})+(${sum(a.slice(a.length >> 1))})`
      const axis = (k) => {
        const terms = []
        for (let i = 1; i < steps.length; i++) {
          const d = steps[i][k] - steps[i - 1][k]
          if (d) terms.push(`${d}*gte(t\\,${(steps[i].t - 0.5 / FPS).toFixed(4)})`)
        }
        return terms.length ? `${steps[0][k]}+${sum(terms)}` : String(steps[0][k])
      }
      overlayInput(cursorIdx, 0, 0, '1')
      filters[filters.length - 1] = filters[filters.length - 1].replace(
        'overlay=x=0:y=0',
        `overlay=x='${axis('x')}':y='${axis('y')}'`
      )
    }
    for (const g of chipGaps) overlayTimed(g.layer.file, g.x, g.y, g.a, g.b)
    for (const c of captions) {
      if (c.layer.enter) {
        // 风格字幕：先播进场片段，结束时换成同样画面的静态图层；字幕很短时进场最多占一半时间
        const m = Math.min(c.layer.enter.ms / 1000, (c.e - c.s) / 2)
        overlayTimed(c.layer.enter.file, c.x, c.y, c.s, c.s + m, { fade: false })
        overlayTimed(c.layer.file, c.x, c.y, c.s + m, c.e, { fadeIn: false })
      } else overlayTimed(c.layer.file, c.x, c.y, c.s, c.e, { rise: 12 })
    }
    for (const c of chapters.filter((c) => c.lower)) {
      const a = lowerFrom(c)
      overlayTimed(
        c.lower.file,
        Math.max(BRAND.safe.x, cx + 24),
        capBottom - 2 * 34 * 1.45 - 24 - 16 - c.lower.h,
        a,
        a + c.lower.ms / 1000,
        { fade: false }
      )
    }
    const args = [
      '-y',
      '-v',
      'error',
      ...inputs.flat(),
      '-filter_complex',
      filters.join(';'),
      '-map',
      `[${last}]`,
      '-t',
      D.toFixed(3),
      ...ENC,
      'composed.mp4'
    ]
    fs.writeFileSync(path.join(rd, 'ffmpeg-pass1.txt'), args.join('\n'))
    console.log('合成第一遍（原始时间）...')
    run(ffmpeg, args, { cwd: rd })

    // ---------- 第二遍：切段、加速、插卡 ----------
    const start0 = chapters[0]?.s ?? 0
    const marks = [
      ...carded.map((c) => ({
        kind: 'chapter',
        s: c.s,
        file: c.card?.file,
        ms: c.card?.ms ?? transitionMs,
        title: c.title,
        index: c.index
      })),
      ...inserts.map((c) => ({ kind: 'insert', s: c.s, file: c.layer.file, ms: c.layer.ms, title: c.title })),
      ...speeds.map((s) => ({ kind: 'speed', s: s.a, ...s })),
      ...cuts.map((c) => ({ kind: 'cut', s: c.a, a: c.a, b: c.b }))
    ].sort((a, b) => a.s - b.s)
    const segs = L.title ? [{ kind: 'card', file: L.title.file, d: L.title.ms / 1000, title: spec.title }] : []
    let p = start0
    const pushVideo = (a, b, extra = {}) => segs.push({ kind: 'video', a, b, f: 1, ...extra })
    for (const m of marks) {
      if (m.kind === 'cut') {
        // 后台加载期间画面不变，只保留开头 0.2 秒承接上一段录像。剪切段紧接在卡片后面时，
        // 这 0.2 秒是空白页或上一章的画面，单独出现像闪了一下，不保留
        const rightAfterCard = (!segs.length || segs.at(-1).kind === 'card') && m.a - p < 0.3
        const a = rightAfterCard ? p : Math.max(p, m.a + 0.2)
        if (a - p > 0.05) pushVideo(p, a)
        p = Math.max(p, m.b)
      } else if (m.kind === 'speed') {
        const a = Math.max(p, m.a)
        if (a - p > 0.05) pushVideo(p, a)
        if (m.b - a > 0.3) pushVideo(a, m.b, { f: m.f, badge: m.layer })
        p = Math.max(p, m.b)
      } else {
        const s = Math.max(p, m.s)
        if (s - p > 0.05) pushVideo(p, s)
        const chapter = m.kind === 'chapter'
        segs.push({
          kind: 'card',
          file: m.file,
          d: m.ms / 1000,
          title: m.title,
          chapter: chapter ? m.s : undefined,
          transition: chapter ? transition : undefined,
          index: chapter ? m.index : undefined,
          // 不离开产品画面的过渡：首尾是相邻两段录像的画面，直接拼接，不交叉淡化
          seamless: chapter && transition !== 'card'
        })
        p = s
      }
    }
    // 最后一步是说明卡时，卡片之后的录像只是收尾的静止画面，直接接结束卡
    const lastCard = marks.findLast((m) => m.kind === 'insert')
    const endsWithCard = !!lastCard && !ev.some((e) => e.type === 'step-start' && sec(e.t) > lastCard.s)
    if (D - p > 0.05 && !endsWithCard) pushVideo(p, D, tpl.outro.kind === 'hold' ? { hold: tpl.outro.ms / 1000 } : {})
    if (L.end) segs.push({ kind: 'card', file: L.end.file, d: L.end.ms / 1000, title: 'end' })

    // 渲染不离开产品画面的章节过渡：取前一段录像的最后一帧和后一段录像的第一帧（第一遍合成的画面）。
    // 前后不是录像（例如紧挨说明卡）时，两帧用同一张
    const frameUrl = (t, name) => {
      run(
        ffmpeg,
        ['-y', '-v', 'error', '-ss', Math.max(0, t).toFixed(3), '-i', 'composed.mp4', '-frames:v', '1', name],
        {
          cwd: rd
        }
      )
      return `data:image/png;base64,${fs.readFileSync(path.join(rd, name)).toString('base64')}`
    }
    for (const [i, s] of segs.entries()) {
      if (!s.seamless) continue
      const prev = segs[i - 1]?.kind === 'video' ? segs[i - 1] : null
      const next = segs[i + 1]?.kind === 'video' ? segs[i + 1] : null
      const from = frameUrl(prev ? prev.b - 1 / FPS : (next?.a ?? s.chapter), `edge-${i}-a.png`)
      const to = next ? frameUrl(next.a, `edge-${i}-b.png`) : from
      const ms = s.d * 1000
      // 两帧里没有步骤条（第二遍才叠加），过渡片段自己画：前半段是上一章的，后半段是下一章的
      const bandHtml = band && {
        out: scene.stepBandHtml(titles, s.index - 1, { compact: chapters[s.index - 1].band.compact }),
        in: scene.stepBandHtml(titles, s.index, { compact: chapters[s.index].band.compact }),
        x: x0 + cw / 2 - OW / 2
      }
      const html =
        transition === 'style'
          ? S.transitionScene({ from, to, titles, current: s.index, ms })
          : transition === 'dim'
            ? scene.dimScene({ from, to, titles, current: s.index, ms, band: bandHtml })
            : scene.pullbackScene({
                from,
                to,
                win: { x: x0, y: y0, w: cw, h: chh + bar },
                radius: full ? 0 : BRAND.radius.window,
                titles,
                current: s.index,
                ms,
                band: bandHtml
              })
      s.file = (await painter.clip('transition', html, ms, clipOpt)).file
    }

    // 卡片与相邻段之间交叉淡化 XF 秒。卡片在过渡一侧复制首帧或末帧补长 XF 秒，补的时长正好被重叠抵消，
    // 各段在成片里的起点（s.o）、总时长和字幕时间都不变。录像与录像之间（加速段的分界）画面连续，硬切
    const XF = 0.25
    const segLen = (x) => (x.kind === 'card' ? x.d : (x.b - x.a) / x.f + (x.hold ?? 0))
    for (const [i, s] of segs.entries()) {
      const nx = segs[i + 1]
      if (!nx || s.seamless || nx.seamless) continue
      if ((s.kind !== 'card' && nx.kind !== 'card') || segLen(s) < XF + 0.05 || segLen(nx) < XF + 0.05) continue
      s.xfade = true
      if (s.kind === 'card') s.padEnd = XF
      else nx.padStart = XF
    }
    let o = 0
    for (const [i, s] of segs.entries()) {
      s.out = `seg-${String(i).padStart(3, '0')}.mp4`
      s.o = o
      if (s.kind === 'card') {
        const pad = [
          s.padStart ? `tpad=start_mode=clone:start_duration=${XF}` : '',
          s.padEnd ? `tpad=stop_mode=clone:stop_duration=${XF}` : ''
        ].filter(Boolean)
        run(
          ffmpeg,
          [
            '-y',
            '-v',
            'error',
            '-t',
            s.d.toFixed(3),
            '-i',
            path.relative(rd, s.file),
            '-vf',
            [...pad, 'format=yuv420p'].join(','),
            ...ENC,
            s.out
          ],
          { cwd: rd }
        )
        s.od = s.d
      } else {
        const hold = s.hold ? `,tpad=stop_mode=clone:stop_duration=${s.hold.toFixed(3)}` : ''
        const vf = `setpts=(PTS-STARTPTS)/${s.f},fps=${FPS}${hold}`
        const a = ['-y', '-v', 'error', '-ss', s.a.toFixed(3), '-to', s.b.toFixed(3), '-i', 'composed.mp4']
        const over = []
        if (s.badge) {
          // 倍速角标放在地址栏那一行的右端（桌面录制是标签栏那一行）；没有地址栏时放在网页区域右上角
          const [bx, by] =
            framed || desk
              ? [x0 + cw - 18 - s.badge.w, desk ? y0 + 12 : y0 + (BAR - s.badge.h) / 2]
              : [cx + (spVisibleAt(s.a) ? (W - SPW) * k : cw) - s.badge.w - 18, cy + 16]
          over.push({ file: s.badge.file, x: bx, y: by })
        }
        // 步骤条按录像段叠加：每段录像只属于一章。在第一遍按章节时间叠加时，
        // 切出的录像段末尾会多带一帧边界之后的画面，换章处的步骤条闪一下
        const ch = band ? chapterOf(s.a + 1e-3) : undefined
        if (ch) over.push({ file: ch.band.file, x: x0 + (cw - ch.band.w) / 2, y: scene.BAND.top })
        if (over.length) {
          for (const x of over) a.push('-i', path.relative(rd, x.file))
          const g = [
            `[0:v]${vf}[o0]`,
            ...over.map((x, j) => `[o${j}][${j + 1}:v]overlay=x=${px(x.x)}:y=${px(x.y)}[o${j + 1}]`)
          ]
          a.push('-filter_complex', g.join(';'), '-map', `[o${over.length}]`)
        } else a.push('-vf', vf)
        run(ffmpeg, [...a, ...ENC, s.out], { cwd: rd })
        s.od = (s.b - s.a) / s.f + (s.hold ?? 0)
      }
      o += s.od
    }
    // 原始时间 → 成片时间
    // 原始时刻正好落在两段录像的分界处时（章节开头的字幕），start 为真归入后一段，否则归入前一段
    const mapT = (t, start = false) => {
      for (const s of segs)
        if (s.kind === 'video' && t >= s.a - 1e-6 && (start ? t < s.b - 1e-6 : t <= s.b + 1e-6))
          return s.o + (t - s.a) / s.f
      const next = segs.find((s) => s.kind === 'video' && s.a > t)
      return next ? next.o : o
    }
    // 有章节过渡的章节从过渡片段开始，其余章节从章节开始处的录像开始
    const chapterOut = chapters.map((c) => {
      const card = segs.find((s) => s.chapter === c.s)
      return { title: c.title, o: card ? card.o : mapT(c.s, true) }
    })
    const meta = [';FFMETADATA1']
    for (const [i, c] of chapterOut.entries()) {
      const end = chapterOut[i + 1]?.o ?? o
      meta.push('[CHAPTER]', 'TIMEBASE=1/1000', `START=${r(c.o * 1000)}`, `END=${r(end * 1000)}`, `title=${c.title}`)
    }
    fs.writeFileSync(path.join(rd, 'chapters.ffmeta'), meta.join('\n') + '\n')
    // 拼接：每个 xfade 的 offset 是已拼接部分的实际时长（含补长）减去 XF。
    // xfade 要求两路输入的时间基相同，concat 的输出与片段文件的时间基不同，各段先统一时间基
    const graph = segs.map((_, i) => `[${i}:v]fps=${FPS},settb=AVTB[s${i}]`)
    let cur = 's0'
    let curLen = 0
    for (const [i, s] of segs.entries()) {
      const len = (s.padStart ?? 0) + s.od + (s.padEnd ?? 0)
      if (i === 0) {
        curLen = len
        continue
      }
      const out = `x${i}`
      if (segs[i - 1].xfade) {
        graph.push(`[${cur}][s${i}]xfade=transition=fade:duration=${XF}:offset=${(curLen - XF).toFixed(3)}[${out}]`)
        curLen += len - XF
      } else {
        graph.push(`[${cur}][s${i}]concat=n=2:v=1:a=0[${out}]`)
        curLen += len
      }
      cur = out
    }
    run(
      ffmpeg,
      [
        '-y',
        '-v',
        'error',
        ...segs.flatMap((s) => ['-i', s.out]),
        '-i',
        'chapters.ffmeta',
        '-filter_complex',
        graph.join(';'),
        '-map',
        `[${cur}]`,
        '-map_metadata',
        String(segs.length),
        '-map_chapters',
        String(segs.length),
        ...encFinal(crf),
        '-movflags',
        '+faststart',
        '../final.mp4'
      ],
      { cwd: rd }
    )

    const outCaps = captions.map((c) => ({
      text: c.text,
      start: mapT(c.s, true),
      end: mapT(c.e),
      rect: { x: c.x, y: c.y, w: c.w, h: c.h }
    }))
    fs.writeFileSync(
      path.join(runDir, 'final.srt'),
      outCaps.map((c, i) => `${i + 1}\n${srtTime(c.start)} --> ${srtTime(c.end)}\n${c.text}\n`).join('\n')
    )
    const mmss = (s) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}`
    fs.writeFileSync(
      path.join(runDir, 'chapters.txt'),
      chapterOut.map((c) => `${mmss(c.o)} ${c.title}`).join('\n') + '\n'
    )
    // 文字版：静音视频的文本替代
    const transcript = [`# ${spec.title}`, '', spec.subtitle ? `${spec.subtitle}\n` : '']
    for (const ch of spec.chapters) {
      transcript.push(`## ${ch.title}`, '')
      for (const st of ch.steps) {
        if (st.do === 'card')
          transcript.push(`- 【说明】${st.title}${(st.lines ?? []).length ? '：' + st.lines.join('；') : ''}`)
        if (st.do === 'loadUnpacked' && !desk)
          transcript.push('- 【说明】在弹出的窗口中选中解压目录（直接包含 manifest.json 的那一层）')
        if (st.say) transcript.push(`- ${st.say}${st.do === 'ask' ? `（输入：${st.text}）` : ''}`)
        if (st.do === 'ask') {
          const a = (tl.answers ?? []).find((x) => x.step === st.id)
          if (a?.answer)
            transcript.push(
              `- AI 的回答：${a.answer.replace(/\s+/g, ' ').slice(0, 300)}${a.answer.length > 300 ? '…' : ''}`
            )
        }
      }
      transcript.push('')
    }
    if (spec.end) transcript.push(`## ${spec.end.title}`, '', ...(spec.end.lines ?? []).map((l) => `- ${l}`), '')
    if (L.end) {
      const info = [
        who.slogan,
        ...(who.outro.contacts ?? []),
        ...(who.outro.qrcodes ?? []).map((q) => `二维码：${q.label}`)
      ].filter(Boolean)
      if (info.length) transcript.push(`## ${who.name}`, '', ...info.map((l) => `- ${l}`), '')
    }
    fs.writeFileSync(path.join(runDir, 'transcript.md'), transcript.join('\n'))

    // 缩略图拼板：片头动画结束时、每步结束前 0.4 秒、片尾动画结束时各取一帧
    const sheet = path.join(rd, 'sheet')
    fs.mkdirSync(sheet, { recursive: true })
    const frames = []
    // 只有模板带片头、片尾时才标；doc-clip 首尾的 card 是说明卡
    const headCard = tpl.intro.kind !== 'none' && segs[0]?.kind === 'card' ? segs[0] : null
    const tailCard = tpl.outro.kind !== 'hold' && segs.at(-1)?.kind === 'card' && segs.length > 1 ? segs.at(-1) : null
    if (headCard) frames.push({ label: '片头', t: headCard.o + headCard.d - 0.4 })
    // 封面。doc-clip 没有片头，第一帧就是产品画面，用它做 poster；其余模板按风格设计三种比例的封面，
    // 画面取录制时的截图（shots/，网页与同屏的侧边栏并排），默认取最后一个 ask 步骤（没有时取最后一步）
    const covers = []
    if (tpl.intro.kind === 'none') {
      run(
        ffmpeg,
        ['-y', '-v', 'error', '-ss', '0', '-i', '../final.mp4', '-frames:v', '1', '-q:v', '3', '../cover.jpg'],
        {
          cwd: rd
        }
      )
      covers.push({ file: 'cover.jpg', w: px(OW), h: px(OH), kind: 'frame' })
    } else {
      // 只考虑截图文件确实存在的步骤（截图失败时 run-report 里仍有路径）
      const withShots = report.steps.filter((x) => x.ok && x.shots?.some((f) => fs.existsSync(path.join(runDir, f))))
      const asks = spec.chapters.flatMap((c) => c.steps).filter((x) => x.do === 'ask')
      const lastAsk = withShots.findLast((x) => asks.some((a) => a.id === x.id))
      const picked = cover.step && withShots.find((x) => x.id === cover.step)
      if (cover.step && !picked) console.log(`WARN 封面指定的步骤 ${cover.step} 没有截图，改用默认的步骤`)
      const coverStep = picked || lastAsk || withShots.at(-1)
      const shots = (coverStep?.shots ?? [])
        .filter((f) => fs.existsSync(path.join(runDir, f)))
        .sort((a, b) => Number(a.endsWith(`-${dock}.png`)) - Number(b.endsWith(`-${dock}.png`)))
        .map((f) => {
          const buf = fs.readFileSync(path.join(runDir, f))
          // PNG 的宽高在 IHDR 块（第 16–23 字节）
          return {
            src: `data:image/png;base64,${buf.toString('base64')}`,
            w: buf.readUInt32BE(16),
            h: buf.readUInt32BE(20)
          }
        })
      const coverScene = S.coverScene ?? STYLES.studio.coverScene
      for (const [file, w, h] of [
        ['cover.jpg', OW, OH],
        ['cover-3x4.jpg', 1080, 1440],
        ['cover-wide.jpg', 1880, 800]
      ]) {
        const html = coverScene({
          w,
          h,
          title: cover.title ?? spec.title,
          subtitle: spec.subtitle,
          kicker: tpl.intro.kicker,
          shots,
          icon,
          who
        })
        const fit = await painter.still(path.join(runDir, file), html, w, h)
        const warn =
          fit && (fit.over || fit.lines > fit.maxLines)
            ? `封面标题「${fit.text}」在 ${file} 上放不下（${fit.over ? '超出宽度' : `占 ${fit.lines} 行`}），重新 render 时加 --cover-title 写一个 16 字以内的短标题`
            : !shots.length
              ? `${file} 没有产品截图（所有步骤的截图都不可用），只有标题`
              : undefined
        if (warn) console.log(`WARN ${warn}`)
        covers.push({ file, w: px(w), h: px(h), step: coverStep?.id, ...(warn && { warn }) })
      }
    }
    for (const e of ev.filter((e) => e.type === 'step-end')) frames.push({ label: e.id, t: mapT(sec(e.t) - 0.4) })
    if (tailCard) frames.push({ label: '片尾', t: tailCard.o + tailCard.d - 0.4 })
    for (const [i, s] of frames.entries())
      run(
        ffmpeg,
        [
          '-y',
          '-v',
          'error',
          '-ss',
          Math.max(0, s.t).toFixed(3),
          '-i',
          '../final.mp4',
          '-frames:v',
          '1',
          '-vf',
          'scale=960:-2',
          `sheet/${String(i + 1).padStart(2, '0')}.jpg`
        ],
        { cwd: rd }
      )
    const cols = 3
    const rows = Math.ceil(frames.length / cols)
    if (frames.length)
      run(
        ffmpeg,
        [
          '-y',
          '-v',
          'error',
          '-framerate',
          '1',
          '-i',
          'sheet/%02d.jpg',
          '-vf',
          `tile=${cols}x${rows}:padding=6:margin=6:color=white`,
          '-frames:v',
          '1',
          '../contact.jpg'
        ],
        { cwd: rd }
      )
    fs.writeFileSync(
      path.join(runDir, 'contact.md'),
      frames.map((s, i) => `${i + 1}. ${s.label} @ ${s.t.toFixed(1)}s`).join('\n') + '\n'
    )

    const out = {
      final: 'final.mp4',
      duration: o,
      template: spec.template ?? 'tutorial',
      ...(spec.brand && { brand: spec.brand }),
      style: S.name,
      // 用 --spec 合成时记下改过的分镜，qa 按它检查
      ...(opts.spec !== undefined && { spec }),
      // 成片的像素尺寸与编码质量；geometry 及以下的坐标都是版式坐标（1920×1080），乘 output.scale 是成片像素
      output: { width: px(OW), height: px(OH), scale: X, crf },
      geometry: { k, cx, cy, cw, ch: chh, x0, y0 },
      // tutorial 的步骤指示和章节过渡（render 的 --indicator、--transition）
      ...(steps && { look: { indicator, transition } }),
      // 推近镜头（成片时间）与推近框（成片坐标，推近前的画面里取这块区域放大到全画面）
      zooms: shots.map((z) => ({
        step: z.step,
        kind: z.kind,
        start: mapT(z.a - z.dur),
        end: mapT(z.b + z.dur),
        rect: z.rect
      })),
      // 写了 focus: "zoom" 却没有推近的步骤和原因
      zoomDropped: shots.dropped ?? [],
      spotlights: spots.map((x) => ({ step: x.step, start: mapT(x.a), end: mapT(x.b) })),
      // 标注（成片时间）。asked 是分镜写的 mark，kind 是实际画的（放不下箭头时改成强调圈，note 写原因）；
      // dropped 是没有画出来的原因
      marks: annots.map((m) => ({
        step: m.step,
        kind: m.kind,
        ...(m.asked && m.asked !== m.kind && { asked: m.asked }),
        ...(m.note && { note: m.note }),
        ...(m.dropped ? { dropped: m.dropped } : { start: mapT(m.a), end: mapT(m.b) })
      })),
      covers,
      // 每步结束的成片时间，qa 用它把黑屏、静止的时间对应到步骤
      steps: ev
        .filter((e) => e.type === 'step-end')
        .map((e) => {
          const start = ev.findLast((x) => x.type === 'step-start' && x.id === e.id && x.t <= e.t)
          return { id: e.id, start: start ? mapT(sec(start.t)) : undefined, end: mapT(sec(e.t)) }
        }),

      segments: segs.map(({ file, badge, ...s }) => ({ ...s, badge: badge ? true : undefined })),
      captions: outCaps,
      chapters: chapterOut,
      speeds: speeds.map(({ layer, ...s }) => s),
      // 光标移动与点击的成片时间段。ffmpeg 的 freezedetect 对光标这种小面积变化不敏感，qa 用它扣除有光标活动的时间
      activity: ev
        .filter((e) => ['move', 'click', 'highlight'].includes(e.type))
        .map((e) =>
          e.type === 'move'
            ? [mapT(sec(e.start)), mapT(sec(e.end))]
            : e.type === 'highlight'
              ? [mapT(sec(e.t)), mapT(sec(e.t)) + 0.4]
              : [mapT(sec(e.t)) - 0.3, mapT(sec(e.t)) + 0.5]
        )
    }
    fs.writeFileSync(path.join(runDir, 'render.json'), JSON.stringify(out, null, 2))
    console.log(`成片：${path.join(runDir, 'final.mp4')}（${o.toFixed(1)} 秒）`)
    console.log(
      `风格：${S.name}；字幕：final.srt；章节：chapters.txt；文字版：transcript.md；缩略图：contact.jpg；封面：${covers.map((c) => c.file).join('、')}`
    )
    console.log(`下一步：${tvCmd('qa', runDir)}`)
    return 0
  } finally {
    await painter.close()
  }
}
