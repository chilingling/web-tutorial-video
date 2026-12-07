// 动画图层的 HTML：片头、标题卡、章节过渡（章节卡、窗口缩回、原地压暗）、步骤条、结束卡、品牌片尾、品牌条、点击波纹。
// 由 motion.mjs 逐帧渲染。时长与缓动取自 brand.json 的 motion；这里只写编排（哪个元素在第几毫秒进场）。
// 出品方 logo、宣传语、联系方式和二维码来自署名（brand.mjs 的 identity，参数 who），只出现在片头片尾，
// 章节过渡、说明卡和录屏画面上不显示。
import { BRAND, bg, fontFaces, imageDataUrl, logoSvg, orgLogoSvg } from './brand.mjs'

const C = BRAND.color
const T = BRAND.type
const M = BRAND.motion
export const esc = (s) =>
  String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])

// 中文断行：配合 WRAP_CSS 的 keep-all，只在标点和空格处断行，另外在两个多字词之间补断行点（<wbr>）。
// ICU 词典会把「变宽」「白名单」这类词拆成单字，单字两侧不补，避免在词中间断开。较短的「」引用整段不断开
const SEG = new Intl.Segmenter('zh', { granularity: 'word' })
const glyphs = (s) => [...s].length
export const WRAP_CSS = 'word-break:keep-all;overflow-wrap:anywhere;text-wrap:balance'
export function breakable(text, quoteStyle = '') {
  return String(text)
    .split(/(「[^」]{1,14}」)/)
    .map((part, i) => {
      if (i % 2) return `<span style="white-space:nowrap${quoteStyle ? `;${quoteStyle}` : ''}">${esc(part)}</span>`
      const words = [...SEG.segment(part)]
      return words
        .map((w, j) => {
          const next = words[j + 1]
          const gap = next && w.isWordLike && next.isWordLike && glyphs(w.segment) > 1 && glyphs(next.segment) > 1
          return esc(w.segment) + (gap ? '<wbr>' : '')
        })
        .join('')
    })
    .join('')
}

export const KEYFRAMES = `
@keyframes pop{from{opacity:0;transform:scale(.82)}to{opacity:1;transform:none}}
@keyframes visor{from{transform:scaleX(0)}to{transform:none}}
@keyframes fadein{from{opacity:0}to{opacity:1}}
@keyframes blink{0%,100%{transform:none}50%{transform:scaleY(.1)}}
@keyframes up{from{opacity:0;transform:translateY(18px)}to{opacity:1;transform:none}}
@keyframes slidein{from{opacity:0;transform:translateX(-40px)}to{opacity:1;transform:none}}
@keyframes slideout{from{opacity:1;transform:none}to{opacity:0;transform:translateX(-24px)}}
@keyframes grow{from{transform:scaleY(0)}to{transform:none}}
@keyframes ring{from{opacity:.95;transform:scale(.35)}to{opacity:0;transform:scale(1.25)}}
@keyframes fadeout{from{opacity:1}to{opacity:0}}
`

function page(body, { transparent = false, w = 1920, h = 1080 } = {}) {
  return `<html><head><meta charset="utf-8"><style>
${fontFaces()}
html,body{margin:0;width:${w}px;height:${h}px;overflow:hidden;background:${transparent ? 'transparent' : bg()};
font-family:${BRAND.font.sans};-webkit-font-smoothing:antialiased}
.c{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;${WRAP_CSS}}
.visor,.eye{transform-box:fill-box;transform-origin:center}
${KEYFRAMES}
</style></head><body>${body}</body></html>`
}

const exp = (name, ms, delay) => `animation:${name} ${ms}ms ${M.expressive.easing} ${delay}ms both`
const prod = (name, ms, delay) => `animation:${name} ${ms}ms ${M.productive.easing} ${delay}ms both`

/** logo 入场：外壳缩放入场 → 面罩横向展开 → 双眼出现 → 右眼眨一次。返回 [html, 入场结束时刻] */
function animatedLogo(prefix, size, at = 0, fallback = '') {
  const css = `<style>
#${prefix} .visor{${exp('visor', 380, at + 320)}}
#${prefix} .eye-l{${prod('fadein', 200, at + 600)}}
#${prefix} .eye-r{${prod('fadein', 200, at + 600)},blink 160ms linear ${at + 1150}ms}
</style>`
  return [
    `${css}<div id="${prefix}" style="${exp('pop', 500, at)}">${logoSvg(prefix, size, fallback)}</div>`,
    at + 1310
  ]
}

export const rise = (delay) => exp('up', M.expressive.in, delay)

/**
 * 片头片尾左上角的出品方 logo，淡入，按安全边距放置。
 * 不放在画面底部：底边以上 170 px 会被播放器的控制栏和底部渐变盖住（同字幕的 safe.captionBottom）
 */
export const ORG_CORNER = `position:absolute;left:${BRAND.safe.x}px;top:${BRAND.safe.y}px`
const orgCorner = (who, delay) =>
  `<div style="${prod('fadein', 300, delay)};${ORG_CORNER}">${orgLogoSvg(30, who.org?.logo)}</div>`

/** 产品名下方的宣传语 */
const sloganLine = (who, delay, size = 24) =>
  who.slogan
    ? `<div style="${rise(delay)};margin-top:10px;font-size:${size}px;color:${C.textTertiary};letter-spacing:1px">${esc(who.slogan)}</div>`
    : ''

const QR = 168
const CARD =
  'background:#fff;border:1px solid #e5e7eb;border-radius:14px;box-shadow:0 10px 30px rgba(15,23,42,.08);box-sizing:border-box'
/** 片尾信息区：联系方式卡片和二维码卡片排成一行，上移淡入。署名里没有这两项时返回空串 */
export function infoRow(who, delay) {
  const { contacts = [], qrcodes = [] } = who.outro ?? {}
  if (!contacts.length && !qrcodes.length) return ''
  const contactCard = contacts.length
    ? `<div style="${CARD};padding:18px 28px;display:flex;flex-direction:column;justify-content:center;gap:12px;text-align:left;
        font-size:24px;color:#374151;line-height:1.4;white-space:nowrap">${contacts.map((c) => `<div>${esc(c)}</div>`).join('')}</div>`
    : ''
  const qr = qrcodes
    .map(
      (q) => `<div style="${CARD};padding:14px 14px 10px;display:flex;flex-direction:column;align-items:center;gap:8px">
        <img src="${imageDataUrl(q.image)}" style="width:${QR}px;height:${QR}px;display:block">
        <div style="font-size:20px;color:${C.textSecondary};white-space:nowrap">${esc(q.label)}</div></div>`
    )
    .join('')
  return `<div style="${rise(delay)};margin-top:44px;display:flex;align-items:stretch;justify-content:center;gap:24px">${contactCard}${qr}</div>`
}

/** 教程标题卡：logo 入场，随后 kicker、标题、副标题依次上移淡入，左上角出品方 logo 淡入 */
export function titleScene({ title, subtitle = '', kicker = '', icon = '', who }) {
  const [logo] = animatedLogo('lg', 132, 0, icon)
  return page(`<div class="c">${logo}
  ${kicker ? `<div style="${rise(520)};margin-top:30px;font-size:26px;color:${C.brand};font-weight:600;letter-spacing:2px">${esc(kicker)}</div>` : ''}
  <div id="fit" style="${rise(620)};margin-top:16px;max-width:1600px;font-size:${T.hero}px;font-weight:700;color:${C.text};letter-spacing:1px">${breakable(title)}</div>
  ${subtitle ? `<div style="${rise(720)};margin-top:22px;font-size:${T.lead}px;color:${C.textSecondary}">${breakable(subtitle)}</div>` : ''}
</div>
${orgCorner(who, 800)}`)
}

/** 章节卡：「第 n 步」与章节标题上移淡入 */
export function chapterScene({ title, kicker }) {
  return page(`<div class="c">
  <div style="${rise(60)};font-size:26px;color:${C.brand};font-weight:600;letter-spacing:2px;margin-bottom:18px">${esc(kicker)}</div>
  <div id="fit" style="${rise(140)};max-width:1600px;font-size:${T.heading}px;font-weight:700;color:${C.text};letter-spacing:1px">${breakable(title)}</div>
</div>`)
}

const FOLDER_ICON = `<svg width="22" height="18" viewBox="0 0 22 18"><path d="M1 3a2 2 0 0 1 2-2h5l2 2h9a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2z" fill="${C.textTertiary}"/></svg>`

/** 说明卡（card 动作）：标题与说明行上移淡入 */
export function insertScene({ title, lines = [], files = [] }) {
  const list = files.length
    ? `<div style="${rise(380)};margin-top:34px;display:inline-block;text-align:left;background:#fff;border:1px solid #e5e7eb;border-radius:14px;
        padding:18px 26px;font-size:24px;color:#374151;line-height:1.75;box-shadow:0 10px 30px rgba(15,23,42,.08)">
        <div style="color:${C.textTertiary};font-size:20px;margin-bottom:6px;display:flex;align-items:center;gap:8px">${FOLDER_ICON}解压目录中应能看到：</div>
        ${files.map((f) => `<div>${f === 'manifest.json' ? `<b style="color:${C.brand}">${esc(f)}</b>` : esc(f)}</div>`).join('')}</div>`
    : ''
  return page(`<div class="c">
  <div id="fit" style="${rise(60)};max-width:1600px;font-size:${T.heading}px;font-weight:700;color:${C.text}">${breakable(title)}</div>
  ${lines.map((l, i) => `<div style="${rise(160 + i * 80)};margin-top:16px;font-size:30px;color:#374151">${breakable(l)}</div>`).join('')}
  ${list}
</div>`)
}

/**
 * 教程结束卡：结果与下一步上移淡入，下方是信息区（联系方式、二维码），
 * 再下方一行是产品 logo、产品名和宣传语；左上角出品方 logo
 */
export function endScene({ title, lines = [], icon = '', who }) {
  return page(`<div class="c">
  <div id="fit" style="${rise(60)};max-width:1600px;font-size:${T.hero}px;font-weight:700;color:${C.text};letter-spacing:1px">${breakable(title)}</div>
  ${lines.map((l, i) => `<div style="${rise(180 + i * 90)};margin-top:16px;font-size:30px;color:#374151">${breakable(l)}</div>`).join('')}
  ${infoRow(who, 300 + lines.length * 90)}
  <div style="${prod('fadein', 300, 500)};margin-top:72px;display:flex;align-items:center;gap:12px;font-size:${T.meta}px;color:${C.textSecondary}">
    ${logoSvg('end', 34, icon)}<span>${esc(who.name)}${who.slogan ? `<span style="color:${C.textTertiary}"> · ${esc(who.slogan)}</span>` : ''}</span></div>
</div>
${orgCorner(who, 500)}`)
}

/**
 * 宣传片片头：大 logo 入场、产品名和宣传语；logo 与产品名一起缩小上移（眨眼在上移过程中），卖点标题与副标题上移淡入。
 * 产品名一直留在标题上方。左上角出品方 logo 淡入
 */
export function stingScene({ title, subtitle = '', kicker = '', icon = '', who }) {
  const [logo] = animatedLogo('st', 168, 0, icon)
  const move = 1000
  return page(`<style>
@keyframes lift{from{transform:none}to{transform:translateY(-190px) scale(.62)}}
</style>
<div class="c"><div style="animation:lift 520ms ${M.expressive.easing} ${move}ms both;display:flex;flex-direction:column;align-items:center">
  ${logo}
  <div style="${rise(400)};margin-top:26px;font-size:40px;font-weight:600;color:${C.text};letter-spacing:1px">${esc(who.name)}</div>
  ${sloganLine(who, 480, 28)}
</div></div>
<div class="c" style="padding-top:190px;box-sizing:border-box">
  ${kicker ? `<div style="${rise(move + 260)};font-size:26px;color:${C.brand};font-weight:600;letter-spacing:2px">${esc(kicker)}</div>` : ''}
  <div id="fit" style="${rise(move + 340)};margin-top:14px;max-width:1600px;font-size:${T.hero}px;font-weight:700;color:${C.text};letter-spacing:1px">${breakable(title)}</div>
  ${subtitle ? `<div style="${rise(move + 440)};margin-top:20px;font-size:${T.lead}px;color:${C.textSecondary}">${breakable(subtitle)}</div>` : ''}
</div>
${orgCorner(who, move + 540)}`)
}

/** 宣传片片尾：logo 淡入（不重播片头的入场动画），产品名和宣传语，结果与下一步，信息区，左上角出品方 logo */
export function logoOutroScene({ title, lines = [], icon = '', who }) {
  return page(`<div class="c"><div style="${prod('fadein', 300, 0)}">${logoSvg('lo', 120, icon)}</div>
  <div style="${rise(150)};margin-top:22px;font-size:30px;font-weight:600;color:${C.textSecondary}">${esc(who.name)}</div>
  ${sloganLine(who, 200)}
  <div id="fit" style="${rise(250)};margin-top:30px;max-width:1600px;font-size:${T.heading}px;font-weight:700;color:${C.text}">${breakable(title)}</div>
  ${lines.map((l, i) => `<div style="${rise(350 + i * 90)};margin-top:14px;font-size:30px;color:#374151">${breakable(l)}</div>`).join('')}
  ${infoRow(who, 450 + lines.length * 90)}
</div>
${orgCorner(who, 500)}`)
}

export const LOWER_THIRD = { w: 900, h: 150 }
/** 宣传片的章节品牌条（透明背景）：竖条生长、文字滑入，停留后滑出 */
export function lowerThirdScene({ index, total, title, ms }) {
  const out = ms - M.expressive.out
  return page(
    `<div style="position:absolute;left:0;bottom:24px;display:flex;align-items:stretch;gap:16px;
      animation:slideout ${M.expressive.out}ms ${M.productive.easing} ${out}ms both">
  <div style="width:8px;border-radius:4px;background:linear-gradient(180deg,${C.logoGradient.join(',')});transform-origin:top;${exp('grow', 360, 0)}"></div>
  <div style="${exp('slidein', 420, 80)};background:#fff;border-radius:12px;padding:12px 24px;box-shadow:0 10px 30px rgba(15,23,42,.16)">
    <div style="font-size:16px;color:${C.brand};font-weight:600;letter-spacing:1px">${index + 1} / ${total}</div>
    <div id="fit" style="margin-top:2px;font-size:26px;font-weight:700;color:${C.text};white-space:nowrap">${esc(title)}</div>
  </div></div>`,
    { transparent: true, ...LOWER_THIRD }
  )
}

const OW = 1920
const OH = 1080
const checkMark = (color, size) =>
  `<svg width="${size}" height="${size}" viewBox="0 0 22 22" style="display:block"><path d="M5 11.5l4 4 8-8.5" stroke="${color}" stroke-width="2.6" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>`

/**
 * 章节列表：已完成的章打勾、当前章高亮、未到的章变淡。章节过渡（pullbackScene、dimScene）共用。
 * dark 为真时是压暗画面上的白字版。rise 为数字时各行从这个时刻起依次上移淡入
 */
export function agendaHtml(titles, current, { dark = false, size = 44, rise: at } = {}) {
  const on = dark ? '#fff' : C.text
  const off = dark ? 'rgba(255,255,255,.55)' : C.textTertiary
  const d = Math.round(size * 1.45)
  const rows = titles.map((t, i) => {
    const done = i < current
    const cur = i === current
    const circle = done
      ? `<div style="flex:none;width:${d}px;height:${d}px;border-radius:50%;display:flex;align-items:center;justify-content:center;
          background:${dark ? 'rgba(255,255,255,.16)' : 'rgba(20,118,255,.12)'}">${checkMark(dark ? '#fff' : C.brand, Math.round(d * 0.47))}</div>`
      : `<div style="flex:none;width:${d}px;height:${d}px;border-radius:50%;box-sizing:border-box;display:flex;align-items:center;justify-content:center;
          font-size:${Math.round(size * 0.68)}px;font-weight:700;${cur ? `background:${C.brand};color:#fff` : `border:2px solid ${off};color:${off}`}">${i + 1}</div>`
    const anim = typeof at === 'number' ? `;${rise(at + i * 70)}` : ''
    return `<div style="display:flex;align-items:center;gap:${Math.round(size * 0.6)}px${anim}">${circle}
      <div style="font-size:${size}px;font-weight:${cur ? 700 : 500};color:${cur ? on : off};white-space:nowrap;letter-spacing:1px">${esc(t)}</div></div>`
  })
  return `<div style="display:flex;flex-direction:column;align-items:flex-start;gap:${Math.round(size * 0.75)}px">${rows.join('')}</div>`
}

/** 步骤条（--indicator band）在画面里的位置：上沿 top，高 h，与窗口上沿相隔 gap */
export const BAND = { top: 26, h: 54, gap: 16 }
/**
 * 窗口上方的步骤条：全部章节排成一行，当前章是品牌色实底，已完成的打勾，未到的是虚线框。
 * compact 为真时只有当前章显示标题，其余只显示序号，用于标题太长、一行放不下的情况
 */
export function stepBandHtml(titles, current, { compact = false } = {}) {
  const seg = (t, i) => {
    const done = i < current
    const cur = i === current
    const mark = done ? checkMark(C.brand, 22) : `<span style="font-weight:700">${i + 1}</span>`
    const style = cur
      ? `background:${C.brand};color:#fff;font-weight:700;box-shadow:0 6px 18px rgba(20,118,255,.28)`
      : done
        ? `background:#fff;color:${C.textTertiary};border:1px solid #dfe5ee`
        : 'background:transparent;color:#9aa3af;border:1px dashed #cdd5e0'
    const label = cur || !compact ? `<span>${esc(t)}</span>` : ''
    const pad = label ? '0 24px' : '0 18px'
    return `<div style="display:flex;align-items:center;gap:10px;height:${BAND.h}px;padding:${pad};border-radius:${BAND.h / 2}px;box-sizing:border-box;
      font-size:26px;white-space:nowrap;${style}">${mark}${label}</div>`
  }
  const line = `<div style="flex:none;width:28px;height:2px;background:#cdd5e0"></div>`
  return `<div style="display:inline-flex;align-items:center;gap:12px">${titles.map(seg).join(line)}</div>`
}

/** 步骤条在画面里的一行：水平居中后平移 x，与录像段上叠加的步骤条位置相同 */
const bandRow = (html, x, extra = '') =>
  `<div style="position:absolute;left:0;right:0;top:${BAND.top}px;display:flex;justify-content:center;transform:translateX(${x}px);${extra}">${html}</div>`

/** 章节过渡里两帧画面的切换时刻（占片段时长的比例）：画面最小或最暗时，从上一章最后一帧换成下一章第一帧 */
const SWAP = 0.45
const swapImg = (src, style, ms) =>
  `<img src="${src}" style="${style};animation:fadein 160ms linear ${Math.round(ms * SWAP)}ms both">`

/**
 * 章节过渡：窗口缩到画面右侧，左侧列出全部章节并高亮当前章，再推回原位（透明背景之外的部分是品牌背景）。
 * from、to 是上一章最后一帧和下一章第一帧（整幅画面的图片地址），win 是窗口在画面里的区域，
 * radius 是窗口在原画面里的圆角（桌面录制铺满画面时为 0）。
 * band 是步骤条（--indicator band）的 HTML：{ out: 上一章, in: 下一章, x }，窗口缩小期间淡出、推回时换成下一章的
 */
export function pullbackScene({ from, to, win, radius = 14, titles, current, ms, band }) {
  let tw = Math.round(OW * 0.56)
  let th = Math.round((tw * win.h) / win.w)
  if (th > OH - 200) {
    th = OH - 200
    tw = Math.round((th * win.w) / win.h)
  }
  // 动画在片段最后一帧之前结束：最后一帧回到原画面，与下一段录像的第一帧相同
  const dur = ms - 40
  const tx = OW - 96 - tw
  const ty = Math.round((OH - th) / 2)
  // 章节列表放在窗口左侧的空白里，按最长的标题定字号
  const room = tx - 120 - 56
  const longest = Math.max(...titles.map((t) => [...t].length))
  const size = Math.max(26, Math.min(44, Math.floor((room - 90) / (longest + 1))))
  const p = (x) => `${((x / win.w) * 100).toFixed(4)}%`
  const q = (y) => `${((y / win.h) * 100).toFixed(4)}%`
  const imgStyle = `position:absolute;left:${p(-win.x)};top:${q(-win.y)};width:${p(OW)};height:${q(OH)};display:block`
  const ease = 'cubic-bezier(.65,0,.35,1)'
  const shadow = '0 24px 70px rgba(15,23,42,.18),0 2px 8px rgba(15,23,42,.08)'
  const bandHtml = band
    ? `<div style="position:absolute;left:0;right:0;top:${BAND.top}px;display:flex;justify-content:center;transform:translateX(${band.x}px);
         animation:fadeout 200ms linear 80ms both">${band.out}</div>
       <div style="position:absolute;left:0;right:0;top:${BAND.top}px;display:flex;justify-content:center;transform:translateX(${band.x}px);
         animation:fadein 220ms linear ${Math.round(dur * 0.72)}ms both">${band.in}</div>`
    : ''
  return page(`<style>
@keyframes shrink{
  0%{left:${win.x}px;top:${win.y}px;width:${win.w}px;height:${win.h}px;border-radius:${radius}px}
  30%,70%{left:${tx}px;top:${ty}px;width:${tw}px;height:${th}px;border-radius:14px}
  100%{left:${win.x}px;top:${win.y}px;width:${win.w}px;height:${win.h}px;border-radius:${radius}px}}
@keyframes agenda{0%,12%{opacity:0;transform:translateX(-24px)}32%,66%{opacity:1;transform:none}82%,100%{opacity:0;transform:translateX(-16px)}}
</style>
${bandHtml}
<div style="position:absolute;left:120px;top:0;bottom:0;display:flex;align-items:center;animation:agenda ${dur}ms ${M.expressive.easing} both">
  ${agendaHtml(titles, current, { size })}</div>
<div style="position:absolute;overflow:hidden;box-shadow:${shadow};animation:shrink ${dur}ms ${ease} both">
  <img src="${from}" style="${imgStyle}">${swapImg(to, imgStyle, ms)}</div>`)
}

/**
 * 章节过渡：画面原地虚化压暗，叠加白字的章节列表，再恢复。from、to、band 同 pullbackScene，
 * 步骤条随画面一起虚化，在画面最暗时换成下一章的。
 * 虚化时画面边缘会透出背景，压暗期间画面略微放大，盖住边缘
 */
export function dimScene({ from, to, titles, current, ms, band }) {
  const longest = Math.max(...titles.map((t) => [...t].length))
  const size = Math.max(30, Math.min(48, Math.floor(1200 / (longest + 2))))
  const img = 'position:absolute;inset:0;width:100%;height:100%;display:block'
  const dur = ms - 40
  return page(`<style>
@keyframes dim{
  0%{filter:none;transform:none}
  20%,80%{filter:blur(8px) brightness(.42) saturate(.85);transform:scale(1.03)}
  100%{filter:none;transform:none}}
@keyframes agenda{0%,14%{opacity:0}30%,70%{opacity:1}84%,100%{opacity:0}}
</style>
<div style="position:absolute;inset:0;background:#111827"></div>
<div style="position:absolute;inset:0;animation:dim ${dur}ms ${M.productive.easing} both">
  <img src="${from}" style="${img}">${swapImg(to, img, ms)}
  ${band ? bandRow(band.out, band.x) + bandRow(band.in, band.x, `animation:fadein 160ms linear ${Math.round(ms * SWAP)}ms both`) : ''}</div>
<div style="position:absolute;inset:0;display:flex;align-items:center;justify-content:center;animation:agenda ${dur}ms linear both">
  ${agendaHtml(titles, current, { dark: true, size, rise: Math.round(dur * 0.12) })}</div>`)
}

export const RIPPLE = { w: 120, h: 120, ms: 520 }
/** 点击波纹（透明背景）：圆环从小扩散到大并淡出 */
export function rippleScene() {
  return page(
    `<div style="position:absolute;left:20px;top:20px;width:80px;height:80px;border-radius:50%;box-sizing:border-box;
      border:4px solid ${C.brand};background:rgba(20,118,255,.18);animation:ring ${RIPPLE.ms}ms ${M.productive.easing} both"></div>`,
    { transparent: true, ...RIPPLE }
  )
}
