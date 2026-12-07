// anime：漫画分镜风。奶油色网点纸、墨线粗框和硬投影、斜切分镜转场、集中线、「完」字印章。
// 适合节奏轻快的功能演示和社区分享。字体：站酷快乐体（brand/fonts/anime-kuaile.woff2）。
import { BRAND, logoSvg, orgLogoSvg } from '../brand.mjs'
import { ORG_CORNER, breakable, infoRow } from '../scenes.mjs'
import { DRAW_KF, anim, arrowGeom, drawOn, esc, loopPath, markFade, shotRow, stylePage } from './common.mjs'

const INK = '#1B1530'
const PAPER = '#FFF6E0'
const RED = '#FF3B5C'
const YELLOW = '#FFD60A'
const POP = 'cubic-bezier(.34,1.56,.64,1)'
const OUT = 'cubic-bezier(.2,.8,.2,1)'
const IN_OUT = 'cubic-bezier(.65,0,.35,1)'

const HALFTONE = `radial-gradient(circle, rgba(27,21,48,.12) 2px, transparent 2.5px) 0 0/16px 16px`
// 集中线：两层周期不同的锥形渐变，中间用径向遮罩留白
const SPEED = (alpha = 0.85, rgb = '27,21,48') =>
  `repeating-conic-gradient(from 3deg at 50% 50%, rgba(${rgb},${alpha}) 0deg 0.9deg, transparent 0.9deg 7deg),
   repeating-conic-gradient(from 0deg at 50% 50%, rgba(${rgb},${(alpha * 0.7).toFixed(3)}) 0deg 0.5deg, transparent 0.5deg 4.3deg)`
const SPEED_MASK = 'radial-gradient(ellipse 46% 50% at 50% 50%, transparent 55%, #000 100%)'

/** 白色描边 + 红色硬投影的标题字（text-shadow 叠出描边，第一层在最上） */
const outline = (r, color = '#fff') => {
  const out = []
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2
    out.push(`${(Math.cos(a) * r).toFixed(1)}px ${(Math.sin(a) * r).toFixed(1)}px 0 ${color}`)
  }
  return out.join(',')
}
const HERO_SHADOW = `${outline(5)},9px 9px 0 ${RED}`
const QUOTE = `background:linear-gradient(transparent 56%, ${YELLOW} 56%, ${YELLOW} 92%, transparent 92%);padding:0 2px`

/** @type {Record<string, any>} */
const style = {
  name: 'anime',
  label: '漫画分镜',
  use: '节奏轻快的功能演示、社区分享：网点纸、墨线粗框、斜切分镜转场',
  fonts: [{ family: 'TV Anime', file: 'anime-kuaile.woff2' }],
  font: `"TV Anime", ${BRAND.font.sans}`,
  bg: `${HALFTONE}, linear-gradient(160deg, #FFF8E8 0%, #FFE7BF 100%)`,
  css: `
@keyframes slam{0%{opacity:0;transform:scale(1.7) rotate(-4deg)}60%{opacity:1;transform:scale(.95) rotate(0)}100%{opacity:1;transform:none}}
@keyframes popin{0%{opacity:0;transform:scale(.5)}70%{opacity:1;transform:scale(1.1)}100%{opacity:1;transform:none}}
@keyframes flash{0%{opacity:0}20%{opacity:.85}100%{opacity:0}}
@keyframes spin{from{transform:rotate(0)}to{transform:rotate(6deg)}}
@keyframes tagin{from{opacity:0;transform:translateX(-60px) rotate(-4deg)}to{opacity:1;transform:rotate(-4deg)}}
@keyframes rise{from{opacity:0;transform:translateY(24px)}to{opacity:1;transform:none}}
@keyframes stamp{0%{opacity:0;transform:scale(2.4) rotate(-30deg)}55%{opacity:1;transform:scale(.92) rotate(-12deg)}100%{opacity:1;transform:rotate(-12deg)}}
@keyframes panel{from{opacity:0;transform:translateY(40px) rotate(-1.5deg)}to{opacity:1;transform:rotate(-1.5deg)}}
${DRAW_KF}
`,
  // 字幕字号：快乐体笔画粗，比 Noto 略大一号仍然清楚
  captionSize: (s) => s + 2,
  /** 不离开产品画面的章节过渡：斜切分镜 */
  transitionMs: 1800,
  ripple: { w: 200, h: 200, ms: 520 },
  cursorTip: [5, 4],
  lowerThird: { w: 900, h: 170 }
}

const page = (body, opt) => stylePage(style, body, opt)

/** 出品方 logo 放在白色贴条上，位于左上角 */
const orgPlate = (who, delay) => {
  const logo = orgLogoSvg(26, who.org?.logo)
  return logo
    ? `<div style="${anim('rise', 360, OUT, delay)};${ORG_CORNER}">
        <div style="background:#fff;border:3px solid ${INK};border-radius:10px;box-shadow:5px 5px 0 ${INK};padding:10px 18px">${logo}</div></div>`
    : ''
}

const speedLayer = (alpha, delay) =>
  `<div style="position:absolute;inset:-80px;background:${SPEED(alpha)};-webkit-mask-image:${SPEED_MASK};mask-image:${SPEED_MASK};
    ${anim('fadein', 260, 'linear', delay)}"></div>`

const kickerTag = (text, delay, size = 30) =>
  text
    ? `<div style="${anim('tagin', 320, OUT, delay)};display:inline-block;background:${RED};color:#fff;font-size:${size}px;padding:6px 22px;
        border:3px solid ${INK};border-radius:8px;box-shadow:4px 4px 0 ${INK};letter-spacing:2px">${esc(text)}</div>`
    : ''

const heroTitle = (title, delay, size = 92) =>
  `<div id="fit" style="${anim('slam', 360, OUT, delay)};max-width:1560px;font-size:${size}px;line-height:1.25;color:${INK};
    letter-spacing:2px;text-shadow:${HERO_SHADOW}">${breakable(title)}</div>`

/** 片头：网点纸 + 斜切黄色分镜 + 集中线，logo 弹出，标题砸入并闪白 */
function intro({ title, subtitle = '', kicker = '', icon = '', who }, { sting = false } = {}) {
  const t0 = sting ? 1000 : 560
  return page(`
<div style="position:absolute;inset:0;background:${YELLOW};clip-path:polygon(0 0,58% 0,40% 100%,0 100%);
  ${anim('cut-in', 360, OUT, 0)}"></div>
<style>@keyframes cut-in{from{clip-path:polygon(0 0,0 0,0 100%,0 100%)}to{clip-path:polygon(0 0,58% 0,40% 100%,0 100%)}}</style>
<div style="position:absolute;inset:0;background:${HALFTONE};opacity:.7;clip-path:polygon(0 0,58% 0,40% 100%,0 100%)"></div>
<div style="position:absolute;left:0;top:0;width:100%;height:100%;background:${INK};clip-path:polygon(57.6% 0,58.4% 0,40.4% 100%,39.6% 100%)"></div>
${speedLayer(0.55, 120)}
<div class="c" style="gap:0">
  <div style="${anim('popin', 460, POP, 160)}">${logoSvg('an', sting ? 150 : 120, icon)}</div>
  ${sting ? `<div style="${anim('rise', 360, OUT, 420)};margin-top:18px;font-size:44px;color:${INK};text-shadow:${outline(4)}">${esc(who.name)}</div>` : ''}
  ${sting && who.slogan ? `<div style="${anim('rise', 360, OUT, 520)};margin-top:8px;font-size:30px;color:${INK}">${esc(who.slogan)}</div>` : ''}
  <div style="margin-top:${sting ? 34 : 26}px">${kickerTag(kicker, t0 - 120)}</div>
  <div style="margin-top:22px">${heroTitle(title, t0)}</div>
  ${subtitle ? `<div style="${anim('rise', 360, OUT, t0 + 260)};margin-top:20px;font-size:36px;color:${INK};background:#fff;border:3px solid ${INK};box-shadow:4px 4px 0 ${INK};padding:2px 16px">${breakable(subtitle)}</div>` : ''}
</div>
<div style="position:absolute;inset:0;background:#fff;pointer-events:none;${anim('flash', 260, 'linear', t0 + 60)}"></div>
${orgPlate(who, t0 + 340)}`)
}

style.titleScene = (o) => intro(o)
style.stingScene = (o) => intro(o, { sting: true })

/** 片尾：倾斜的白色分镜格装结果与下一步，「完」字印章砸下，下方是产品名，左上角出品方 logo */
function outro({ title, lines = [], icon = '', who }) {
  return page(`
${speedLayer(0.35, 0)}
<div class="c">
  <div style="${anim('panel', 420, POP, 60)};position:relative;background:#fff;border:5px solid ${INK};border-radius:14px;
    box-shadow:12px 12px 0 ${RED};padding:44px 72px 40px;max-width:1440px">
    <div id="fit" style="max-width:1300px;font-size:76px;line-height:1.25;color:${INK}">${breakable(title)}</div>
    ${lines.map((l, i) => `<div style="${anim('rise', 320, OUT, 300 + i * 110)};margin-top:18px;font-size:36px;color:#3b2f55">▶ ${breakable(l, QUOTE)}</div>`).join('')}
    <div style="position:absolute;right:-46px;top:-58px;width:128px;height:128px;border-radius:50%;border:7px solid ${RED};
      color:${RED};font-size:74px;line-height:114px;text-align:center;background:rgba(255,255,255,.85);${anim('stamp', 420, OUT, 640 + lines.length * 110)}">完</div>
  </div>
  ${infoRow(who, 420 + lines.length * 110)}
  <div style="${anim('rise', 360, OUT, 520)};margin-top:56px;display:flex;justify-content:center">
  <div style="display:flex;align-items:center;gap:14px;background:#fff;border:3px solid ${INK};border-radius:12px;box-shadow:5px 5px 0 ${INK};
    padding:10px 22px;font-size:28px;color:${INK}">${logoSvg('ano', 38, icon)}<span>${esc(who.name)}${who.slogan ? ` · ${esc(who.slogan)}` : ''}</span></div></div>
</div>
${orgPlate(who, 520)}`)
}
style.endScene = outro
style.logoOutroScene = outro

/** 说明卡：白色分镜格 */
/** 说明卡：白色分镜框。files 是安装教程里解压目录应有的文件，manifest.json 画黄色记号笔底 */
style.insertScene = ({ title, lines = [], files = [] }) =>
  page(`${speedLayer(0.3, 0)}<div class="c">
  <div style="${anim('panel', 380, POP, 0)};background:#fff;border:5px solid ${INK};border-radius:14px;box-shadow:10px 10px 0 ${RED};padding:40px 64px;max-width:1500px">
    <div id="fit" style="max-width:1380px;font-size:64px;color:${INK}">${breakable(title)}</div>
    ${lines.map((l, i) => `<div style="${anim('rise', 300, OUT, 200 + i * 90)};margin-top:16px;font-size:34px;color:#3b2f55">${breakable(l, QUOTE)}</div>`).join('')}
    ${
      files.length
        ? `<div style="${anim('rise', 300, OUT, 380)};margin:28px auto 0;display:inline-block;text-align:left;border:4px solid ${INK};border-radius:10px;padding:14px 26px;font-size:28px;line-height:1.7;color:${INK}">
      <div style="font-size:24px;color:${RED}">解压目录中应能看到：</div>
      ${files.map((f) => `<div>${f === 'manifest.json' ? `<span style="${QUOTE}">${esc(f)}</span>` : esc(f)}</div>`).join('')}</div>`
        : ''
    }
  </div></div>`)

/**
 * 章节过渡：黄色网点分镜从左、墨色集中线分镜从右斜切合拢盖住上一章，中间白色分镜缝；
 * 分镜上写「第 N 话」和章节标题；合拢时换成下一章的画面，再向两侧拉开
 */
style.transitionScene = ({ from, to, titles, current, ms }) => {
  const img = 'position:absolute;inset:0;width:100%;height:100%;display:block'
  const swap = Math.round(ms * 0.45)
  const A1 = 'polygon(0 0,60% 0,46% 100%,0 100%)'
  const A0 = 'polygon(0 0,0 0,-14% 100%,0 100%)'
  const B1 = 'polygon(57% 0,100% 0,100% 100%,43% 100%)'
  const B0 = 'polygon(114% 0,100% 0,100% 100%,100% 100%)'
  const G1 = 'polygon(56.4% 0,60.6% 0,46.6% 100%,42.4% 100%)'
  const G0 = 'polygon(56.4% -10%,60.6% -10%,60.6% -10%,56.4% -10%)'
  const kf = (name, a, b) => `@keyframes ${name}{0%{clip-path:${a}}24%,70%{clip-path:${b}}94%,100%{clip-path:${a}}}`
  const dur = ms - 40
  const total = titles.length
  return page(
    `<img src="${from}" style="${img}"><img src="${to}" style="${img};${anim('fadein', 40, 'linear', swap)}">
<div style="position:absolute;inset:0;background:${HALFTONE},${YELLOW};animation:pa ${dur}ms ${IN_OUT} both"></div>
<div style="position:absolute;inset:0;background:${INK};animation:pb ${dur}ms ${IN_OUT} both">
  <div style="position:absolute;inset:-80px;background:${SPEED(0.22, '255,255,255')}"></div></div>
<div style="position:absolute;inset:0;background:#fff;animation:pg ${dur}ms ${IN_OUT} both"></div>
<div style="position:absolute;left:150px;top:0;bottom:0;width:820px;display:flex;flex-direction:column;justify-content:center;gap:26px;
  animation:txt ${dur}ms linear both">
  <div>${kickerTag(`第 ${current + 1} 话`, 0, 40).replace(/animation:[^;]+;/, '')}</div>
  <div style="font-size:84px;line-height:1.2;color:${INK};text-shadow:${outline(5)},8px 8px 0 ${RED};word-break:keep-all">${breakable(titles[current])}</div>
</div>
<div style="position:absolute;right:170px;top:0;bottom:0;display:flex;align-items:center;animation:txt ${dur}ms linear both">
  <div style="font-size:300px;line-height:1;color:${YELLOW};text-shadow:${outline(7, INK)}">${current + 1}<span style="font-size:110px;color:#fff;text-shadow:none">/${total}</span></div>
</div>`,
    {
      css: `${kf('pa', A0, A1)}${kf('pb', B0, B1)}${kf('pg', G0, G1)}
@keyframes txt{0%,20%{opacity:0;transform:translateY(30px)}32%,66%{opacity:1;transform:none}76%,100%{opacity:0;transform:translateY(-20px)}}`
    }
  )
}

/** 宣传片的章节条：倾斜的黄色标签，墨线框，从左侧滑入 */
style.lowerThirdScene = ({ index, total, title, ms }) =>
  page(
    `<div style="position:absolute;left:12px;bottom:30px;animation:lt-out 260ms ${OUT} ${ms - 260}ms both">
  <div style="${anim('tagin', 380, POP, 0)};display:flex;align-items:center;gap:18px;background:${YELLOW};border:4px solid ${INK};
    border-radius:12px;box-shadow:7px 7px 0 ${INK};padding:12px 28px">
    <div style="font-size:26px;color:#fff;background:${RED};border:3px solid ${INK};border-radius:8px;padding:2px 12px">${index + 1}/${total}</div>
    <div id="fit" style="font-size:36px;color:${INK};white-space:nowrap">${esc(title)}</div></div></div>`,
    {
      transparent: true,
      ...style.lowerThird,
      css: '@keyframes lt-out{from{opacity:1}to{opacity:0;transform:translateX(-30px)}}'
    }
  )

/** 字幕：白色对白框、墨线、红色硬投影，弹入；「」里的界面原文画黄色记号笔底 */
style.captionHtml = (text, size, { chip = '', title = '' } = {}) => {
  const box = `color:${INK};font-size:${size}px;line-height:1.4;letter-spacing:.5px;word-break:keep-all;overflow-wrap:anywhere;text-wrap:balance`
  const chipEl = chip
    ? `<div style="flex:none;transform:rotate(-5deg);background:${YELLOW};border:3px solid ${INK};border-radius:8px;padding:2px 12px;
        font-size:${size - 4}px;line-height:1.3;color:${INK}">${esc(chip)}</div>`
    : ''
  return `<div id="c" style="padding:14px 22px 22px 14px">
  <div class="cap" style="display:flex;align-items:center;gap:16px;background:#fff;border:4px solid ${INK};border-radius:18px;
    box-shadow:7px 7px 0 ${RED};padding:10px 28px 10px ${chip ? 16 : 28}px">${chipEl}
    <div style="max-width:${16 * size}px">
      ${title ? `<div style="font-size:${Math.round(size * 0.72)}px;line-height:1.3;color:${RED};white-space:nowrap">${esc(title)}</div>` : ''}
      <div data-fit style="${box};text-align:${chip ? 'left' : 'center'}">${breakable(text, QUOTE)}</div></div></div></div>
<style>@keyframes cap-in{from{opacity:0;transform:translateY(20px) scale(.86) rotate(-3deg)}to{opacity:1;transform:none}}
.cap{animation:cap-in 280ms ${POP} both;transform-origin:50% 100%}</style>`
}
style.captionEnterMs = 300

style.chipHtml = (chip, title, size) =>
  style.captionHtml(title, size, { chip }).replace(/<div data-fit/, '<div data-fit data-chip')

style.cursorHtml = () =>
  `<div id="c" style="width:46px;height:46px"><svg width="46" height="46" viewBox="0 0 46 46">
  <path d="M8 6 L8 36 L15.5 29 L21 41 L26.5 38.5 L21 27 L31 26.5 Z" fill="${RED}" transform="translate(3 3)"/>
  <path d="M8 6 L8 36 L15.5 29 L21 41 L26.5 38.5 L21 27 L31 26.5 Z" fill="#fff" stroke="${INK}" stroke-width="3.2" stroke-linejoin="round"/></svg></div>`

/** 点击：红色圆环扩散，八道墨线放射 */
style.rippleScene = () => {
  const rays = Array.from({ length: 8 }, (_, i) => {
    const a = (i * 45 + 22.5) * (Math.PI / 180)
    const p = (r) => `${(100 + Math.cos(a) * r).toFixed(1)} ${(100 + Math.sin(a) * r).toFixed(1)}`
    return `<path d="M${p(38)} L${p(84)}" stroke="${INK}" stroke-width="7" stroke-linecap="round" pathLength="1" style="${drawOn(180, 40, 'ease-out')}"/>`
  }).join('')
  return page(
    `<svg width="200" height="200" viewBox="0 0 200 200" style="position:absolute;left:0;top:0">
  <g style="animation:rp-out 200ms linear 320ms both">${rays}
  <circle cx="100" cy="100" r="30" fill="none" stroke="${RED}" stroke-width="8" style="transform-origin:100px 100px;animation:rp-ring 300ms ${OUT} both"/></g></svg>`,
    {
      transparent: true,
      w: 200,
      h: 200,
      css: `@keyframes rp-ring{from{transform:scale(.3);opacity:1}to{transform:scale(1.25);opacity:.9}}@keyframes rp-out{from{opacity:1}to{opacity:0}}`
    }
  )
}

style.badgeHtml = (factor) =>
  `<div id="c" style="padding:4px 8px 8px 4px"><div style="transform:rotate(-3deg);background:${YELLOW};border:3px solid ${INK};border-radius:8px;
  box-shadow:4px 4px 0 ${INK};padding:2px 14px;font-size:20px;color:${INK};white-space:nowrap">▶▶ ${factor}× 加速</div></div>`

style.highlightHtml = (w, h) =>
  `<div id="c" style="width:${Math.max(8, Math.round(w))}px;height:${Math.max(8, Math.round(h))}px;box-sizing:border-box;border-radius:12px;
  border:4px solid ${RED};box-shadow:0 0 0 3px ${INK}, 6px 6px 0 3px rgba(27,21,48,.35)"></div>`

/** 窗口外框：墨线粗框和硬投影，顶栏下沿一道墨线 */
style.frameHtml = (g) =>
  `<div id="c" style="width:1920px;height:1080px;background:${style.bg};position:relative">
  <div style="position:absolute;left:${g.x0 + 14}px;top:${g.y0 + 14}px;width:${g.ww}px;height:${g.wh}px;border-radius:10px;background:${INK}"></div>
  <div style="position:absolute;left:${g.x0 - 4}px;top:${g.y0 - 4}px;width:${g.ww + 8}px;height:${g.wh + 8}px;border-radius:12px;background:${INK}"></div>
  <div style="position:absolute;left:${g.x0}px;top:${g.y0}px;width:${g.ww}px;height:${g.wh}px;border-radius:9px;background:#fff;overflow:hidden">
    ${g.bar ? `<div style="height:${g.bar - 3}px;background:${PAPER};border-bottom:3px solid ${INK}"></div>` : ''}</div></div>`

/**
 * 标注。kind：arrow（arrow 为局部坐标的起点和终点）、circle（box 为目标框）、underline（box）。
 * 墨色粗线打底、红色细线在上，描线后箭头尖弹出
 */
style.markScene = ({ kind, w, h, box, arrow, ms }) => {
  let body = ''
  const dual = (d, wInk, wRed, t, delay) =>
    `<path d="${d}" fill="none" stroke="${INK}" stroke-width="${wInk}" stroke-linecap="round" stroke-linejoin="round" pathLength="1" style="${drawOn(t, delay)}"/>
     <path d="${d}" fill="none" stroke="${RED}" stroke-width="${wRed}" stroke-linecap="round" stroke-linejoin="round" pathLength="1" style="${drawOn(t, delay)}"/>`
  if (kind === 'arrow') {
    const g = arrowGeom(arrow, { head: 40, bend: 0.14 })
    const head = `M${g.left.x.toFixed(1)} ${g.left.y.toFixed(1)} L${g.tip.x} ${g.tip.y} L${g.right.x.toFixed(1)} ${g.right.y.toFixed(1)}`
    body = `${dual(g.d, 17, 8, 360, 0)}
      <g style="transform-origin:${g.tip.x}px ${g.tip.y}px;${anim('popin', 220, POP, 330)}">${dual(head, 17, 8, 1, 330)}</g>`
  } else if (kind === 'circle') {
    body = dual(loopPath(box, { pad: 18, overshoot: 0.1, wobble: 0.03 }), 15, 7, 420, 0)
    // 右上角三道强调短线
    const x = box.x + box.w + 18
    const y = box.y - 14
    body += [
      [0, -34],
      [24, -24],
      [34, 0]
    ]
      .map(([dx, dy], i) => {
        const len = Math.hypot(dx, dy)
        const ux = dx / len
        const uy = dy / len
        return `<path d="M${(x + ux * 8).toFixed(1)} ${(y + uy * 8).toFixed(1)} L${(x + ux * 30).toFixed(1)} ${(y + uy * 30).toFixed(1)}" stroke="${INK}" stroke-width="7" stroke-linecap="round" pathLength="1" style="${drawOn(140, 400 + i * 50, 'ease-out')}"/>`
      })
      .join('')
  } else {
    const y = box.y + box.h + 10
    const n = Math.max(4, Math.round(box.w / 36))
    const pts = Array.from(
      { length: n + 1 },
      (_, i) => `${(box.x + (box.w * i) / n).toFixed(1)} ${(y + (i % 2 ? 9 : 0)).toFixed(1)}`
    )
    body = dual(`M${pts.join(' L')}`, 13, 6, 360, 0)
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

/**
 * 封面：网点纸背景，倾斜的产品截图分镜（墨线框、红色硬投影），大标题白边红影，集中线衬在标题后。
 * 横版左字右图，竖版上字下图
 */
style.coverScene = ({ w, h, title, subtitle = '', kicker = '', shots, icon, who }) => {
  const portrait = h > w
  const wide = w / h > 2
  const textW = portrait ? w - 140 : Math.round(w * 0.46)
  const shotBox = portrait ? { w: w - 160, h: Math.round(h * 0.46) } : { w: Math.round(w * 0.42), h: h - 200 }
  const row = shotRow(shots, shotBox.w, shotBox.h)
  const [titleSize, min] = portrait ? [136, 104] : wide ? [120, 76] : [148, 96]
  const text = `<div style="flex:none;width:${textW}px;display:flex;flex-direction:column;align-items:${portrait ? 'center' : 'flex-start'};gap:${wide ? 16 : 24}px;text-align:${portrait ? 'center' : 'left'}">
    <div style="display:flex;align-items:center;gap:16px">${logoSvg('cv', wide ? 64 : 84, icon)}
      <div style="font-size:${wide ? 28 : 34}px;color:${INK};background:#fff;border:3px solid ${INK};box-shadow:4px 4px 0 ${INK};padding:2px 16px">${esc(who.name)}</div></div>
    ${kicker ? `<div style="display:inline-block;transform:rotate(-3deg);background:${RED};color:#fff;font-size:${wide ? 28 : 36}px;padding:6px 22px;border:4px solid ${INK};border-radius:10px;box-shadow:5px 5px 0 ${INK}">${esc(kicker)}</div>` : ''}
    <div id="fit" data-autofit="${min},2,4" style="font-size:${titleSize}px;line-height:1.2;color:${INK};text-shadow:${outline(6)},10px 10px 0 ${RED};word-break:keep-all;overflow-wrap:anywhere">${breakable(title)}</div>
    ${subtitle && !wide ? `<div style="font-size:38px;color:${INK};background:#fff;border:3px solid ${INK};box-shadow:4px 4px 0 ${INK};padding:2px 16px">${breakable(subtitle)}</div>` : ''}</div>`
  const shot = row.w
    ? `<div style="flex:none;transform:rotate(${portrait ? -2 : 2.5}deg);border:7px solid ${INK};border-radius:14px;box-shadow:16px 16px 0 ${RED};overflow:hidden;background:#fff">${row.html}</div>`
    : ''
  return stylePage(
    style,
    `<div style="position:absolute;inset:0;background:${YELLOW};clip-path:${portrait ? 'polygon(0 0,100% 0,100% 38%,0 50%)' : 'polygon(0 0,52% 0,40% 100%,0 100%)'}"></div>
<div style="position:absolute;inset:0;background:${HALFTONE};opacity:.6"></div>
<div style="position:absolute;inset:-120px;background:${SPEED(0.3)};-webkit-mask-image:${SPEED_MASK};mask-image:${SPEED_MASK}"></div>
<div style="position:absolute;inset:0;display:flex;${portrait ? 'flex-direction:column;justify-content:center;gap:70px' : 'justify-content:center;gap:70px'};align-items:center;padding:${portrait ? '80px 70px' : '0 70px'};box-sizing:border-box">
${text}${shot}</div>`,
    { w, h }
  )
}

/** 地址栏：白底粗墨框，扩展名用黄色贴纸 */
style.urlPill = {
  box: `border-radius:0;background:#fff;border:3px solid ${INK};color:${INK};font-size:16px`,
  chip: `background:${YELLOW};border:2px solid ${INK};padding:0 8px;font-size:14px;color:${INK}`
}

export default style
