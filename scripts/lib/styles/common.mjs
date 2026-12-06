// 风格模块共用的工具：页面骨架、截图摆放、逐字出现、SVG 描线。
// 风格只决定「怎么画」：片头片尾、字幕、转场、标注和封面的 HTML。时刻和位置由 render.mjs 按时间线计算。
// 动画只能用 CSS @keyframes（逐帧渲染按 currentTime 取帧，见 motion.mjs）：不用 JS 定时器、Math.random()、GIF。
import { fontFaces } from '../brand.mjs'
import { KEYFRAMES, WRAP_CSS, esc } from '../scenes.mjs'

export const OW = 1920
export const OH = 1080

/**
 * 风格页面：body 外层是风格背景（transparent 时透明），加载风格字体和共用 keyframes。
 * css 是风格自己的样式和 keyframes
 */
export function stylePage(style, body, { transparent = false, w = OW, h = OH, css = '' } = {}) {
  return `<html><head><meta charset="utf-8"><style>
${fontFaces(style.fonts)}
html,body{margin:0;width:${w}px;height:${h}px;overflow:hidden;background:${transparent ? 'transparent' : style.bg};
font-family:${style.font};-webkit-font-smoothing:antialiased}
.c{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;${WRAP_CSS}}
.visor,.eye{transform-box:fill-box;transform-origin:center}
${KEYFRAMES}
${style.css ?? ''}
${css}
</style></head><body>${body}</body></html>`
}

/** animation 简写：名字、时长、缓动、开始时刻，填充模式 both */
export const anim = (name, ms, easing, delay = 0) => `animation:${name} ${ms}ms ${easing} ${delay}ms both`

/**
 * 产品截图并排（网页 + 侧边栏），等高，整体缩放到 maxW × maxH 以内。
 * shots: [{ src, w, h }]。返回 { html, w, h }：html 是一个 flex 行，宽高为缩放后的尺寸
 */
export function shotRow(shots, maxW, maxH, { gap = 0, divider = '#d1d5db' } = {}) {
  if (!shots.length) return { html: '', w: 0, h: 0 }
  const H0 = Math.max(...shots.map((s) => s.h))
  const W0 = shots.reduce((a, s) => a + (s.w * H0) / s.h, 0) + gap * (shots.length - 1)
  const k = Math.min(maxW / W0, maxH / H0)
  const h = Math.round(H0 * k)
  const imgs = shots
    .map(
      (s, i) =>
        `<img src="${s.src}" style="display:block;height:${h}px;width:${Math.round((s.w * H0 * k) / s.h)}px;${
          i ? `border-left:1px solid ${divider}` : ''
        }">`
    )
    .join(gap ? `<div style="width:${Math.round(gap * k)}px"></div>` : '')
  return { html: `<div style="display:flex;align-items:flex-start">${imgs}</div>`, w: Math.round(W0 * k), h }
}

const SEG = new Intl.Segmenter('zh', { granularity: 'grapheme' })
/** 按用户看到的字符拆分：组合 emoji、带附加符的字母各算一个 */
export const graphemes = (s) => Array.from(SEG.segment(String(s)), (x) => x.segment)

/**
 * 逐字出现：把 breakable() 的 HTML 里每个字符包进带延迟的 span（标签和实体原样保留，断行位置不变）。
 * 返回 { html, n }，n 是字符数。每个 span 的 class 是 cls，延迟为 start + i × step 毫秒
 */
export function perChar(html, { cls = 'ch', start = 0, step = 30 } = {}) {
  let i = 0
  const out = html
    .split(/(<[^>]+>|&[a-z]+;)/)
    .map((part, j) => {
      if (j % 2) {
        if (part.startsWith('&'))
          return `<span class="${cls}" style="animation-delay:${start + step * i++}ms">${part}</span>`
        return part
      }
      return graphemes(part)
        .map((c) => `<span class="${cls}" style="animation-delay:${start + step * i++}ms">${c}</span>`)
        .join('')
    })
    .join('')
  return { html: out, n: i }
}

/** SVG 描线：pathLength 归一化为 1，dashoffset 从 1 到 0。返回 path 的 style 片段 */
export const drawOn = (ms, delay, easing = 'cubic-bezier(.3,.1,.3,1)') =>
  `stroke-dasharray:1;stroke-dashoffset:1;animation:draw ${ms}ms ${easing} ${delay}ms both`
export const DRAW_KF = '@keyframes draw{from{stroke-dashoffset:1}to{stroke-dashoffset:0}}'

/** 标注的整体收尾：停留到 ms - out 后淡出 */
export const markFade = (ms, out = 220) =>
  `@keyframes mk-out{from{opacity:1}to{opacity:0}} .mk{animation:mk-out ${out}ms linear ${ms - out}ms both}`

/**
 * 箭头几何：从 (x1,y1) 指向 (x2,y2)，略带弧度（控制点在中点的法向偏移 bend × 长度）。
 * 返回二次贝塞尔路径和箭头尖两翼的端点（沿切线方向）
 */
export function arrowGeom({ x1, y1, x2, y2 }, { bend = 0.16, head = 34, spread = 0.5 } = {}) {
  const dx = x2 - x1
  const dy = y2 - y1
  const len = Math.hypot(dx, dy) || 1
  const nx = -dy / len
  const ny = dx / len
  const cx = (x1 + x2) / 2 + nx * bend * len
  const cy = (y1 + y2) / 2 + ny * bend * len
  // 箭头尖处的切线方向：从控制点指向终点
  const tx = x2 - cx
  const ty = y2 - cy
  const tl = Math.hypot(tx, ty) || 1
  const ux = tx / tl
  const uy = ty / tl
  const wing = (s) => ({
    x: x2 - head * (ux * Math.cos(spread) - s * uy * Math.sin(spread)),
    y: y2 - head * (uy * Math.cos(spread) + s * ux * Math.sin(spread))
  })
  const f = (v) => v.toFixed(1)
  return {
    d: `M${f(x1)} ${f(y1)} Q${f(cx)} ${f(cy)} ${f(x2)} ${f(y2)}`,
    left: wing(1),
    right: wing(-1),
    tip: { x: x2, y: y2 },
    angle: (Math.atan2(uy, ux) * 180) / Math.PI
  }
}

/** 椭圆圈：外接 box（local 坐标）四周各扩 pad，起笔在左上方，多画 overshoot 弧度（手绘时首尾交叠） */
export function loopPath(box, { pad = 14, overshoot = 0.12, wobble = 0 } = {}) {
  const cx = box.x + box.w / 2
  const cy = box.y + box.h / 2
  const rx = box.w / 2 + pad
  const ry = box.h / 2 + pad * 0.9
  const pts = []
  const start = -2.4
  const end = start + Math.PI * 2 * (1 + overshoot)
  const n = 48
  for (let i = 0; i <= n; i++) {
    const a = start + ((end - start) * i) / n
    // 固定的轻微起伏：半径随角度变化，首尾不完全闭合
    const r = 1 + wobble * Math.sin(a * 3 + 0.7) + (wobble / 2) * (i / n)
    pts.push(`${(cx + rx * r * Math.cos(a)).toFixed(1)} ${(cy + ry * r * Math.sin(a)).toFixed(1)}`)
  }
  return `M${pts[0]} L${pts.slice(1).join(' L')}`
}

export { esc, WRAP_CSS }
