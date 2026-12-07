// 合成用的图层。静态图层（窗口外框、地址栏、字幕和章节编号、步骤条、光标、倍速角标、高亮框、聚光灯遮罩）截图成 PNG；
// 动画图层（片头、各种卡片、品牌条、点击波纹、关键词）按 scenes.mjs 的 HTML 逐帧渲染成视频片段。
// HTML 按 1920×1080 的版式坐标排版，在无头 Chromium 里按成片倍数（deviceScaleFactor）截图，透明背景的图层用 omitBackground。
// 视觉风格（styles/）提供了对应 HTML 的图层用风格的写法，没有提供的（studio 全部）用这里的默认写法。
import fs from 'node:fs'
import path from 'node:path'
import { loadPlaywright } from './env.mjs'
import { BRAND, bg, fontFaces, routeFonts } from './brand.mjs'
import { styleOf } from './styles/index.mjs'
import { WRAP_CSS, breakable, esc, stepBandHtml } from './scenes.mjs'
import { renderClip } from './motion.mjs'

const FONT = BRAND.font.sans
const BG = bg()
// 图标用内联 SVG：emoji 在各平台外观不同，颜色也改不了
const LOCK = `<svg width="12" height="14" viewBox="0 0 12 14" style="flex:none"><rect x="1" y="6" width="10" height="7.5" rx="1.8" fill="#9ca3af"/><path d="M3.5 6V4.2a2.5 2.5 0 0 1 5 0V6" stroke="#9ca3af" stroke-width="1.6" fill="none"/></svg>`
const INFO = `<svg width="14" height="14" viewBox="0 0 14 14" style="flex:none"><circle cx="7" cy="7" r="6" stroke="#9ca3af" stroke-width="1.4" fill="none"/><rect x="6.3" y="6" width="1.4" height="4.2" rx=".7" fill="#9ca3af"/><circle cx="7" cy="4.1" r=".9" fill="#9ca3af"/></svg>`
/** 章节名一行的高度：每章第一条字幕在文字上方多出这一行，计入字幕图层的高度 */
export const CHAPTER_TITLE_H = 32
/** 章节编号块：字幕盒内左侧的小色块，四周留出字幕盒的内边距 */
const chipHtml = (chip, size) =>
  `<div style="flex:none;padding:3px 12px;border-radius:8px;background:${BRAND.color.brand};color:#fff;
    font-size:${size - 6}px;line-height:1.35;font-weight:700;font-variant-numeric:tabular-nums;letter-spacing:.5px">${esc(chip)}</div>`
/** 带编号的字幕盒：外形与普通字幕相同（圆角、底色、阴影都在最外层 #c 上） */
const chipBox = (size, inner) =>
  `<div id="c" style="display:inline-flex;align-items:center;gap:16px;padding:12px 28px 12px 16px;border-radius:${BRAND.radius.caption}px;
    background:${BRAND.color.captionBg};box-shadow:0 6px 24px rgba(0,0,0,.18)">${inner}</div>`
const FAST = `<svg width="15" height="11" viewBox="0 0 15 11" style="flex:none"><path d="M0 0.5l7 5-7 5zM7.5 0.5l7 5-7 5z" fill="#fff"/></svg>`

export class Painter {
  /**
   * clipOpt：动画片段共用的 { ffmpeg, cwd }，风格字幕的进场片段和标注由 Painter 内部渲染时使用。
   * scale：输出像素与 CSS 像素的倍数（render 的 --resolution）。HTML 按 1920×1080 的版式坐标排版，
   * 截图和动画片段的像素是 CSS 尺寸乘 scale；返回的 w、h 仍是 CSS 尺寸
   */
  constructor(dir, style = styleOf('studio'), clipOpt = {}, scale = 1) {
    this.dir = dir
    this.style = style
    this.clipOpt = clipOpt
    this.scale = scale
    fs.mkdirSync(dir, { recursive: true })
    this.n = 0
  }

  async open() {
    const { chromium } = loadPlaywright()
    // 与 runner 用同一个 Chromium（channel: 'chromium'），离线环境只需准备一份浏览器
    // opacity、transform 动画默认在合成器线程执行：暂停并设置 currentTime 后，截图偶尔取到合成器上仍在播放的画面。
    // --disable-threaded-animation 让动画只在主线程计算，逐帧渲染才可重复
    this.browser = await chromium.launch({
      channel: 'chromium',
      headless: true,
      args: ['--disable-threaded-animation']
    })
    this.page = await this.browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: this.scale })
    await routeFonts(this.page)
  }

  async close() {
    await this.browser?.close()
  }

  /**
   * 动画片段。HTML 里 id="fit" 的元素放不下文字时报错：宣传片和卡片的标题由执行模型填写，溢出会被裁掉。
   * alpha 为真时输出带透明通道的 .mov，否则输出 mp4。
   */
  async clip(name, html, ms, { alpha = false, w = 1920, h = 1080, ffmpeg, cwd, fitLines = 2 } = {}) {
    const file = path.join(this.dir, `${String(++this.n).padStart(3, '0')}-${name}.${alpha ? 'mov' : 'mp4'}`)
    await this.page.setViewportSize({ width: w, height: h })
    try {
      await this.page.setContent(html)
      await this.page.evaluate(() => document.fonts.ready)
      const fit = await this.page.evaluate(() => {
        const el = document.getElementById('fit')
        if (!el) return null
        const lh = parseFloat(getComputedStyle(el).lineHeight) || parseFloat(getComputedStyle(el).fontSize) * 1.2
        return {
          over: el.scrollWidth > el.clientWidth + 1,
          lines: Math.round(el.scrollHeight / lh),
          text: el.textContent
        }
      })
      if (fit && (fit.over || fit.lines > fitLines))
        throw new Error(
          `「${fit.text}」在${name}上放不下（${fit.over ? '超出宽度' : `占 ${fit.lines} 行，最多 ${fitLines} 行`}），缩短这段文字`
        )
      const rel = path.relative(cwd, file).split(path.sep).join('/')
      const r = await renderClip(this.page, { html, ms, out: rel, ffmpeg, cwd, alpha })
      return { file, w, h, ms: r.ms }
    } finally {
      await this.page.setViewportSize({ width: 1920, height: 1080 })
    }
  }

  /** 高亮框：圆角描边，外扩 4 px */
  highlightBox(w, h) {
    if (this.style.highlightHtml) return this.shoot('box', this.style.highlightHtml(w, h))
    return this.shoot(
      'box',
      `<div id="c" style="width:${Math.max(8, Math.round(w))}px;height:${Math.max(8, Math.round(h))}px;box-sizing:border-box;border-radius:10px;
        border:3px solid ${BRAND.color.brand};box-shadow:0 0 0 4px rgba(20,118,255,.18)"></div>`
    )
  }

  /** 聚光灯遮罩：整幅画面压暗，目标框（成片坐标）处留出圆角洞 */
  spotlight(box) {
    const pad = 10
    return this.shoot(
      'spotlight',
      `<div id="c" style="width:1920px;height:1080px;position:relative;overflow:hidden">
        <div style="position:absolute;left:${Math.round(box.x - pad)}px;top:${Math.round(box.y - pad)}px;width:${Math.round(box.w + 2 * pad)}px;
          height:${Math.round(box.h + 2 * pad)}px;border-radius:14px;box-shadow:0 0 0 3000px ${BRAND.color.dim}"></div></div>`
    )
  }

  /** 截取 #c 元素；transparent 时背景透明 */
  async shoot(name, html, { transparent = true } = {}) {
    const file = path.join(this.dir, `${String(++this.n).padStart(3, '0')}-${name}.png`)
    await this.page.setContent(
      `<html><head><style>${fontFaces(this.style.fonts)}html,body{margin:0;background:${transparent ? 'transparent' : '#fff'};font-family:${this.style.font ?? FONT};-webkit-font-smoothing:antialiased}
      #c{display:inline-block}${this.style.css ?? ''}</style></head><body>${html}</body></html>`
    )
    await this.page.evaluate(() => document.fonts.ready)
    // 风格图层可能带进场动画：静态图层取动画结束时的样子（无限循环的动画停在开头）。
    // 先于 data-fit 的测量执行：getClientRects 取的是变换后的矩形，停在进场缩放中的文字会量窄
    const end = await this.page.evaluate(() => {
      let end = 0
      for (const a of document.getAnimations()) {
        const t = a.effect?.getComputedTiming().endTime
        if (Number.isFinite(t)) {
          end = Math.max(end, t)
          a.finish()
        } else {
          a.pause()
          a.currentTime = 0
        }
      }
      return end
    })
    // data-fit 的元素收窄到最长一行的宽度：文字换行后，元素仍按 max-width 排版，右侧留出空白
    await this.page.evaluate(() => {
      for (const el of document.querySelectorAll('[data-fit]')) {
        const range = document.createRange()
        range.selectNodeContents(el)
        const right = Math.max(...[...range.getClientRects()].map((x) => x.right))
        el.style.width = `${Math.ceil(right - el.getBoundingClientRect().left) + 1}px`
      }
    })
    // 排版后的页面（含 data-fit 收窄的宽度）：带进场动画的图层用它渲染动画片段，与静态图层的位置和大小相同
    const laid = await this.page.evaluate(() => document.documentElement.outerHTML)
    const el = this.page.locator('#c')
    await el.screenshot({ path: file, omitBackground: transparent })
    const box = await el.boundingBox()
    return { file, w: Math.round(box.width), h: Math.round(box.height), html: laid, end }
  }

  /**
   * 带进场动画的静态图层：先截静态 PNG，再用同一份排版后的页面渲染 ms 毫秒的透明动画片段（最后一帧与 PNG 相同）。
   * 返回 PNG 的 { file, w, h }，另带 enter: { file, ms }
   */
  async animated(name, html, ms) {
    const still = await this.shoot(name, html)
    // 片段的视口取 PNG 的实际像素换算成 CSS 尺寸（boundingBox 四舍五入后可能差 1 px）；
    // 时长至少覆盖到全部有限动画结束后的一帧：逐帧渲染只截到 (总帧数 - 1) / 30 秒，最后一帧要与 PNG 相同
    const buf = fs.readFileSync(still.file)
    const w = Math.round(buf.readUInt32BE(16) / this.scale)
    const h = Math.round(buf.readUInt32BE(20) / this.scale)
    const frame = 1000 / 30
    const need = (Math.ceil(still.end / frame) + 1) * frame
    const enter = await this.clip(`${name}-in`, still.html, Math.max(ms, need), {
      ...this.clipOpt,
      alpha: true,
      w,
      h,
      fitLines: 99
    })
    return { file: still.file, w, h, enter }
  }

  /**
   * 整页静态画面（封面）：动画全部跳到结束状态后截图，输出 JPEG。
   * #fit 带 data-autofit="最小字号,最多行数,步长" 时，从样式里的字号开始按步长缩小，直到不超宽且不超过行数，或到最小字号
   */
  async still(file, html, w, h) {
    await this.page.setViewportSize({ width: w, height: h })
    try {
      await this.page.setContent(html)
      await this.page.evaluate(() => document.fonts.ready)
      await this.page.evaluate(() => {
        const el = document.getElementById('fit')
        const [min, lines, step] = (el?.dataset.autofit ?? '').split(',').map(Number)
        if (!min) return
        const over = () =>
          el.scrollWidth > el.clientWidth + 1 ||
          el.scrollHeight / parseFloat(getComputedStyle(el).lineHeight) > lines + 0.5
        // 测量时不允许词中断行（overflow-wrap:anywhere 会把放不下的词拆开，量不出溢出）。
        // 宽度一直限制在父元素内：否则元素按最长的词撑宽，溢出不体现在 scrollWidth 上，还会越出画面
        const { overflowWrap } = el.style
        Object.assign(el.style, { overflowWrap: 'normal', maxWidth: '100%' })
        let size = parseFloat(getComputedStyle(el).fontSize)
        while (size - step >= min && over()) el.style.fontSize = `${(size -= step)}px`
        el.style.overflowWrap = overflowWrap
      })
      const fit = await this.page.evaluate(() => {
        const el = document.getElementById('fit')
        if (!el) return null
        const lh = parseFloat(getComputedStyle(el).lineHeight) || parseFloat(getComputedStyle(el).fontSize) * 1.2
        const r = el.getBoundingClientRect()
        return {
          over: el.scrollWidth > el.clientWidth + 1 || r.left < 0 || r.right > innerWidth,
          lines: Math.round(el.scrollHeight / lh),
          maxLines: Number(el.dataset.autofit?.split(',')[1]) || 3,
          text: el.textContent
        }
      })
      await this.page.evaluate(() => {
        for (const a of document.getAnimations()) {
          if (Number.isFinite(a.effect?.getComputedTiming().endTime)) a.finish()
          else {
            a.pause()
            a.currentTime = 0
          }
        }
      })
      await this.page.screenshot({ path: file, type: 'jpeg', quality: 90 })
      return fit
    } finally {
      await this.page.setViewportSize({ width: 1920, height: 1080 })
    }
  }

  /** 标注（箭头、强调圈、下划线）：透明动画片段，尺寸为标注的画布 */
  mark(html, w, h, ms) {
    return this.clip('mark', html, ms, { ...this.clipOpt, alpha: true, w, h, fitLines: 99 })
  }

  /** 背景 + 窗口外框（顶栏空白，地址文字另作图层）。plain 时不画外框，只有背景和网页区域的白底 */
  frame(g) {
    if (this.style.frameHtml && !g.plain) return this.shoot('frame', this.style.frameHtml(g), { transparent: false })
    if (this.style.frameHtml)
      return this.shoot(
        'frame',
        `<div id="c" style="width:1920px;height:1080px;background:${this.style.bg};position:relative">
          <div style="position:absolute;left:${g.x0}px;top:${g.y0}px;width:${g.ww}px;height:${g.wh}px;background:#fff"></div></div>`,
        { transparent: false }
      )
    const win = g.plain
      ? 'background:#fff'
      : 'border-radius:14px;background:#fff;box-shadow:0 24px 70px rgba(15,23,42,.18),0 2px 8px rgba(15,23,42,.08);overflow:hidden'
    return this.shoot(
      'frame',
      `<div id="c" style="width:1920px;height:1080px;background:${BG};position:relative">
        <div style="position:absolute;left:${g.x0}px;top:${g.y0}px;width:${g.ww}px;height:${g.wh}px;${win}">
          ${g.bar ? `<div style="height:${g.bar}px;background:#f3f4f6;border-bottom:1px solid #e5e7eb"></div>` : ''}
        </div>
      </div>`,
      { transparent: false }
    )
  }

  /** 地址栏。扩展页面像 Chrome 一样显示扩展名和页面路径，不显示扩展 ID */
  urlPill(url, width, extName) {
    const ext = /^chrome-extension:\/\/[^/]+\/(.*)$/.exec(url)
    const icon = url.startsWith('https:') ? LOCK : INFO
    const shown = ext ? ext[1] : url.replace(/^https?:\/\//, '').replace(/\/$/, '')
    // 风格可以换掉地址栏和扩展名标签的外观（style.urlPill.box / .chip），尺寸不变
    const look = this.style.urlPill ?? {}
    const chip = ext
      ? `<span style="flex:none;${look.chip ?? 'background:#eef0f3;border-radius:10px;padding:2px 9px;font-size:13px;color:#374151'}">${esc(extName)}</span>`
      : ''
    return this.shoot(
      'url',
      `<div id="c" style="width:${width}px;height:30px;display:inline-flex;align-items:center;gap:8px;padding:0 14px;box-sizing:border-box;
        ${look.box ?? 'border-radius:15px;background:#fff;border:1px solid #e5e7eb;color:#374151;font-size:15px'}">
        ${ext ? '' : icon}${chip}
        <span style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(shown)}</span></div>`
    )
  }

  /**
   * 字幕：每行最多 16 字，自动断行，最多 2 行。
   * chip 是字幕盒左侧的章节编号（「2/3」），title 是章节名（每章第一条字幕带），显示在文字上方
   */
  caption(text, size = 30, { chip = '', title = '' } = {}) {
    if (this.style.captionHtml) {
      const html = this.style.captionHtml(text, size, { chip, title })
      const ms =
        typeof this.style.captionEnterMs === 'function' ? this.style.captionEnterMs(text) : this.style.captionEnterMs
      return ms ? this.animated('caption', html, ms) : this.shoot('caption', html)
    }
    const box = `color:#fff;font-size:${size}px;line-height:1.45;font-weight:500;letter-spacing:.5px;${WRAP_CSS}`
    if (!chip)
      return this.shoot(
        'caption',
        `<div id="c" style="max-width:${16 * size + 56}px;padding:12px 28px;${box};text-align:center;border-radius:${BRAND.radius.caption}px;background:${BRAND.color.captionBg};
        box-shadow:0 6px 24px rgba(0,0,0,.18)">${breakable(text)}</div>`
      )
    return this.shoot(
      'caption',
      chipBox(
        size,
        `${chipHtml(chip, size)}
        <div style="max-width:${16 * size}px">
          ${title ? `<div style="height:${CHAPTER_TITLE_H}px;font-size:22px;line-height:${CHAPTER_TITLE_H - 2}px;font-weight:700;letter-spacing:.5px;color:rgba(255,255,255,.7);white-space:nowrap">${esc(title)}</div>` : ''}
          <div data-fit style="${box}">${breakable(text)}</div>
        </div>`
      )
    )
  }

  /** 字幕之间没有字幕的时段，在字幕的位置显示章节编号和章节名，高度与一行字幕相同 */
  chapterChip(chip, title, size = 30) {
    if (this.style.chipHtml) return this.shoot('chapter-chip', this.style.chipHtml(chip, title, size))
    return this.shoot(
      'chapter-chip',
      chipBox(
        size,
        `${chipHtml(chip, size)}<div style="font-size:${size - 4}px;line-height:${size * 1.45}px;font-weight:500;color:rgba(255,255,255,.86);white-space:nowrap">${esc(title)}</div>`
      )
    )
  }

  /** 步骤条（--indicator band）：当前章节的 PNG。一行放不下 maxW 时，只有当前章显示标题 */
  async stepBand(titles, current, maxW) {
    const full = await this.shoot('step-band', `<div id="c">${stepBandHtml(titles, current)}</div>`)
    if (full.w <= maxW) return { ...full, compact: false }
    return {
      ...(await this.shoot('step-band', `<div id="c">${stepBandHtml(titles, current, { compact: true })}</div>`)),
      compact: true
    }
  }

  cursor() {
    if (this.style.cursorHtml) return this.shoot('cursor', this.style.cursorHtml())
    return this.shoot(
      'cursor',
      `<div id="c" style="width:40px;height:40px"><svg width="40" height="40" viewBox="0 0 40 40" style="filter:drop-shadow(0 2px 3px rgba(0,0,0,.35))">
        <path d="M6 3 L6 31 L13 24.5 L18 35.5 L22.5 33.5 L17.6 22.8 L27 22.6 Z" fill="#111" stroke="#fff" stroke-width="2.2" stroke-linejoin="round"/></svg></div>`
    )
  }

  /** 倍速角标：放在地址栏那一行 */
  badge(factor) {
    if (this.style.badgeHtml) return this.shoot('badge', this.style.badgeHtml(factor))
    return this.shoot(
      'badge',
      `<div id="c" style="height:30px;padding:0 12px;box-sizing:border-box;border-radius:15px;background:rgba(17,24,39,.85);color:#fff;font-size:15px;font-weight:600;
        display:inline-flex;align-items:center;gap:6px;white-space:nowrap">${FAST}${factor}× 加速</div>`
    )
  }

  sidePanelHeader(width, height, iconDataUrl, name) {
    return this.shoot(
      'sp-header',
      `<div id="c" style="width:${width}px;height:${height}px;background:#fff;border-bottom:1px solid #eef0f3;display:inline-flex;align-items:center;
        gap:10px;padding:0 14px;box-sizing:border-box;font-size:${Math.round(height * 0.32)}px;color:#1f2937;font-weight:500">
        ${iconDataUrl ? `<img src="${iconDataUrl}" style="width:${Math.round(height * 0.42)}px;height:${Math.round(height * 0.42)}px">` : ''}
        <span>${esc(name)}</span></div>`,
      { transparent: false }
    )
  }
}
