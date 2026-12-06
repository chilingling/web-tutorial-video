// 标注（步骤的 mark）的摆放：箭头、强调圈、下划线画在哪里。坐标都是成片坐标（1920×1080，推近之前的画面）。
// 风格只负责画（styles/*.mjs 的 markScene），这里决定画布的位置、箭头的方向和起止点。

export const MARK_KINDS = ['arrow', 'circle', 'underline']
/** 标注在画面上停留的时长（毫秒），含描线进场和最后的淡出 */
export const MARK_MS = 1600
/** click、hover、type 带 mark 时，光标到达目标后先停这么久再点击，留出看标注的时间 */
export const MARK_LEAD_MS = 1000

const ARROW_LEN = [150, 110]
const GAP = 10
// 箭头尾部相对目标的方向，按优先级排列：先从左侧和上方指过去，最后才从下方（下方通常是字幕）
const DIRS = [
  ['NW', -1, -1],
  ['W', -1, 0],
  ['N', 0, -1],
  ['SW', -1, 1],
  ['NE', 1, -1],
  ['E', 1, 0],
  ['SE', 1, 1],
  ['S', 0, 1]
]

const inside = (r, a) => r.x0 >= a.x0 && r.y0 >= a.y0 && r.x1 <= a.x1 && r.y1 <= a.y1
const hits = (r, b) => r.x0 < b.x1 && r.x1 > b.x0 && r.y0 < b.y1 && r.y1 > b.y0
const grow = (r, d) => ({ x0: r.x0 - d, y0: r.y0 - d, x1: r.x1 + d, y1: r.y1 + d })

/**
 * @param kind arrow | circle | underline
 * @param box 目标框 {x, y, w, h}
 * @param area 允许画的区域 {x0, y0, x1, y1}（窗口内容区）
 * @param avoid 不能盖住的区域列表（字幕区、步骤条、倍速角标）
 * @param preferLeft 目标在侧边栏里时为真：箭头只从左侧指过去
 * @returns {{ kind, canvas: {x, y, w, h}, box, arrow?, dir?, note? }} box 与 arrow 为画布内的局部坐标
 */
export function placeMark({ kind, box, area, avoid = [], preferLeft = false }) {
  const tb = { x0: box.x, y0: box.y, x1: box.x + box.w, y1: box.y + box.h }
  let note
  if (kind === 'arrow' && (box.w > 320 || box.h > 180)) {
    kind = 'circle'
    note = '目标太大，箭头改成强调圈'
  }
  if (kind === 'arrow') {
    const cx = box.x + box.w / 2
    const cy = box.y + box.h / 2
    let dirs = preferLeft ? DIRS.filter(([n]) => n.includes('W') || n === 'N' || n === 'S') : DIRS
    // 扁长目标（菜单项、列表行、输入框）上下通常紧挨着同类项：斜向箭头尖停在目标上沿之外，
    // 落在上一项上（r10 T5 指向「Markdown 下载」时盖住了上一项「AI 对话」），先试从左侧水平指过去
    if (box.w >= 4 * box.h) dirs = [...dirs.filter(([n]) => n === 'W'), ...dirs.filter(([n]) => n !== 'W')]
    for (const L of ARROW_LEN)
      for (const [name, dx0, dy0] of dirs) {
        const n = Math.hypot(dx0, dy0)
        const dx = dx0 / n
        const dy = dy0 / n
        const t = Math.min(
          dx ? (box.w / 2 + GAP) / Math.abs(dx) : Infinity,
          dy ? (box.h / 2 + GAP) / Math.abs(dy) : Infinity
        )
        const tip = { x: cx + dx * t, y: cy + dy * t }
        const tail = { x: tip.x + dx * L, y: tip.y + dy * L }
        const r = grow(
          {
            x0: Math.min(tip.x, tail.x),
            y0: Math.min(tip.y, tail.y),
            x1: Math.max(tip.x, tail.x),
            y1: Math.max(tip.y, tail.y)
          },
          26
        )
        if (!inside(r, area) || avoid.some((a) => hits(r, a))) continue
        // 箭杆不能穿过目标：只允许箭头尖附近碰到目标框
        const shaft = grow(
          {
            x0: Math.min(tip.x + dx * 30, tail.x),
            y0: Math.min(tip.y + dy * 30, tail.y),
            x1: Math.max(tip.x + dx * 30, tail.x),
            y1: Math.max(tip.y + dy * 30, tail.y)
          },
          6
        )
        if (hits(shaft, tb)) continue
        const c = grow(r, 24)
        const canvas = {
          x: Math.floor(c.x0),
          y: Math.floor(c.y0),
          w: Math.ceil(c.x1 - c.x0),
          h: Math.ceil(c.y1 - c.y0)
        }
        return {
          kind,
          dir: name,
          canvas,
          box: { x: box.x - canvas.x, y: box.y - canvas.y, w: box.w, h: box.h },
          arrow: { x1: tail.x - canvas.x, y1: tail.y - canvas.y, x2: tip.x - canvas.x, y2: tip.y - canvas.y },
          note
        }
      }
    kind = 'circle'
    note = '目标周围放不下箭头，改成强调圈'
  }
  const pad = kind === 'circle' ? 60 : 40
  const c = {
    x0: Math.max(area.x0 - 30, box.x - pad),
    y0: Math.max(area.y0 - 30, box.y - pad),
    x1: Math.min(area.x1 + 30, box.x + box.w + pad),
    y1: Math.min(area.y1 + 30, box.y + box.h + pad)
  }
  const canvas = { x: Math.floor(c.x0), y: Math.floor(c.y0), w: Math.ceil(c.x1 - c.x0), h: Math.ceil(c.y1 - c.y0) }
  return { kind, canvas, box: { x: box.x - canvas.x, y: box.y - canvas.y, w: box.w, h: box.h }, note }
}
