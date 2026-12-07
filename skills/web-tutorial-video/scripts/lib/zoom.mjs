// 自动推近：从录制时间线推出推近镜头，生成 ffmpeg perspective 滤镜。时间都是原始时间（秒），坐标是成片像素。
// 触发：type 步骤的输入框；ask 回答出现后的回答区；宣传片里 click 步骤点击的小目标；focus 为 "zoom" 的步骤。
// 约束：推近框包含目标框；推近后目标不落进字幕区，也不落进画面顶部的步骤条；镜头不跨加速段、剪切段、章节开始和页面切换；
// 每章最多 MAX_PER_CHAPTER 个；相邻步骤在同一页面上间隔太短的两个镜头直接平移过去。
import { BRAND } from './brand.mjs'

const OW = 1920
const OH = 1080
const PAD = 28
const MIN_SCALE = 1.15
const MIN_HOLD = 1.0
const MERGE_GAP = 3
const MAX_PER_CHAPTER = 2
const PRIORITY = { zoom: 0, answer: 1, type: 2, small: 3 }

export const zoomMs = (scale) => BRAND.motion.zoom.baseMs + BRAND.motion.zoom.perLnMs * Math.log(scale)

const inside = (box, rect) => {
  const x = box.x + box.w / 2
  const y = box.y + box.h / 2
  return x >= rect.x && x <= rect.x + rect.w && y >= rect.y && y <= rect.y + rect.h
}

/**
 * 以目标框为中心、按倍数取推近框，框内含目标框和留白，并夹在画面内。放不下时降低倍数，低于 MIN_SCALE 返回 null。
 * frame 是目标所在弹窗的边框：水平、垂直方向分别处理，推近框比弹窗宽（高）时在这个方向上居中对准弹窗，
 * 否则尽量不超出弹窗的这两条边，推近弹窗边上的按钮时不切掉半个弹窗、另一侧露出弹窗外的背景
 */
export function focusRect(box, scale, frame) {
  const s = Math.min(scale, OW / (box.w + 2 * PAD), OH / (box.h + 2 * PAD))
  if (s < MIN_SCALE) return null
  const w = OW / s
  const h = OH / s
  let cx = box.x + box.w / 2 - w / 2
  let cy = box.y + box.h / 2 - h / 2
  if (frame) {
    cx = frame.w <= w ? frame.x + frame.w / 2 - w / 2 : Math.min(Math.max(cx, frame.x), frame.x + frame.w - w)
    cx = Math.min(Math.max(cx, box.x + box.w + PAD - w), box.x - PAD)
    cy = frame.h <= h ? frame.y + frame.h / 2 - h / 2 : Math.min(Math.max(cy, frame.y), frame.y + frame.h - h)
    cy = Math.min(Math.max(cy, box.y + box.h + PAD - h), box.y - PAD)
  }
  const x = Math.min(Math.max(cx, 0), OW - w)
  const y = Math.min(Math.max(cy, 0), OH - h)
  return { x, y, w, h, s }
}

/**
 * 推近后目标不能被字幕盖住（frame 见 focusRect）。bands 是镜头期间各条字幕的水平范围 [x0, x1]（成片 x）：
 * 推近后的目标与这些范围都不重叠时不用避让；重叠时目标下沿要在字幕区上沿之上，居中放不下就把推近框下移，
 * 让目标贴近字幕区；下移后目标上沿出框时降低倍数再试，低于 MIN_SCALE 返回 null。
 * topReserve 是画面顶部不随推近放大的图层（步骤条）的下沿：推近后目标上沿要在它之下，推近框相应上移
 */
export function fitAboveCaption(box, scale, captionTop, bands = [[0, OW]], topReserve = 0, frame) {
  for (let i = 0; scale - 0.05 * i > MIN_SCALE - 0.05; i++) {
    const rect = focusRect(box, Math.max(scale - 0.05 * i, MIN_SCALE), frame)
    if (!rect) return null
    if (topReserve) {
      const yMax = box.y - topReserve / rect.s
      if (rect.y > yMax) {
        if (yMax < 0) continue
        rect.y = yMax
      }
    }
    const X0 = (box.x - rect.x) * rect.s - PAD
    const X1 = (box.x + box.w - rect.x) * rect.s + PAD
    if (!bands.some(([x0, x1]) => X0 < x1 && x0 < X1)) return rect
    const yMin = box.y + box.h - captionTop / rect.s
    if (rect.y < yMin) {
      if (yMin > box.y - PAD / 2 || yMin + rect.h > OH) continue
      // 下移后目标上沿进了步骤条时，两个约束同时满足不了，降低倍数再试
      if (topReserve && yMin > box.y - topReserve / rect.s) continue
      rect.y = yMin
    }
    return rect
  }
  return null
}

/**
 * @param o.steps 步骤 [{id, chapter, do, focus, a, b}]，a/b 是步骤开始、结束的原始时间
 * @param o.targets [{step, kind: 'type'|'answer'|'small'|'click', t, box(成片坐标), page, frame?(目标所在弹窗，成片坐标)}]
 * @param o.blocked 不能推近的区间 [[a, b]]：加速段、剪切段
 * @param o.bounds 镜头不能跨过的时刻：章节开始、页面切换
 * @param o.captionTop 字幕区上沿（成片 y），推近后目标与字幕水平重叠时，目标下沿不能低于它
 * @param o.captions 字幕 [{s, e, x0, x1}]：显示时间（原始时间）和水平范围（成片 x，可取上界）
 * @param o.topReserve 画面顶部步骤条的下沿（成片 y），没有步骤条时为 0
 * @param o.tpl 模板的 zoom 配置
 * @param o.dock 停靠面板的页面名（产品适配层的 dock）：目标在停靠面板里时用 tpl.sidepanelScale
 * @returns 镜头列表；属性 dropped 列出写了 focus: "zoom" 却没有推近的步骤 [{step, reason}]
 */
export function planZoom({ dock, steps, targets, blocked, bounds, captionTop, captions = [], topReserve = 0, tpl, D }) {
  const stepOf = new Map(steps.map((s) => [s.id, s]))
  const shots = []
  // 写了 focus: "zoom" 的步骤最后停在哪一关，用于提示执行模型
  const why = new Map(steps.filter((s) => s.focus === 'zoom').map((s) => [s.id, '这一步没有记录到目标位置']))
  for (const g of targets) {
    const st = stepOf.get(g.step)
    if (!st || st.focus === 'off' || st.focus === 'spotlight') continue
    let kind = g.kind
    if (st.focus === 'zoom') kind = 'zoom'
    else if (kind === 'small' && !tpl.onClickSmall) continue
    else if (kind === 'click') continue
    const bands = captions.filter((c) => c.s < g.t + 3 && c.e > g.t - 1.5).map((c) => [c.x0, c.x1])
    const scale = g.page === dock ? tpl.sidepanelScale : tpl.scale
    const rect = fitAboveCaption(g.box, scale, captionTop, bands, topReserve, g.frame)
    if (!rect) {
      if (why.has(g.step)) why.set(g.step, '目标在画面底部，推近后会被字幕盖住')
      continue
    }
    const dur = zoomMs(rect.s) / 1000
    let a
    let b
    // 下一步点击推近框里的目标时（先悬停讲解、再点击），镜头保持到点击之后
    const next = steps[steps.indexOf(st) + 1]
    const click =
      next?.do === 'click' && next.chapter === st.chapter ? targets.find((x) => x.step === next.id) : undefined
    const clickIn = click && inside(click.box, rect) ? click.t + 0.1 : 0
    if (kind === 'small' || (st.do === 'click' && g.kind !== 'type')) {
      // 点击前推到位，点击后马上拉回：点击打开的弹窗、菜单或新页面在全画面里出现
      a = g.t - 1.0
      b = Math.max(g.t + 0.1, clickIn)
    } else {
      a = g.t - (kind === 'answer' ? 0.2 : 0.4)
      // 回答后面紧跟的 pause 通常在讲回答内容，镜头保持到它结束
      const readOn = kind === 'answer' && next?.do === 'pause' && next.chapter === st.chapter ? next.b : 0
      const hold = kind === 'answer' ? 2.6 : 1.2
      b = Math.max(g.t + hold, kind === 'type' ? st.b + 0.4 : 0, readOn, clickIn)
    }
    // 点击后的拉回要快速起步：点击打开的弹窗约 0.1–0.2 秒后出现，两端减速的曲线这时几乎还没动，弹窗被裁
    const quickOut = clickIn > 0 || kind === 'small' || (st.do === 'click' && g.kind !== 'type')
    shots.push({ step: g.step, chapter: st.chapter, page: g.page, kind, t: g.t, a, b, rect, dur, quickOut })
  }
  // 裁掉与加速段、剪切段重叠的部分；镜头不跨章节开始和页面切换
  const fitted = []
  for (const s of shots) {
    let { a, b } = s
    for (const [x, y] of blocked) {
      if (b + s.dur <= x || a - s.dur >= y) continue
      if (s.t <= x) b = Math.min(b, x - s.dur)
      else a = Math.max(a, y + s.dur)
    }
    // 目标在加速段或品牌条期间出现时，镜头推迟到它们结束后开始，停留时间从那时算起。
    // 小目标要在点击前推到位，推迟到点击之后就没有意义，放弃这个镜头
    const clickShot = s.kind === 'small' || stepOf.get(s.step).do === 'click'
    if (a > s.a) {
      if (clickShot && a > s.t - 0.3) {
        if (why.has(s.step)) why.set(s.step, '加速段或品牌条结束时已经到了点击的时刻，来不及在点击前推近')
        continue
      }
      b = Math.max(b, a + MIN_HOLD - (clickShot ? 0.4 : 0))
    }
    const before = bounds.filter((c) => c <= s.t + 1e-3).at(-1) ?? 0
    const after = bounds.find((c) => c > s.t + 1e-3) ?? D
    a = Math.max(a, before + s.dur + 0.05)
    b = Math.min(b, after - s.dur - 0.1, D - s.dur)
    // 点击类镜头看的是点击那一下，点击后紧跟加速段或章节开始时允许停留得短一些
    if (b - a >= MIN_HOLD - (clickShot ? 0.4 : 0)) fitted.push({ ...s, a, b })
    else if (why.has(s.step)) why.set(s.step, '目标出现时离章节开始、页面切换或加速段太近，留不出镜头时间')
  }
  // 每章按优先级保留，镜头之间不重叠（含推入与拉回）
  const keep = []
  for (const ch of [...new Set(fitted.map((s) => s.chapter))]) {
    const list = fitted.filter((s) => s.chapter === ch).sort((x, y) => PRIORITY[x.kind] - PRIORITY[y.kind] || x.a - y.a)
    const chosen = []
    for (const s of list) {
      if (chosen.length >= MAX_PER_CHAPTER) {
        if (why.has(s.step)) why.set(s.step, `这一章已有 ${MAX_PER_CHAPTER} 个推近镜头`)
        continue
      }
      if (chosen.some((c) => s.a - s.dur < c.b + c.dur && c.a - c.dur < s.b + s.dur)) {
        if (why.has(s.step)) why.set(s.step, '和同一章的另一个推近镜头时间重叠')
        continue
      }
      chosen.push(s)
    }
    keep.push(...chosen)
  }
  keep.sort((x, y) => x.a - y.a)
  // 相邻步骤的两个镜头在同一页面上、间隔小于 MERGE_GAP 秒、中间没有章节开始、页面切换、加速段和剪切段时，直接平移过去。
  // 中间隔着其他步骤时先拉回全景：中间的步骤通常在展示整页的变化
  const order = (id) => steps.indexOf(stepOf.get(id))
  for (const [i, s] of keep.entries()) {
    const prev = keep[i - 1]
    s.pan =
      !!prev &&
      order(s.step) - order(prev.step) <= 1 &&
      prev.page === s.page &&
      s.a - prev.b < MERGE_GAP &&
      !bounds.some((c) => c > prev.b && c < s.a) &&
      !blocked.some(([x, y]) => x < s.a && y > prev.b)
  }
  for (const s of keep) why.delete(s.step)
  keep.dropped = [...why].map(([step, reason]) => ({ step, reason }))
  return keep
}

// 从全景推入用 easeOutQuart（快速起步、平稳到位）；镜头之间的平移两端都减速，用 easeInOutCubic；
// 拉回同样两端减速，点击后的拉回用 easeOutCubic（快速起步）
const EASE = {
  in: { f: (u) => 1 - Math.pow(1 - u, 4), expr: (u) => `(1-pow(1-${u},4))` },
  out: { f: (u) => 1 - Math.pow(1 - u, 3), expr: (u) => `(1-pow(1-${u},3))` },
  inOut: {
    f: (u) => (u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2),
    expr: (u) => `if(lt(${u},0.5),4*pow(${u},3),1-pow(2-2*${u},3)/2)`
  }
}
const KEYS = ['x', 'y', 'w', 'h']

/**
 * 镜头列表 → perspective 滤镜。镜头带 pan 时从上一个镜头直接平移过去，否则先拉回全画面。
 * 镜头框是版式坐标（1920×1080），滤镜里的坐标乘 scale 换成成片像素；map 仍返回版式坐标。
 * 返回 { filter, spans: 滤镜生效区间, map(t, p): 原画面坐标 → 推近后坐标 }；没有镜头时返回 null。
 */
export function perspectiveFilter(shots, fps, scale = 1) {
  if (!shots.length) return null
  const full = { x: 0, y: 0, w: OW, h: OH }
  // 每段过渡：[开始, 结束, 起始框, 目标框]；两段之间保持上一段的目标框
  const moves = []
  for (const [i, s] of shots.entries()) {
    const prev = shots[i - 1]
    const pan = s.pan
    const start = pan ? Math.max(prev.b, s.a - s.dur) : s.a - s.dur
    moves.push([start, s.a, pan ? prev.rect : full, s.rect, pan ? 'inOut' : 'in'])
    const next = shots[i + 1]
    if (!next?.pan) moves.push([s.b, s.b + s.dur, s.rect, full, s.quickOut ? 'out' : 'inOut'])
  }
  const rectAt = (t) => {
    let cur = full
    for (const [a, b, f, to, ease] of moves) {
      if (t < a) return cur
      if (t < b) {
        const p = EASE[ease].f((t - a) / (b - a))
        return Object.fromEntries(KEYS.map((k) => [k, f[k] + (to[k] - f[k]) * p]))
      }
      cur = to
    }
    return cur
  }
  const T = `((in-1)/${fps})`
  // 与 rectAt 相同的分段函数：从最后一段往前嵌套
  const c = (v) => (v * scale).toFixed(2)
  const chain = (k) => {
    let expr = c(moves.at(-1)[3][k])
    for (let i = moves.length - 1; i >= 0; i--) {
      const [a, b, f, t, ease] = moves[i]
      const p = EASE[ease].expr(`((${T}-${a.toFixed(3)})/${(b - a).toFixed(3)})`)
      expr = `if(lt(${T},${b.toFixed(3)}),(${c(f[k])}+${c(t[k] - f[k])}*${p}),${expr})`
      const before = i === 0 ? full[k] : moves[i - 1][3][k]
      expr = `if(lt(${T},${a.toFixed(3)}),${c(before)},${expr})`
    }
    return expr
  }
  const L = chain('x')
  const Tp = chain('y')
  const R = `(${L})+(${chain('w')})`
  const B = `(${Tp})+(${chain('h')})`
  const q = (e) => `'${e}'`
  const filter = `perspective=x0=${q(L)}:y0=${q(Tp)}:x1=${q(R)}:y1=${q(Tp)}:x2=${q(L)}:y2=${q(B)}:x3=${q(R)}:y3=${q(B)}:interpolation=cubic:eval=frame`
  // 生效区间：从全画面推入开始，到拉回全画面结束（中间的停留与平移都在区间内）
  const spans = []
  for (const [a, b, f, to] of moves) {
    if (f === full) spans.push([a, b])
    else spans.at(-1)[1] = b
    if (to === full) spans.at(-1)[1] = b
  }
  // 区间外 perspective 不生效，map 也返回原坐标
  const map = (t, p) => {
    if (!spans.some(([a, b]) => t >= a && t <= b)) return p
    const z = rectAt(t)
    return { x: ((p.x - z.x) * OW) / z.w, y: ((p.y - z.y) * OH) / z.h }
  }
  return { filter, spans, map }
}
