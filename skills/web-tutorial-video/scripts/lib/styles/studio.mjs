// studio：默认风格，简洁的品牌外观（白底、品牌蓝、Noto Sans SC）。
// 片头片尾、字幕、转场等沿用 scenes.mjs 与 cards.mjs 的原有实现（这里不覆盖，成片与引入风格之前逐帧相同），
// 只补充标注和封面。
import { BRAND, bg, logoSvg, orgLogoSvg } from '../brand.mjs'
import { breakable } from '../scenes.mjs'
import { arrowGeom, drawOn, DRAW_KF, esc, loopPath, markFade, shotRow, stylePage } from './common.mjs'

const C = BRAND.color

/** @type {Record<string, any>} */
const style = {
  name: 'studio',
  label: '简洁（默认）',
  use: '正式的教程、发布和文档：白底、品牌蓝，动效克制',
  fonts: [],
  font: BRAND.font.sans,
  bg: bg(),
  css: DRAW_KF
}

/** 标注：品牌蓝线条外加白色描边，描线出现 */
style.markScene = ({ kind, w, h, box, arrow, ms }) => {
  const dual = (d, wHalo, wLine, t, delay) =>
    `<path d="${d}" fill="none" stroke="#fff" stroke-width="${wHalo}" stroke-linecap="round" stroke-linejoin="round" pathLength="1" style="${drawOn(t, delay)}"/>
     <path d="${d}" fill="none" stroke="${C.brand}" stroke-width="${wLine}" stroke-linecap="round" stroke-linejoin="round" pathLength="1" style="${drawOn(t, delay)}"/>`
  let body
  if (kind === 'arrow') {
    const g = arrowGeom(arrow, { head: 30, bend: 0.1, spread: 0.5 })
    body =
      dual(g.d, 14, 7, 360, 0) +
      dual(
        `M${g.left.x.toFixed(1)} ${g.left.y.toFixed(1)} L${g.tip.x} ${g.tip.y} L${g.right.x.toFixed(1)} ${g.right.y.toFixed(1)}`,
        14,
        7,
        160,
        340
      )
  } else if (kind === 'circle') {
    body = dual(loopPath(box, { pad: 14, overshoot: 0.06, wobble: 0 }), 12, 6, 420, 0)
  } else {
    const y = box.y + box.h + 9
    body = dual(`M${box.x - 4} ${y} L${box.x + box.w + 4} ${y}`, 12, 6, 300, 0)
  }
  return stylePage(
    style,
    `<svg class="mk" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" style="position:absolute;left:0;top:0;overflow:visible">${body}</svg>`,
    {
      transparent: true,
      w,
      h,
      css: markFade(ms)
    }
  )
}

/** 封面：品牌渐变背景，左侧 logo、产品名、标签和标题，右侧窗口卡片里是产品截图 */
style.coverScene = ({ w, h, title, subtitle = '', kicker = '', shots, icon, who }) => {
  const portrait = h > w
  const wide = w / h > 2
  const textW = portrait ? w - 160 : Math.round(w * 0.46)
  const shotBox = portrait ? { w: w - 160, h: Math.round(h * 0.46) } : { w: Math.round(w * 0.42), h: h - 200 }
  const row = shotRow(shots, shotBox.w, shotBox.h - 34)
  const [size, min] = portrait ? [120, 92] : wide ? [112, 66] : [132, 84]
  const org = orgLogoSvg(wide ? 22 : 28, who.org?.logo)
  const text = `<div style="flex:none;width:${textW}px;display:flex;flex-direction:column;align-items:${portrait ? 'center' : 'flex-start'};gap:${wide ? 14 : 22}px;text-align:${portrait ? 'center' : 'left'}">
    <div style="display:flex;align-items:center;gap:14px">${logoSvg('cvs', wide ? 56 : 72, icon)}<div style="font-size:${wide ? 26 : 32}px;font-weight:600;color:${C.text}">${esc(who.name)}</div></div>
    ${kicker ? `<div style="font-size:${wide ? 24 : 30}px;font-weight:600;color:${C.brand};letter-spacing:2px">${esc(kicker)}</div>` : ''}
    <div id="fit" data-autofit="${min},2,4" style="font-size:${size}px;line-height:1.22;font-weight:700;color:${C.text};letter-spacing:1px;word-break:keep-all;overflow-wrap:anywhere">${breakable(title)}</div>
    ${subtitle && !wide ? `<div style="font-size:34px;color:${C.textSecondary}">${breakable(subtitle)}</div>` : ''}
    ${org && !wide ? `<div style="margin-top:10px">${org}</div>` : ''}</div>`
  const shot = row.w
    ? `<div style="flex:none;border-radius:14px;overflow:hidden;background:#fff;box-shadow:0 30px 80px rgba(15,23,42,.2),0 2px 8px rgba(15,23,42,.08)">
        <div style="height:34px;background:#f3f4f6;border-bottom:1px solid #e5e7eb;display:flex;align-items:center;gap:8px;padding:0 14px">
          <i style="width:12px;height:12px;border-radius:50%;background:#f87171"></i><i style="width:12px;height:12px;border-radius:50%;background:#fbbf24"></i>
          <i style="width:12px;height:12px;border-radius:50%;background:#34d399"></i></div>${row.html}</div>`
    : ''
  return stylePage(
    style,
    `<div style="position:absolute;inset:0;display:flex;${portrait ? 'flex-direction:column;justify-content:center;gap:70px' : 'justify-content:center;gap:80px'};align-items:center;padding:${portrait ? '80px' : '0 90px'};box-sizing:border-box">${text}${shot}</div>`,
    { w, h }
  )
}

export default style
