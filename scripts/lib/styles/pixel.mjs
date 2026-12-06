// pixel：像素冒险风。深靛夜空、阶梯像素边框、对话框逐字出现的字幕、按列落下的方块帘转场、「任务完成」片尾。
// 适合有明确步骤和完成结果的上手演示。字体：Fusion Pixel 12px（brand/fonts/pixel-fusion-12px.woff2），
// 字号只用 12 的整数倍并关闭抗锯齿，否则笔画粗细不均。动画一律用 steps() 缓动，呈现逐格跳动的节奏。
import { BRAND, logoSvg, orgLogoSvg } from '../brand.mjs'
import { ORG_CORNER, breakable, infoRow } from '../scenes.mjs'
import { anim, arrowGeom, esc, graphemes, markFade, perChar, shotRow, stylePage } from './common.mjs'

const NIGHT = '#1A1B2E'
const BOX = '#141830'
const LIGHT = '#F4F0E6'
const OUTL = '#0F101E'
const CYAN = '#2CE8F5'
const GOLD = '#FEE761'
const GREEN = '#38B764'
const RED = '#E43B44'
const QUOTE = `color:${GOLD}`

// 固定位置的像素星（伪随机写死成常量）
const STARS = [
  [140, 120],
  [420, 260],
  [760, 90],
  [1010, 210],
  [1330, 140],
  [1620, 280],
  [1790, 90],
  [230, 470],
  [1700, 520],
  [90, 820],
  [380, 960],
  [1480, 900],
  [1840, 760],
  [640, 1010],
  [1180, 1000],
  [960, 60],
  [560, 400],
  [1260, 420],
  [300, 680],
  [1580, 700]
]
const starField = (w = 1920, h = 1080, color = 'rgba(244,240,230,.55)') =>
  `<div style="position:absolute;left:0;top:0;width:4px;height:4px;box-shadow:${STARS.filter(([x, y]) => x < w && y < h)
    .map(([x, y], i) => `${x}px ${y}px 0 ${i % 5 === 0 ? 2 : 0}px ${i % 3 === 0 ? CYAN : color}`)
    .join(',')}"></div>`

/** 阶梯像素边框：内圈 b、外圈 o 各 u 像素，四角缺一格 */
const pixelBorder = (b, o, u = 4) =>
  [
    `0 -${u}px 0 0 ${b}`,
    `0 ${u}px 0 0 ${b}`,
    `-${u}px 0 0 0 ${b}`,
    `${u}px 0 0 0 ${b}`,
    `0 -${2 * u}px 0 0 ${o}`,
    `0 ${2 * u}px 0 0 ${o}`,
    `-${2 * u}px 0 0 0 ${o}`,
    `${2 * u}px 0 0 0 ${o}`,
    `-${u}px -${u}px 0 0 ${o}`,
    `${u}px -${u}px 0 0 ${o}`,
    `-${u}px ${u}px 0 0 ${o}`,
    `${u}px ${u}px 0 0 ${o}`
  ].join(',')

const PIX = '-webkit-font-smoothing:none;font-smooth:never;image-rendering:pixelated'
/** 字号取 12 的整数倍 */
const px12 = (s) => Math.max(24, Math.round(s / 12) * 12)
/** 深色字的像素描边 + 右下阶梯投影 */
const pixelShadow = (c = OUTL, u = 4) =>
  `${u}px 0 0 ${c},-${u}px 0 0 ${c},0 ${u}px 0 ${c},0 -${u}px 0 ${c},${2 * u}px ${2 * u}px 0 ${c}`

/** @type {Record<string, any>} */
const style = {
  name: 'pixel',
  label: '像素冒险',
  use: '有明确步骤和完成结果的上手演示：像素边框、对话框逐字字幕、方块帘转场',
  fonts: [{ family: 'TV Pixel', file: 'pixel-fusion-12px.woff2' }],
  font: `"TV Pixel", ${BRAND.font.sans}`,
  // 一格 24 px 平铺：repeating-linear-gradient 铺满整屏时，Chromium 会在部分区域把网格线画粗
  bg: `linear-gradient(0deg, rgba(255,255,255,.035) 2px, transparent 2px) 0 0/24px 24px,
    linear-gradient(90deg, rgba(255,255,255,.035) 2px, transparent 2px) 0 0/24px 24px, ${NIGHT}`,
  css: `
body{${PIX}}
@keyframes drop{from{transform:translateY(-60px);opacity:0}to{transform:none;opacity:1}}
@keyframes blink{0%,49%{opacity:1}50%,100%{opacity:0}}
@keyframes blink-on{0%,49%{opacity:0}50%,100%{opacity:1}}
@keyframes open-y{from{clip-path:inset(46% -40px)}to{clip-path:inset(-40px -40px)}}
@keyframes slide{from{transform:translateX(-120px);opacity:0}to{transform:none;opacity:1}}
@keyframes show{from{opacity:0}to{opacity:1}}
@keyframes bob{0%,100%{transform:none}50%{transform:translateY(-8px)}}
`,
  captionSize: (s) => px12(s + 4),
  transitionMs: 1800,
  ripple: { w: 160, h: 160, ms: 480 },
  cursorTip: [1, 1],
  lowerThird: { w: 900, h: 180 }
}
const page = (body, opt) => stylePage(style, body, opt)
const st = (name, ms, n, delay = 0) => `animation:${name} ${ms}ms steps(${n},end) ${delay}ms both`

const plate = (inner, pad = '10px 18px') =>
  inner && `<div style="background:${LIGHT};box-shadow:${pixelBorder(LIGHT, OUTL)};padding:${pad}">${inner}</div>`

/** 左上角的出品方 logo，放在浅色像素牌上 */
const orgFoot = (who, delay) => {
  const logo = orgLogoSvg(26, who.org?.logo)
  return logo ? `<div style="${st('show', 1, 1, delay)};${ORG_CORNER}">${plate(logo)}</div>` : ''
}

const tag = (text, color, delay, size = 24) =>
  `<div style="${st('slide', 240, 4, delay)};display:inline-block;background:${color};color:${OUTL};font-size:${size}px;line-height:1;padding:10px 18px;
    box-shadow:${pixelBorder(color, OUTL)}">${esc(text)}</div>`

function intro({ title, subtitle = '', kicker = '', icon = '', who }, { sting = false } = {}) {
  const t0 = sting ? 1000 : 520
  return page(`${starField()}
<div class="c">
  <div style="${st('drop', 360, 6, 80)}">${plate(logoSvg('px', sting ? 132 : 108, icon), '14px')}</div>
  ${sting ? `<div style="${st('show', 1, 1, 440)};margin-top:30px;font-size:48px;color:${LIGHT}">${esc(who.name)}</div>` : ''}
  ${sting && who.slogan ? `<div style="${st('show', 1, 1, 560)};margin-top:12px;font-size:24px;color:${CYAN}">${esc(who.slogan)}</div>` : ''}
  <div style="margin-top:34px">${kicker ? tag(kicker, CYAN, t0 - 200) : ''}</div>
  <div id="fit" style="${st('drop', 300, 5, t0)};margin-top:30px;max-width:1560px;font-size:84px;line-height:1.3;color:${GOLD};text-shadow:${pixelShadow()}">${breakable(title)}</div>
  ${subtitle ? `<div style="${st('show', 1, 1, t0 + 360)};margin-top:22px;font-size:36px;color:${LIGHT}">${breakable(subtitle)}</div>` : ''}
  <div style="margin-top:40px;font-size:36px;color:${LIGHT};${st('show', 1, 1, t0 + 520)}"><span style="animation:blink-on 500ms steps(1,end) ${t0 + 520}ms 3 both">▶</span> 开始</div>
</div>
${orgFoot(who, t0 + 600)}`)
}
style.titleScene = (o) => intro(o)
style.stingScene = (o) => intro(o, { sting: true })

/** 像素星爆：从中心按 steps 向外跳出的方块 */
const burst = (x, y, delay, n = 12, r = 150) =>
  Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2
    const dx = Math.round((Math.cos(a) * r) / 4) * 4
    const dy = Math.round((Math.sin(a) * r) / 4) * 4
    return `<div style="position:absolute;left:${x}px;top:${y}px;width:12px;height:12px;background:${i % 2 ? GOLD : CYAN};
      animation:bs${i} 420ms steps(5,end) ${delay}ms both"></div><style>@keyframes bs${i}{from{transform:none;opacity:1}to{transform:translate(${dx}px,${dy}px);opacity:0}}</style>`
  }).join('')

/** 片尾：「任务完成！」横幅与星爆，结果和下一步写在对话框里 */
function outro({ title, lines = [], icon = '', who }) {
  return page(`${starField()}
<div class="c">
  <div style="position:relative;${st('open-y', 200, 4, 0)}">
    <div style="font-size:48px;color:${OUTL};background:${GOLD};padding:12px 34px;box-shadow:${pixelBorder(GOLD, OUTL)}">★ 任务完成！★</div>
    ${burst(0, 0, 220).replace(/left:0px;top:0px/g, 'left:calc(50% - 6px);top:calc(50% - 6px)')}
  </div>
  <div style="${st('open-y', 200, 4, 300)};margin-top:44px;background:${BOX};box-shadow:${pixelBorder(LIGHT, OUTL)};padding:30px 56px;max-width:1500px">
    <div id="fit" style="max-width:1400px;font-size:60px;line-height:1.3;color:${LIGHT}">${breakable(title, QUOTE)}</div>
    ${lines.map((l, i) => `<div style="${st('show', 1, 1, 560 + i * 160)};margin-top:18px;font-size:36px;color:${CYAN};text-align:left">▶ ${breakable(l, QUOTE)}</div>`).join('')}
  </div>
  ${infoRow(who, 600 + lines.length * 160)}
  <div style="${st('show', 1, 1, 700)};margin-top:56px;display:flex;align-items:center;justify-content:center;gap:16px;
  font-size:24px;color:${LIGHT}">${plate(logoSvg('pxo', 36, icon), '4px')}<span>${esc(who.name)}${who.slogan ? ` · ${esc(who.slogan)}` : ''}</span></div>
</div>
${orgFoot(who, 700)}`)
}
style.endScene = outro
style.logoOutroScene = outro

/** 说明卡：像素对话框。files 是安装教程里解压目录应有的文件，manifest.json 用金色 */
style.insertScene = ({ title, lines = [], files = [] }) =>
  page(`${starField()}<div class="c">
  <div style="${st('open-y', 200, 4, 0)};background:${BOX};box-shadow:${pixelBorder(LIGHT, OUTL)};padding:40px 64px;max-width:1500px">
    <div id="fit" style="max-width:1400px;font-size:60px;line-height:1.3;color:${GOLD}">${breakable(title)}</div>
    ${lines.map((l, i) => `<div style="${st('show', 1, 1, 300 + i * 140)};margin-top:16px;font-size:36px;color:${LIGHT}">${breakable(l, QUOTE)}</div>`).join('')}
    ${
      files.length
        ? `<div style="${st('show', 1, 1, 300 + lines.length * 140)};margin-top:28px;display:inline-block;text-align:left;font-size:36px;line-height:1.5;color:${LIGHT}">
      <div style="font-size:24px;color:${CYAN}">▶ 解压目录中应能看到：</div>
      ${files.map((f) => `<div style="color:${f === 'manifest.json' ? GOLD : LIGHT}">${f === 'manifest.json' ? '★' : '·'} ${esc(f)}</div>`).join('')}</div>`
        : ''
    }
  </div></div>`)

/** 章节过渡：8 列方块帘依次落下盖住上一章，显示「第 N 关」和关卡列表，换画面后依次升起 */
style.transitionScene = ({ from, to, titles, current, ms }) => {
  const img = 'position:absolute;inset:0;width:100%;height:100%;display:block'
  const swap = Math.round(ms * 0.45)
  const cols = 8
  const lag = 40
  const colDur = ms - 40 - lag * (cols - 1)
  const curtain = Array.from(
    { length: cols },
    (_, i) =>
      `<div style="position:absolute;top:0;bottom:0;left:${i * 240}px;width:240px;background:${style.bg};
      animation:col ${colDur}ms steps(18,end) ${i * lag}ms both"></div>`
  ).join('')
  const list = titles
    .map((t, i) => {
      const c = i < current ? GREEN : i === current ? GOLD : '#6b6f9a'
      const mark = i < current ? '■' : i === current ? '▶' : '□'
      return `<div style="font-size:36px;color:${c};white-space:nowrap">${mark} ${esc(t)}</div>`
    })
    .join('')
  return page(
    `<img src="${from}" style="${img}"><img src="${to}" style="${img};${anim('fadein', 40, 'linear', swap)}">
${curtain}
<div style="position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:26px;animation:txt ${ms - 40}ms steps(1,end) both">
  <div style="font-size:96px;color:${GOLD};text-shadow:${pixelShadow()}">第 ${current + 1} 关</div>
  <div style="display:flex;flex-direction:column;gap:14px;background:${BOX};box-shadow:${pixelBorder(LIGHT, OUTL)};padding:26px 44px">${list}</div>
</div>`,
    {
      css: `@keyframes col{0%{transform:translateY(-100%)}24%,72%{transform:none}100%{transform:translateY(-100%)}}
@keyframes txt{0%,26%{opacity:0}27%,68%{opacity:1}69%,100%{opacity:0}}`
    }
  )
}

style.lowerThirdScene = ({ index, total, title, ms }) =>
  page(
    `<div style="position:absolute;left:20px;bottom:36px;animation:lt-out 240ms steps(4,end) ${ms - 240}ms both">
  <div style="${st('slide', 280, 5, 0)};display:flex;align-items:center;gap:20px;background:${BOX};box-shadow:${pixelBorder(LIGHT, OUTL)};padding:16px 30px">
    <div style="font-size:24px;color:${OUTL};background:${GOLD};padding:8px 12px">任务 ${index + 1}/${total}</div>
    <div id="fit" style="font-size:36px;color:${LIGHT};white-space:nowrap">${esc(title)}</div></div></div>`,
    {
      transparent: true,
      ...style.lowerThird,
      css: '@keyframes lt-out{from{opacity:1}to{opacity:0;transform:translateX(-40px)}}'
    }
  )

/** 字幕：RPG 对话框，框体按格展开，文字逐字出现，右下角金色 ▼ 闪动 */
const TYPE_START = 180
const typeStep = (n) => Math.max(18, Math.min(34, Math.round(900 / Math.max(1, n))))
style.captionHtml = (text, size, { chip = '', title = '' } = {}) => {
  const raw = breakable(text, QUOTE)
  const n = graphemes(text).length
  const { html } = perChar(raw, { start: TYPE_START, step: typeStep(n) })
  const box = `color:${LIGHT};font-size:${size}px;line-height:1.4;word-break:keep-all;overflow-wrap:anywhere;text-wrap:balance`
  const chipEl = chip
    ? `<div style="flex:none;background:${GOLD};color:${OUTL};font-size:${px12(size * 0.67)}px;line-height:1;padding:8px 10px;box-shadow:${pixelBorder(GOLD, OUTL, 3)}">${esc(chip)}</div>`
    : ''
  return `<div id="c" style="padding:14px 18px 18px 14px">
  <div class="cap" style="position:relative;display:flex;align-items:center;gap:20px;background:${BOX};box-shadow:${pixelBorder(LIGHT, OUTL)};
    padding:14px 40px 14px ${chip ? 20 : 34}px">${chipEl}
    <div style="max-width:${16 * size}px">
      ${title ? `<div style="font-size:24px;line-height:1.4;color:${CYAN};white-space:nowrap">▶ ${esc(title)}</div>` : ''}
      <div data-fit style="${box};text-align:${chip ? 'left' : 'center'}">${html}</div></div>
    <div style="position:absolute;right:12px;bottom:6px;font-size:24px;color:${GOLD};animation:blink 600ms steps(1,end) 0ms infinite">▼</div></div></div>
<style>.cap{animation:open-y 160ms steps(4,end) both}
.ch{animation:show 1ms steps(1,end) both}</style>`
}
style.captionEnterMs = (text) => {
  const n = graphemes(text).length
  return TYPE_START + typeStep(n) * n + 60
}
style.chipHtml = (chip, title, size) =>
  `<div id="c" style="padding:14px 18px 18px 14px"><div style="display:flex;align-items:center;gap:20px;background:${BOX};box-shadow:${pixelBorder(LIGHT, OUTL)};padding:14px 34px 14px 20px">
  <div style="flex:none;background:${GOLD};color:${OUTL};font-size:${px12(size * 0.67)}px;line-height:1;padding:8px 10px;box-shadow:${pixelBorder(GOLD, OUTL, 3)}">${esc(chip)}</div>
  <div style="font-size:${size}px;line-height:1.4;color:${CYAN};white-space:nowrap">${esc(title)}</div></div></div>`

// 光标位图：X 深色描边，O 白色填充，每格 3 px
const ARROW = [
  'X',
  'XX',
  'XOX',
  'XOOX',
  'XOOOX',
  'XOOOOX',
  'XOOOOOX',
  'XOOOOOOX',
  'XOOOOOOOX',
  'XOOOOOOOOX',
  'XOOOOOXXXXX',
  'XOOXOOX',
  'XOX XOOX',
  'XX  XOOX',
  'X    XOOX',
  '     XOOX',
  '      XX'
]
const bitmap = (rows, u, colors) =>
  rows
    .flatMap((r, y) =>
      [...r].map((c, x) =>
        colors[c] ? `<rect x="${x * u}" y="${y * u}" width="${u}" height="${u}" fill="${colors[c]}"/>` : ''
      )
    )
    .join('')
style.cursorHtml = () =>
  `<div id="c" style="width:42px;height:54px"><svg width="42" height="54" viewBox="0 0 42 54" shape-rendering="crispEdges">
  ${bitmap(ARROW, 3, { X: OUTL, O: LIGHT })}</svg></div>`

/** 点击：方形波纹分三格扩散，四角方块飞出 */
style.rippleScene = () => {
  const sq = [
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
    [0, -1.3],
    [0, 1.3],
    [-1.3, 0],
    [1.3, 0]
  ]
    .map(
      (
        [dx, dy],
        i
      ) => `<div style="position:absolute;left:74px;top:74px;width:12px;height:12px;background:${i % 2 ? GOLD : CYAN};
      animation:fly${i} 420ms steps(5,end) both"></div><style>@keyframes fly${i}{from{transform:none;opacity:1}to{transform:translate(${Math.round(dx * 15) * 4}px,${Math.round(dy * 15) * 4}px);opacity:0}}</style>`
    )
    .join('')
  return page(
    `<div style="position:absolute;left:44px;top:44px;width:72px;height:72px;box-sizing:border-box;border:6px solid ${GOLD};animation:ring 360ms steps(3,end) both"></div>${sq}`,
    {
      transparent: true,
      w: 160,
      h: 160,
      css: '@keyframes ring{from{transform:scale(.4);opacity:1}to{transform:scale(1.3);opacity:0}}'
    }
  )
}

style.badgeHtml = (factor) =>
  `<div id="c" style="padding:6px 8px"><div style="background:${RED};color:${GOLD};font-size:24px;line-height:1;padding:6px 12px;box-shadow:${pixelBorder(RED, OUTL, 3)};
  white-space:nowrap">▶▶ ${factor}× 加速</div></div>`

/** 高亮框：青色四角准星 */
const corners = (W, H, len, t, color) =>
  [
    [0, 0, len, t],
    [0, 0, t, len],
    [W - len, 0, len, t],
    [W - t, 0, t, len],
    [0, H - t, len, t],
    [0, H - len, t, len],
    [W - len, H - t, len, t],
    [W - t, H - len, t, len]
  ]
    .map(([x, y, w, h]) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${color}"/>`)
    .join('')
style.highlightHtml = (w, h) => {
  const W = Math.max(16, Math.round(w)) + 16
  const H = Math.max(16, Math.round(h)) + 16
  return `<div id="c" style="width:${W}px;height:${H}px;margin:-8px"><svg width="${W}" height="${H}" shape-rendering="crispEdges">
  ${corners(W, H, Math.min(28, W / 3), 10, OUTL)}${corners(W - 4, H - 4, Math.min(24, W / 3), 6, CYAN).replace(/<rect x="(\d+(?:\.\d+)?)" y="(\d+(?:\.\d+)?)"/g, (_, x, y) => `<rect x="${+x + 2}" y="${+y + 2}"`)}</svg></div>`
}

/** 窗口外框：夜空背景上的像素窗，浅色阶梯边框 + 深色外圈 */
style.frameHtml = (g) =>
  `<div id="c" style="width:1920px;height:1080px;background:${style.bg};position:relative">${starField()}
  <div style="position:absolute;left:${g.x0}px;top:${g.y0}px;width:${g.ww}px;height:${g.wh}px;background:#fff;box-shadow:${pixelBorder('#D9D4C7', OUTL, 6)}">
    ${g.bar ? `<div style="position:relative;height:${g.bar}px;background:#D9D4C7"></div>` : ''}</div></div>`

/**
 * 标注：arrow 是金色方块箭头，沿方向来回点两下；circle 是四角准星从外圈收紧到目标再闪一次；
 * underline 是一条金色像素粗线，从左到右分 8 格露出
 */
style.markScene = ({ kind, w, h, box, arrow, ms }) => {
  let body
  if (kind === 'arrow') {
    const g = arrowGeom(arrow, { bend: 0 })
    const len = Math.hypot(arrow.x2 - arrow.x1, arrow.y2 - arrow.y1)
    const L = Math.round(len)
    // 指向右的方块箭头，旋转到箭头方向；尖端在 (0, 0)
    const shape = `M0 0 L-36 -36 L-36 -16 L-${L} -16 L-${L} 16 L-36 16 L-36 36 Z`
    body = `<g transform="translate(${arrow.x2} ${arrow.y2}) rotate(${g.angle.toFixed(1)})">
      <g style="animation:poke 600ms steps(2,end) 180ms 2 both">
      <path d="${shape}" fill="${OUTL}" transform="translate(4 4)"/>
      <path d="${shape}" fill="${GOLD}" stroke="${OUTL}" stroke-width="5" stroke-linejoin="miter"/></g></g>`
  } else if (kind === 'circle') {
    // 角框 16px 粗、从外沿向内画：外扩 24 让内沿离目标 8px，不压住目标里的文字
    const pad = 24
    const W = box.w + 2 * pad
    const H = box.h + 2 * pad
    body = `<g transform="translate(${box.x - pad} ${box.y - pad})"><g style="transform-box:view-box;transform-origin:${W / 2}px ${H / 2}px;animation:tighten 320ms steps(4,end) both">
      <g style="animation:mk-blink 240ms steps(1,end) 420ms 2 forwards">${corners(W, H, Math.min(60, W / 3), 16, OUTL)}
      <g transform="translate(4 4)">${corners(W - 8, H - 8, Math.min(52, W / 3), 8, GOLD)}</g></g></g></g>`
  } else {
    const bar = `x="${box.x - 6}" y="${box.y + box.h + 8}" width="${box.w + 12}" height="12"`
    body = `<g style="clip-path:inset(0 100% 0 0);animation:wipe 320ms steps(8,end) both">
      <rect ${bar} fill="${OUTL}" transform="translate(4 4)"/><rect ${bar} fill="${GOLD}" stroke="${OUTL}" stroke-width="4"/></g>`
  }
  return page(
    `<svg class="mk" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" shape-rendering="crispEdges" style="position:absolute;left:0;top:0;overflow:visible">${body}</svg>`,
    {
      transparent: true,
      w,
      h,
      css: `${markFade(ms, 200)}
@keyframes poke{0%{transform:none}100%{transform:translateX(-16px)}}
@keyframes tighten{from{transform:scale(1.5)}to{transform:none}}
@keyframes mk-blink{0%,49%{opacity:.35}50%,100%{opacity:1}}
@keyframes wipe{to{clip-path:inset(0 0 0 0)}}`
    }
  )
}

/** 封面：夜空像素星，金色大标题，产品截图装在像素边框的窗口里，底部「▶ 开始」 */
style.coverScene = ({ w, h, title, subtitle = '', kicker = '', shots, icon, who }) => {
  const portrait = h > w
  const wide = w / h > 2
  const textW = portrait ? w - 140 : Math.round(w * 0.46)
  const shotBox = portrait ? { w: w - 180, h: Math.round(h * 0.44) } : { w: Math.round(w * 0.42), h: h - 220 }
  const row = shotRow(shots, shotBox.w, shotBox.h)
  const [size, min] = portrait ? [132, 96] : wide ? [120, 72] : [144, 96]
  const text = `<div style="flex:none;width:${textW}px;display:flex;flex-direction:column;align-items:${portrait ? 'center' : 'flex-start'};gap:${wide ? 18 : 28}px;text-align:${portrait ? 'center' : 'left'}">
    <div style="display:flex;align-items:center;gap:18px">${plate(logoSvg('cvp', wide ? 56 : 72, icon), '8px')}<div style="font-size:36px;color:${LIGHT};text-shadow:${pixelShadow(OUTL, 3)}">${esc(who.name)}</div></div>
    ${kicker ? tag(kicker, CYAN, 0, 36) : ''}
    <div id="fit" data-autofit="${min},2,12" style="font-size:${size}px;line-height:1.3;color:${GOLD};text-shadow:${pixelShadow(OUTL, 5)};word-break:keep-all;overflow-wrap:anywhere">${breakable(title)}</div>
    ${subtitle && !wide ? `<div style="font-size:36px;color:${LIGHT};text-shadow:${pixelShadow(OUTL, 3)}">${breakable(subtitle)}</div>` : ''}
    ${wide ? '' : `<div style="font-size:36px;color:${CYAN}">▶ 开始</div>`}</div>`
  const shot = row.w
    ? `<div style="flex:none;background:#fff;box-shadow:${pixelBorder('#D9D4C7', OUTL, 8)};margin:16px">${row.html}</div>`
    : ''
  return stylePage(
    style,
    `${starField(w, h)}<div style="position:absolute;inset:0;display:flex;${portrait ? 'flex-direction:column;justify-content:center;gap:70px' : 'justify-content:center;gap:80px'};align-items:center;padding:${portrait ? '80px 70px' : '0 80px'};box-sizing:border-box">${text}${shot}</div>`,
    { w, h }
  )
}

/** 地址栏：直角像素框，扩展名用青色方块标签 */
style.urlPill = {
  box: `border-radius:0;background:${LIGHT};border:3px solid ${OUTL};color:${OUTL};font-size:24px`,
  chip: `background:${CYAN};padding:0 6px;font-size:24px;color:${OUTL}`
}

export default style
