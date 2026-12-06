// 视频品牌规范：读取 brand/brand.json（颜色、字体、字号、动效，与具体产品无关），提供 logo 的内联 SVG 和字体。
// 产品名、产品 logo、出品方等署名由产品适配层提供（products/<产品>/brand.json），模板与图层只引用这里的取值。
import fs from 'node:fs'
import path from 'node:path'
import { SKILL_DIR, TV_HOME } from './env.mjs'

export const BRAND = JSON.parse(fs.readFileSync(path.join(SKILL_DIR, 'brand/brand.json'), 'utf8'))

/** 品牌变体的位置：用户目录放不随 skill 分发的信息（例如内部接口人），skill 的 brand/variants/ 放公开信息 */
export const VARIANT_DIRS = [path.join(TV_HOME, 'brand'), path.join(SKILL_DIR, 'brand/variants')]
/** 变体只能覆盖署名和片尾信息；颜色、字号、动效所有视频统一，只在 brand/brand.json 里改 */
export const IDENTITY_KEYS = ['name', 'org', 'slogan', 'outro']

/** 按名字找到变体文件并解析。返回 { file, data } 或 { error } */
export function readVariant(name) {
  const found = VARIANT_DIRS.map((d) => path.join(d, `${name}.json`)).filter((f) => fs.existsSync(f))
  if (!found.length)
    return { error: `找不到品牌变体「${name}」，应放在 ${VARIANT_DIRS.join(' 或 ')} 下，文件名 ${name}.json` }
  if (found.length > 1) return { error: `品牌变体「${name}」同时存在于 ${found.join(' 和 ')}，删掉其中一个` }
  try {
    return { file: found[0], data: JSON.parse(fs.readFileSync(found[0], 'utf8')) }
  } catch (e) {
    return { error: `${found[0]} 不是合法 JSON：${e.message}` }
  }
}

/** 署名字段里的文件路径改成绝对路径，没写的字段不出现在结果里。dir 是相对路径的基准目录，或把相对路径解析成绝对路径的函数 */
function identityOf(src, dir) {
  const abs = typeof dir === 'function' ? dir : (f) => path.resolve(dir, f)
  const out = {}
  if (src.name !== undefined) out.name = src.name
  if (src.slogan !== undefined) out.slogan = src.slogan
  if (src.org) out.org = { ...src.org, ...(src.org.logo && { logo: abs(src.org.logo) }) }
  if (src.outro)
    out.outro = {
      ...src.outro,
      ...(src.outro.qrcodes && { qrcodes: src.outro.qrcodes.map((q) => ({ ...q, image: abs(q.image) })) })
    }
  return out
}

/** 产品的默认署名（适配层 identityFile 指向的 JSON）；产品没有默认署名时是空对象 */
export function productIdentity(product) {
  return product.identityFile ? JSON.parse(fs.readFileSync(product.identityFile, 'utf8')) : {}
}

/**
 * 片头片尾的署名：产品默认署名的 name、org、slogan、outro，再用变体里写出的字段覆盖。
 * org、outro 按子字段覆盖，数组整体替换。文件路径相对署名文件或变体文件所在目录。
 * 分镜已经过 validate，这里不再校验字段
 */
export function identity(variant, product) {
  const base = product.identityFile ? identityOf(productIdentity(product), path.dirname(product.identityFile)) : {}
  if (!variant) return { slogan: '', ...base, outro: base.outro ?? {} }
  const v = readVariant(variant)
  if (v.error) throw new Error(v.error)
  const over = identityOf(v.data, path.dirname(v.file))
  return {
    name: over.name ?? base.name,
    slogan: over.slogan ?? base.slogan ?? '',
    ...((base.org || over.org) && { org: { ...base.org, ...over.org } }),
    outro: { ...base.outro, ...over.outro }
  }
}

const MIME = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.svg': 'image/svg+xml' }
export const IMAGE_EXTS = Object.keys(MIME)
/** 图片文件转成 data URL：动画页面是 about:blank，不能加载 file:// */
export const imageDataUrl = (file) =>
  `data:${MIME[path.extname(file).toLowerCase()]};base64,${fs.readFileSync(file).toString('base64')}`

export const bg = () => `linear-gradient(160deg, ${BRAND.color.bgFrom} 0%, ${BRAND.color.bgTo} 100%)`

// 动画和图层页面用 setContent 写入，页面地址是 about:blank，不能加载 file:// 字体。
// 字体用这个假域名引用，由 routeFonts 从本地文件返回
const FONT_ORIGIN = 'https://tutorial-video.fonts'
const fontFiles = Object.entries(BRAND.font.files ?? {})
  .map(([weight, f]) => ({ weight, file: path.resolve(SKILL_DIR, f) }))
  .filter((f) => fs.existsSync(f.file))

/**
 * brand.json 的 font.files 声明的字体（family 为 "TV Sans"），两个平台用同一份字形。
 * 文件缺失时不声明，字体栈落到后面的系统字体。
 * extra 是风格字体（styles/*.mjs 的 fonts）：[{ family, file }]，file 是 brand/fonts/ 下的文件名
 */
export const fontFaces = (extra = []) =>
  fontFiles
    .map(
      (f) =>
        `@font-face{font-family:"TV Sans";font-weight:${f.weight};font-style:normal;src:url(${FONT_ORIGIN}/${f.weight}.woff2) format("woff2")}`
    )
    .join('') +
  extra
    .map(
      (f) =>
        `@font-face{font-family:"${f.family}";font-weight:400;font-style:normal;src:url(${FONT_ORIGIN}/s/${f.file}) format("woff2")}`
    )
    .join('')

const STYLE_FONT_DIR = path.join(SKILL_DIR, 'brand/fonts')
export async function routeFonts(page) {
  await page.route(`${FONT_ORIGIN}/**`, (route) => {
    const p = new URL(route.request().url()).pathname
    if (p.startsWith('/s/')) {
      const file = path.join(STYLE_FONT_DIR, path.basename(p))
      return fs.existsSync(file)
        ? route.fulfill({ body: fs.readFileSync(file), contentType: 'font/woff2' })
        : route.abort()
    }
    const weight = p.slice(1).replace('.woff2', '')
    const f = fontFiles.find((x) => x.weight === weight)
    return f ? route.fulfill({ body: fs.readFileSync(f.file), contentType: 'font/woff2' }) : route.abort()
  })
}

const logoCache = new Map()
/**
 * 内联产品 logo。id 加前缀：同一页面里有多个 SVG 时，defs 里重名的渐变会互相覆盖。
 * 外壳、面罩、双眼各包一层 <g>，供动画使用（SVG 元素自身的 transform 属性会被 CSS transform 覆盖）。
 * icon 来自适配层的 appearance：{ svg: logo.svg 的路径, png: icon.png 的 data URL }，两者都可缺省，SVG 优先；
 * icon 为 null 表示产品没有 logo，不画
 */
export function logoSvg(prefix, size, icon) {
  if (!icon) return ''
  if (icon.svg && !logoCache.has(icon.svg)) logoCache.set(icon.svg, fs.readFileSync(icon.svg, 'utf8'))
  const logoRaw = icon.svg ? logoCache.get(icon.svg) : null
  if (!logoRaw) return icon.png ? `<img src="${icon.png}" style="width:${size}px;height:${size}px;display:block">` : ''
  const id = (s) => `${prefix}-${s.replace(/\s+/g, '_')}`
  // Pixso 导出的全画幅 mask 与 feColorMatrix 滤镜不改变画面，去掉：带滤镜的 SVG 多页并发截图时逐帧结果不稳定
  let s = logoRaw
    .replace(/<\?xml[^>]*>/, '')
    .replace(/<filter[\s\S]*?<\/filter>/g, '')
    .replace(/<mask[\s\S]*?<\/mask>/g, '')
    .replace(/\smask="url\(#[^)]+\)"/g, '')
  s = s.replace(/id="([^"]+)"/g, (_, v) => `id="${id(v)}"`)
  s = s.replace(/url\(#([^)]+)\)/g, (_, v) => `url(#${id(v)})`)
  s = s.replace(/<svg([^>]*?)width="[^"]*" height="[^"]*"/, `<svg$1width="${size}" height="${size}"`)
  s = s.replace(/<svg /, '<svg class="logo-svg" style="display:block;overflow:visible" ')
  s = s.replace(/(<rect id="[^"]+-矩形_5"[^>]*paint_radial_1[^>]*\/>)/, '<g class="shell">$1</g>')
  s = s.replace(/(<path id="[^"]+-path"[^>]*\/>)/, '<g class="visor">$1</g>')
  s = s.replace(/(<rect id="[^"]+-矩形_841"[^>]*\/>)/, '<g class="eye eye-r">$1</g>')
  s = s.replace(/(<path id="[^"]+-合并"[^>]*\/>)/, '<g class="eye eye-l">$1</g>')
  return s
}

/**
 * 出品方（署名的 org）的横版 SVG logo，按高度缩放。file 是绝对路径，缺失时返回空串。
 * 有的 SVG 用 <style> 让文字随系统深色模式变白，片头片尾是浅色背景，去掉 <style>，文字固定为黑色
 * （svg 根元素的 fill 由文字路径继承，图形路径自带品牌蓝）。深色背景的风格传 textFill 换文字颜色
 */
export function orgLogoSvg(height, file, textFill = '#000') {
  const orgRaw = file && fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null
  if (!orgRaw) return ''
  const [, , vw, vh] = orgRaw
    .match(/viewBox="([^"]+)"/)[1]
    .split(/\s+/)
    .map(Number)
  return orgRaw
    .replace(/<\?xml[^>]*>/, '')
    .replace(/<style[\s\S]*?<\/style>/g, '')
    .replace(
      /<svg([^>]*?)width="[^"]*" height="[^"]*"/,
      `<svg$1width="${Math.round((height * vw) / vh)}" height="${height}"`
    )
    .replace(/<svg([^>]*?)fill="none"/, `<svg$1fill="${textFill}"`)
    .replace(/<svg /, '<svg style="display:block" ')
}
