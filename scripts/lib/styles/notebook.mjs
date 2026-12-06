// notebook：手账笔记风。方格纸、和纸胶带、黄色便签字幕、红笔圈画、荧光笔、翻页转场。
// 适合安装、配置这类要逐步讲清楚的教程。字体：霞鹜文楷（brand/fonts/notebook-wenkai.woff2）。
import { BRAND, logoSvg, orgLogoSvg } from '../brand.mjs'
import { ORG_CORNER, breakable, infoRow } from '../scenes.mjs'
import { DRAW_KF, anim, arrowGeom, drawOn, esc, loopPath, markFade, shotRow, stylePage } from './common.mjs'

const INK = '#2C2621'
const PENCIL = '#74695E'
const RED = '#E15B44'
const MINT = 'rgba(126,200,172,.78)'
const PINK = 'rgba(244,160,174,.78)'
const HIGHLIGHT = 'rgba(253,224,71,.72)'
// 标注的荧光笔要盖在白色网页上，比字幕和标题里的荧光笔深
const MARKER = 'rgba(250,196,20,.88)'
// 红笔线下面垫一圈纸色，穿过深色按钮时也能看清
const HALO = 'rgba(255,253,247,.92)'
const STICKY = '#FFF1A8'
const OUT = 'cubic-bezier(.2,.8,.2,1)'
const SOFT = 'cubic-bezier(.3,.7,.3,1)'

// 一格 32 px 平铺：repeating-linear-gradient 铺满整屏时，Chromium 会在部分区域把网格线画粗
const GRID = `linear-gradient(0deg, rgba(126,106,80,.14) 1.5px, transparent 1.5px) 0 0/32px 32px,
  linear-gradient(90deg, rgba(126,106,80,.14) 1.5px, transparent 1.5px) 0 0/32px 32px`
const PAPER_BG = `linear-gradient(90deg, transparent 86px, rgba(225,91,68,.32) 86px 89px, transparent 89px), ${GRID}, #FBF7EE`
const QUOTE = `color:${RED};text-decoration:underline wavy ${RED};text-decoration-thickness:2px;text-underline-offset:7px`

/** 和纸胶带：两端锯齿（固定坐标） */
function tape(w, h, color, css) {
  const n = 6
  const left = Array.from({ length: n + 1 }, (_, i) => `${i % 2 ? 4 : 0}% ${((i * 100) / n).toFixed(1)}%`)
  const right = Array.from({ length: n + 1 }, (_, i) => `${i % 2 ? 96 : 100}% ${(100 - (i * 100) / n).toFixed(1)}%`)
  return `<div style="position:absolute;width:${w}px;height:${h}px;background:${color};clip-path:polygon(${[...left, ...right].join(',')});${css}"></div>`
}

/** @type {Record<string, any>} */
const style = {
  name: 'notebook',
  label: '手账笔记',
  use: '要逐步讲清楚的教程：方格纸、便签字幕、红笔圈画、翻页转场',
  fonts: [{ family: 'TV Notebook', file: 'notebook-wenkai.woff2' }],
  font: `"TV Notebook", ${BRAND.font.sans}`,
  bg: PAPER_BG,
  css: `
@keyframes card-in{from{opacity:0;transform:translateY(30px) rotate(-3deg)}to{opacity:1;transform:rotate(-1deg)}}
@keyframes write{from{clip-path:inset(-10% 100% -10% 0)}to{clip-path:inset(-10% -2% -10% 0)}}
@keyframes sweep{from{transform:scaleX(0)}to{transform:none}}
@keyframes stick{from{opacity:0;transform:var(--r) scale(1.4)}to{opacity:1;transform:var(--r)}}
@keyframes rise{from{opacity:0;transform:translateY(18px)}to{opacity:1;transform:none}}
@keyframes pop{0%{opacity:0;transform:scale(.6)}70%{opacity:1;transform:scale(1.06)}100%{opacity:1;transform:none}}
${DRAW_KF}
`,
  captionSize: (s) => s + 2,
  transitionMs: 1800,
  ripple: { w: 140, h: 140, ms: 560 },
  cursorTip: [4, 4],
  lowerThird: { w: 900, h: 170 }
}
const page = (body, opt) => stylePage(style, body, opt)

/** 左上角的出品方 logo */
const orgFoot = (who, delay) => {
  const logo = orgLogoSvg(26, who.org?.logo)
  return logo ? `<div style="${anim('rise', 360, OUT, delay)};${ORG_CORNER}">${logo}</div>` : ''
}

/** 手绘星星（固定坐标），描线出现 */
const star = (x, y, s, delay, color = RED) =>
  `<svg width="${s}" height="${s}" viewBox="0 0 60 60" style="position:absolute;left:${x}px;top:${y}px;overflow:visible">
  <path d="M30 4 L37 23 L57 23 L41 35 L47 55 L30 43 L13 55 L19 35 L3 23 L23 23 Z" fill="none" stroke="${color}" stroke-width="3.5"
    stroke-linejoin="round" pathLength="1" style="${drawOn(420, delay)}"/></svg>`

/** 标题：逐字写出（从左到右的裁切），下方荧光笔扫过 */
const writtenTitle = (title, delay, size = 88) =>
  `<div style="position:relative;display:inline-block;max-width:1500px">
  <div style="position:absolute;left:-12px;right:-12px;bottom:6px;height:${Math.round(size * 0.36)}px;background:${HIGHLIGHT};transform-origin:left;
    border-radius:4px;${anim('sweep', 420, SOFT, delay + 520)}"></div>
  <div id="fit" style="position:relative;max-width:1500px;font-size:${size}px;line-height:1.25;color:${INK};${anim('write', 640, 'linear', delay)}">${breakable(title)}</div></div>`

function intro({ title, subtitle = '', kicker = '', icon = '', who }, { sting = false } = {}) {
  const t0 = sting ? 900 : 420
  return page(`
<div class="c">
  <div style="position:relative;background:#fff;border:2px solid #E2D7C4;border-radius:6px;box-shadow:0 18px 40px rgba(44,38,33,.16);
    padding:64px 96px 56px;${anim('card-in', 480, OUT, 0)}">
    ${tape(150, 38, MINT, `left:-44px;top:-12px;--r:rotate(-32deg);transform:var(--r);${anim('stick', 260, OUT, 260)}`)}
    ${tape(150, 38, PINK, `right:-44px;top:-12px;--r:rotate(32deg);transform:var(--r);${anim('stick', 260, OUT, 340)}`)}
    <div style="display:flex;flex-direction:column;align-items:center">
      <div style="${anim('pop', 420, OUT, 200)}">${logoSvg('nb', sting ? 132 : 108, icon)}</div>
      ${sting ? `<div style="${anim('rise', 360, OUT, 420)};margin-top:14px;font-size:44px;color:${INK}">${esc(who.name)}</div>` : ''}
      ${sting && who.slogan ? `<div style="${anim('rise', 360, OUT, 500)};margin-top:6px;font-size:30px;color:${PENCIL}">${esc(who.slogan)}</div>` : ''}
      ${
        kicker
          ? `<div style="position:relative;margin-top:28px;font-size:34px;color:${RED};padding:4px 22px;${anim('rise', 300, OUT, t0 - 160)}">${esc(kicker)}
        <svg width="100%" height="100%" viewBox="0 0 100 40" preserveAspectRatio="none" style="position:absolute;left:0;top:0;overflow:visible">
          <path d="${loopPath({ x: 6, y: 6, w: 88, h: 28 }, { pad: 4, overshoot: 0.15, wobble: 0.04 })}" fill="none" stroke="${RED}" stroke-width="2.4"
            vector-effect="non-scaling-stroke" pathLength="1" style="${drawOn(420, t0 - 60)}"/></svg></div>`
          : ''
      }
      <div style="margin-top:22px">${writtenTitle(title, t0)}</div>
      ${subtitle ? `<div style="${anim('rise', 360, OUT, t0 + 620)};margin-top:22px;font-size:36px;color:${PENCIL}">${breakable(subtitle)}</div>` : ''}
    </div>
    ${star(-70, 40, 54, t0 + 500)}
  </div>
</div>
${star(1520, 170, 64, t0 + 640, '#3B9B7A')}
${orgFoot(who, t0 + 700)}`)
}
style.titleScene = (o) => intro(o)
style.stingScene = (o) => intro(o, { sting: true })

/** 片尾：便签纸上画一个大红勾，结果标题带荧光笔，下一步写成箭头列表 */
function outro({ title, lines = [], icon = '', who }) {
  return page(`
<div class="c">
  <div style="position:relative;background:#fff;border:2px solid #E2D7C4;border-radius:6px;box-shadow:0 18px 40px rgba(44,38,33,.16);
    padding:56px 96px 50px;max-width:1500px;${anim('card-in', 420, OUT, 0)}">
    ${tape(160, 40, PINK, `left:50%;top:-20px;margin-left:-80px;--r:rotate(-4deg);transform:var(--r);${anim('stick', 260, OUT, 200)}`)}
    <svg width="120" height="110" viewBox="0 0 120 110" style="position:absolute;left:-60px;top:-40px;overflow:visible">
      <path d="M12 58 L46 92 L108 12" fill="none" stroke="${RED}" stroke-width="12" stroke-linecap="round" stroke-linejoin="round" pathLength="1"
        style="${drawOn(420, 300)}"/></svg>
    ${writtenTitle(title, 120, 76)}
    ${lines.map((l, i) => `<div style="${anim('rise', 320, OUT, 700 + i * 120)};margin-top:18px;font-size:36px;color:${INK};text-align:left">→ ${breakable(l, QUOTE)}</div>`).join('')}
  </div>
  ${infoRow(who, 800 + lines.length * 120)}
  <div style="${anim('rise', 360, OUT, 700)};margin-top:56px;display:flex;align-items:center;justify-content:center;gap:14px;
  font-size:28px;color:${INK}">${logoSvg('nbo', 38, icon)}<span>${esc(who.name)}${who.slogan ? `<span style="color:${PENCIL}"> · ${esc(who.slogan)}</span>` : ''}</span></div>
</div>
${orgFoot(who, 700)}`)
}
style.endScene = outro
style.logoOutroScene = outro

/** 说明卡：贴胶带的卡片。files 是安装教程里解压目录应有的文件，manifest.json 画荧光笔 */
style.insertScene = ({ title, lines = [], files = [] }) =>
  page(`<div class="c">
  <div style="position:relative;background:#fff;border:2px solid #E2D7C4;border-radius:6px;box-shadow:0 18px 40px rgba(44,38,33,.16);padding:50px 80px;max-width:1500px;
    ${anim('card-in', 420, OUT, 0)}">
    ${tape(150, 38, MINT, `left:50%;top:-19px;margin-left:-75px;--r:rotate(3deg);transform:var(--r);${anim('stick', 240, OUT, 180)}`)}
    ${writtenTitle(title, 100, 62)}
    ${lines.map((l, i) => `<div style="${anim('rise', 300, OUT, 520 + i * 100)};margin-top:16px;font-size:34px;color:${INK}">${breakable(l, QUOTE)}</div>`).join('')}
    ${
      files.length
        ? `<div style="${anim('rise', 300, OUT, 700)};margin-top:28px;display:inline-block;text-align:left;font-size:30px;line-height:1.7;color:${INK}">
      <div style="font-size:24px;color:${PENCIL}">解压目录中应能看到：</div>
      ${files.map((f) => `<div>· ${f === 'manifest.json' ? `<span style="background:linear-gradient(transparent 55%, ${HIGHLIGHT} 55%)">${esc(f)}</span>` : esc(f)}</div>`).join('')}</div>`
        : ''
    }
  </div></div>`)

/** 章节目录：已完成的打红勾，当前章红圈序号加荧光笔，未到的是铅笔灰空框 */
function agenda(titles, current, size = 44) {
  return titles
    .map((t, i) => {
      const done = i < current
      const cur = i === current
      const mark = done
        ? `<svg width="${size}" height="${size}" viewBox="0 0 40 40"><rect x="5" y="5" width="30" height="30" rx="3" fill="none" stroke="${PENCIL}" stroke-width="2.5"/>
            <path d="M10 21 L18 29 L34 8" fill="none" stroke="${RED}" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round"/></svg>`
        : cur
          ? `<div style="width:${size}px;height:${size}px;border:3px solid ${RED};border-radius:50%;box-sizing:border-box;color:${RED};font-size:${Math.round(size * 0.62)}px;
              line-height:${size - 6}px;text-align:center">${i + 1}</div>`
          : `<svg width="${size}" height="${size}" viewBox="0 0 40 40"><rect x="5" y="5" width="30" height="30" rx="3" fill="none" stroke="${PENCIL}" stroke-width="2.5"/></svg>`
      const label = cur
        ? `<span style="position:relative;color:${INK}"><span style="position:absolute;left:-6px;right:-6px;bottom:2px;height:40%;background:${HIGHLIGHT}"></span><span style="position:relative">${esc(t)}</span></span>`
        : `<span style="color:${done ? PENCIL : '#6A6055'}">${esc(t)}</span>`
      return `<div style="display:flex;align-items:center;gap:22px;font-size:${size}px;white-space:nowrap">${mark}${label}</div>`
    })
    .join('')
}

/** 章节过渡：一张方格纸从右侧盖过来（写着章节目录），盖满时换画面，再向左翻走 */
style.transitionScene = ({ from, to, titles, current, ms }) => {
  const img = 'position:absolute;inset:0;width:100%;height:100%;display:block'
  const swap = Math.round(ms * 0.45)
  const dur = ms - 40
  const longest = Math.max(...titles.map((t) => [...t].length))
  const size = Math.max(36, Math.min(60, Math.floor(900 / (longest + 2))))
  // 页码大字，红笔圈住；纸盖满（26%）后开始描圈
  const ring = loopPath({ x: 40, y: 40, w: 240, h: 240 }, { pad: 0, overshoot: 0.1, wobble: 0.03 })
  return page(
    `<img src="${from}" style="${img}"><img src="${to}" style="${img};${anim('fadein', 40, 'linear', swap)}">
<div style="position:absolute;inset:0;background:${PAPER_BG};box-shadow:-30px 0 60px rgba(44,38,33,.28);animation:sheet ${dur}ms cubic-bezier(.65,0,.35,1) both">
  <div style="position:absolute;inset:0 0 0 90px;display:flex;align-items:center;justify-content:center;gap:110px">
    <div style="position:relative;flex:none;width:320px;height:320px">
      <svg width="320" height="320" viewBox="0 0 320 320" style="position:absolute;inset:0;overflow:visible">
        <path d="${ring}" pathLength="1" fill="none" stroke="${RED}" stroke-width="7" stroke-linecap="round" style="${drawOn(420, Math.round(ms * 0.26))}"/></svg>
      <div style="position:absolute;inset:0;display:flex;align-items:center;justify-content:center;font-size:200px;line-height:1;color:${INK}">${current + 1}</div>
      <div style="position:absolute;right:-30px;bottom:6px;font-size:52px;color:${PENCIL}">/ ${titles.length}</div>
    </div>
    <div style="display:flex;flex-direction:column;gap:${Math.round(size * 0.55)}px">
      <div style="font-size:${Math.round(size * 0.72)}px;color:${RED}">第 ${current + 1} 页 / 共 ${titles.length} 页</div>
      ${agenda(titles, current, size)}
    </div>
  </div>
  ${tape(170, 42, MINT, '--r:rotate(-8deg);transform:var(--r);left:120px;top:70px')}
</div>`,
    {
      css: `@keyframes sheet{0%{transform:translateX(102%) rotate(3deg)}26%,68%{transform:none}96%,100%{transform:translateX(-104%) rotate(-3deg)}}`
    }
  )
}

/** 宣传片的章节条：薄荷色索引签，胶带固定，从左侧滑入 */
style.lowerThirdScene = ({ index, total, title, ms }) =>
  page(
    `<div style="position:absolute;left:14px;bottom:34px;animation:lt-out 260ms ${OUT} ${ms - 260}ms both">
  <div style="position:relative;${anim('rise', 360, OUT, 0)};display:flex;align-items:center;gap:18px;background:#fff;border:2px solid #E2D7C4;border-radius:6px;
    box-shadow:0 10px 24px rgba(44,38,33,.2);padding:14px 30px 14px 22px">
    <div style="width:52px;height:52px;border:3px solid ${RED};border-radius:50%;box-sizing:border-box;color:${RED};font-size:26px;line-height:46px;text-align:center">${index + 1}/${total}</div>
    <div id="fit" style="font-size:38px;color:${INK};white-space:nowrap">${esc(title)}</div>
    ${tape(110, 30, MINT, '--r:rotate(-6deg);transform:var(--r);left:-30px;top:-14px')}</div></div>`,
    {
      transparent: true,
      ...style.lowerThird,
      css: '@keyframes lt-out{from{opacity:1}to{opacity:0;transform:translateX(-30px)}}'
    }
  )

/** 字幕：黄色便签，顶部一段粉色胶带；「」里的界面原文用红色波浪线标出 */
style.captionHtml = (text, size, { chip = '', title = '' } = {}) => {
  const box = `color:${INK};font-size:${size}px;line-height:1.45;letter-spacing:.5px;word-break:keep-all;overflow-wrap:anywhere;text-wrap:balance`
  const chipEl = chip
    ? `<div style="flex:none;min-width:${size * 1.9}px;height:${size * 1.6}px;background:${RED};border:3px solid ${RED};border-radius:50%;box-sizing:border-box;color:#FFFDF7;
        font-size:${size - 6}px;line-height:${size * 1.6 - 6}px;text-align:center;transform:rotate(-6deg)">${esc(chip)}</div>`
    : ''
  return `<div id="c" style="padding:24px 20px 20px 16px">
  <div class="cap" style="position:relative;display:flex;align-items:center;gap:16px;background:${STICKY};border:2px solid #E3CB72;border-radius:3px 3px 3px 18px;
    box-shadow:0 10px 22px rgba(44,38,33,.28),3px 5px 0 rgba(196,170,104,.5);padding:12px 30px 12px ${chip ? 18 : 30}px">
    ${tape(112, 30, PINK, 'left:50%;top:-17px;margin-left:-56px;--r:rotate(-3deg);transform:var(--r)').replace('<div ', '<div class="tp" ')}
    ${chipEl}<div style="max-width:${16 * size}px">
      ${title ? `<div style="font-size:${Math.round(size * 0.7)}px;line-height:1.3;color:#4B4239;white-space:nowrap">${esc(title)}</div>` : ''}
      <div data-fit style="${box};text-align:${chip ? 'left' : 'center'}">${breakable(text, QUOTE)}</div></div></div></div>
<style>@keyframes cap-in{from{opacity:0;transform:translateY(-16px) rotate(-2deg)}to{opacity:1;transform:none}}
@keyframes tp-in{from{opacity:0;transform:var(--r) scaleX(.2)}to{opacity:1;transform:var(--r)}}
.cap{animation:cap-in 260ms ${OUT} both}.tp{animation:tp-in 180ms ${OUT} 170ms both}</style>`
}
style.captionEnterMs = 360
style.chipHtml = (chip, title, size) => style.captionHtml(title, size, { chip })

/** 光标：一支铅笔，笔尖在左上角 */
style.cursorHtml = () =>
  `<div id="c" style="width:56px;height:56px"><svg width="56" height="56" viewBox="0 0 56 56" style="filter:drop-shadow(1px 2px 1.5px rgba(0,0,0,.3))">
  <path d="M4 4 L17 9 L45 37 L37 45 L9 17 Z" fill="#F6C64A" stroke="${INK}" stroke-width="2.4" stroke-linejoin="round"/>
  <path d="M4 4 L17 9 L13 13 L9 17 Z" fill="#F2D3A2" stroke="${INK}" stroke-width="2.4" stroke-linejoin="round"/>
  <path d="M4 4 L9.5 6 L6 9.5 Z" fill="${INK}"/>
  <path d="M45 37 L37 45 L42 50 L50 42 Z" fill="#F4A0AE" stroke="${INK}" stroke-width="2.4" stroke-linejoin="round"/></svg></div>`

/** 点击：红笔快速圈一下 */
style.rippleScene = () =>
  page(
    `<svg width="140" height="140" viewBox="0 0 140 140" style="position:absolute;left:0;top:0;animation:rp-out 200ms linear 360ms both">
  <path d="${loopPath({ x: 46, y: 46, w: 48, h: 48 }, { pad: 8, overshoot: 0.2, wobble: 0.06 })}" fill="none" stroke="${RED}" stroke-width="5"
    stroke-linecap="round" pathLength="1" style="${drawOn(260, 0, 'ease-out')}"/></svg>`,
    { transparent: true, w: 140, h: 140, css: '@keyframes rp-out{from{opacity:1}to{opacity:0}}' }
  )

style.badgeHtml = (factor) =>
  `<div id="c" style="padding:6px 8px"><div style="transform:rotate(2deg);background:#EBD7AE;color:${INK};font-size:20px;padding:3px 14px;border-radius:3px;
  box-shadow:0 3px 8px rgba(44,38,33,.25);white-space:nowrap">» ${factor}× 加速</div></div>`

/** 高亮框：红笔画的方框（四条略歪的边） */
style.highlightHtml = (w, h) => {
  const W = Math.max(8, Math.round(w)) + 12
  const H = Math.max(8, Math.round(h)) + 12
  const d = `M8 ${7} L${W - 5} 5 L${W - 7} ${H - 6} L6 ${H - 8} Z`
  return `<div id="c" style="width:${W}px;height:${H}px;margin:-6px"><svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <path d="${d}" fill="none" stroke="${RED}" stroke-width="3.5" stroke-linejoin="round"/></svg></div>`
}

/** 窗口外框：方格纸上贴着一张截图，左上和右上各一段胶带 */
style.frameHtml = (g) =>
  `<div id="c" style="width:1920px;height:1080px;background:${PAPER_BG};position:relative">
  <div style="position:absolute;left:${g.x0}px;top:${g.y0}px;width:${g.ww}px;height:${g.wh}px;border-radius:6px;background:#fff;border:2px solid #E2D7C4;
    box-sizing:border-box;box-shadow:0 16px 36px rgba(44,38,33,.16);overflow:hidden">
    ${g.bar ? `<div style="height:${g.bar}px;background:#F6EFE1;border-bottom:2px dashed #DCCFBB;box-sizing:border-box"></div>` : ''}</div>
  ${tape(150, 38, MINT, `left:${g.x0 - 50}px;top:${g.y0 - 6}px;transform:rotate(-34deg)`)}
  ${tape(150, 38, PINK, `left:${g.x0 + g.ww - 100}px;top:${g.y0 - 6}px;transform:rotate(34deg)`)}</div>`

/** 标注：红笔箭头和圈、荧光笔下划线，一笔画出 */
style.markScene = ({ kind, w, h, box, arrow, ms }) => {
  let body
  if (kind === 'arrow') {
    const g = arrowGeom(arrow, { head: 30, bend: 0.28, spread: 0.55 })
    const head = `M${g.left.x.toFixed(1)} ${g.left.y.toFixed(1)} L${g.tip.x} ${g.tip.y} L${g.right.x.toFixed(1)} ${g.right.y.toFixed(1)}`
    const line = (
      color,
      width
    ) => `<path d="${g.d}" fill="none" stroke="${color}" stroke-width="${width}" stroke-linecap="round" pathLength="1" style="${drawOn(420, 0)}"/>
      <path d="${head}" fill="none" stroke="${color}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round" pathLength="1" style="${drawOn(180, 400)}"/>`
    body = line(HALO, 13) + line(RED, 7)
  } else if (kind === 'circle') {
    const d = loopPath(box, { pad: 16, overshoot: 0.2, wobble: 0.05 })
    const line = (color, width) =>
      `<path d="${d}" fill="none" stroke="${color}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round" pathLength="1" style="${drawOn(480, 0)}"/>`
    body = line(HALO, 12.5) + line(RED, 6.5)
  } else {
    // 荧光笔条贴在目标下沿外侧，不盖住文字；下面再用红笔描一道波浪线
    const y = box.y + box.h + 4
    const x0 = box.x - 6
    const x1 = box.x + box.w + 6
    const n = Math.max(3, Math.round((x1 - x0) / 28))
    const step = (x1 - x0) / n
    const wave =
      `M${x0} ${y + 22}` +
      Array.from(
        { length: n },
        (_, i) =>
          ` Q${(x0 + step * (i + 0.5)).toFixed(1)} ${y + (i % 2 ? 28 : 16)} ${(x0 + step * (i + 1)).toFixed(1)} ${y + 22}`
      ).join('')
    body = `<rect x="${x0}" y="${y}" width="${x1 - x0}" height="14" rx="5" fill="${MARKER}"
      style="transform-box:fill-box;transform-origin:left;${anim('sweep', 340, SOFT, 0)}"/>
      <path d="${wave}" fill="none" stroke="${RED}" stroke-width="3.5" stroke-linecap="round" pathLength="1" style="${drawOn(260, 220)}"/>`
  }
  return page(
    `<svg class="mk" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" style="position:absolute;left:0;top:0;overflow:visible">${body}</svg>`,
    {
      transparent: true,
      w,
      h,
      css: markFade(ms)
    }
  )
}

/** 封面：方格纸，产品截图像照片一样用胶带贴着，手写大标题带荧光笔 */
style.coverScene = ({ w, h, title, subtitle = '', kicker = '', shots, icon, who }) => {
  const portrait = h > w
  const wide = w / h > 2
  const textW = portrait ? w - 140 : Math.round(w * 0.46)
  const shotBox = portrait ? { w: w - 200, h: Math.round(h * 0.44) } : { w: Math.round(w * 0.42), h: h - 220 }
  const row = shotRow(shots, shotBox.w, shotBox.h)
  const [size, min] = portrait ? [128, 100] : wide ? [116, 72] : [140, 92]
  const text = `<div style="flex:none;width:${textW}px;display:flex;flex-direction:column;align-items:${portrait ? 'center' : 'flex-start'};gap:${wide ? 14 : 24}px;text-align:${portrait ? 'center' : 'left'}">
    <div style="display:flex;align-items:center;gap:14px">${logoSvg('cvn', wide ? 60 : 78, icon)}<div style="font-size:${wide ? 28 : 34}px;color:${INK}">${esc(who.name)}</div></div>
    ${kicker ? `<div style="display:inline-block;border:3px solid ${RED};border-radius:40px;color:${RED};font-size:${wide ? 26 : 34}px;padding:2px 22px;transform:rotate(-3deg)">${esc(kicker)}</div>` : ''}
    <div id="fit" data-autofit="${min},2,4" style="font-size:${size}px;line-height:1.22;color:${INK};word-break:keep-all;overflow-wrap:anywhere"><span style="background:linear-gradient(transparent 58%, ${HIGHLIGHT} 58% 90%, transparent 90%);-webkit-box-decoration-break:clone;box-decoration-break:clone;padding:0 8px">${breakable(title)}</span></div>
    ${subtitle && !wide ? `<div style="font-size:38px;color:${PENCIL}">${breakable(subtitle)}</div>` : ''}</div>`
  const shot = row.w
    ? `<div style="flex:none;position:relative;transform:rotate(${portrait ? -1.5 : 2}deg);background:#fff;padding:14px 14px 44px;box-shadow:0 20px 44px rgba(44,38,33,.24)">
        <div style="border:1px solid #e5dccb">${row.html}</div>
        ${tape(170, 44, MINT, 'left:-50px;top:-14px;transform:rotate(-30deg)')}${tape(170, 44, PINK, 'right:-50px;top:-14px;transform:rotate(30deg)')}</div>`
    : ''
  return stylePage(
    style,
    `<div style="position:absolute;inset:0;display:flex;${portrait ? 'flex-direction:column;justify-content:center;gap:80px' : 'justify-content:center;gap:80px'};align-items:center;padding:${portrait ? '80px 70px' : '0 90px'};box-sizing:border-box">${text}${shot}</div>
${star(w - 170, 50, 70, 0)}${star(60, h - 150, 56, 0, '#3B9B7A')}`,
    { w, h }
  )
}

/** 地址栏：手账里贴的一条纸签，虚线边 */
style.urlPill = {
  box: `border-radius:4px;background:#FFFDF7;border:2px dashed #CBBBA3;color:${INK};font-size:17px`,
  chip: `background:#D7EFE4;border-radius:3px;padding:0 8px;font-size:15px;color:${INK}`
}

export default style
