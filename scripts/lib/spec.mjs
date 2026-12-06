// 分镜文件（tutorial.json）的读取、校验与规范化。
// 校验错误一次性全部列出，每条带 JSON 路径，便于执行模型一次改完。
import fs from 'node:fs'
import path from 'node:path'
import { IDENTITY_KEYS, IMAGE_EXTS, productIdentity, readVariant } from './brand.mjs'
import { SKILL_DIR } from './env.mjs'
import { SECRET_REF } from './secrets.mjs'
import { MARK_KINDS } from './marks.mjs'
import { STYLES, STYLE_NAMES } from './styles/index.mjs'
import { TEMPLATES, TEMPLATE_NAMES, templateOf } from './templates.mjs'
import { PRODUCT_NAMES, productOf } from './product.mjs'

const TARGET_KEYS = ['text', 'role', 'css', 'placeholder', 'label', 'testId']
/** 通用动作；产品动作由产品适配层的 actions 补充（actionsOf） */
const CORE_ACTIONS = {
  open: { required: ['url'], optional: ['page'] },
  click: { required: ['target'], optional: [] },
  hover: { required: ['target'], optional: [] },
  type: { required: ['target'], optional: ['text', 'secret', 'enter', 'clear'] },
  press: { required: ['key'], optional: ['page'] },
  wait: { required: [], optional: ['target', 'text', 'gone', 'ms', 'timeout', 'page', 'speed'] },
  scroll: { required: [], optional: ['target', 'page', 'by'] },
  pause: { required: ['ms'], optional: [] },
  card: { required: ['title'], optional: ['lines', 'ms'] }
}
const actionsOf = (product) => ({
  ...CORE_ACTIONS,
  ...Object.fromEntries(
    Object.entries(product.actions).map(([k, a]) => [k, { required: a.required, optional: a.optional }])
  )
})
const pagesOf = (product) => ['host', ...product.pages]
const COMMON = ['do', 'say', 'id', 'note', 'focus', 'mark']
export const FOCUS = ['auto', 'zoom', 'spotlight', 'off']
const MAX_SPOTLIGHTS = 3
/** 标注（mark）全片上限：每处都标，观众就分不出哪里重要 */
const MAX_MARKS = 4
const COVER_KEYS = ['title', 'step']
/** 文字里出现的凭证引用名（例如字幕写了 public.password） */
const REF_IN_TEXT = /\b[a-z][a-z0-9-]*\.(account|email|password)\b/
/** 字幕：每行最多 16 字，最多 2 行 */
export const CAPTION_MAX = 32

export function loadSpec(file) {
  let raw
  try {
    raw = fs.readFileSync(file, 'utf8')
  } catch (e) {
    return { errors: [`读取失败：${file}（${e.message}）`] }
  }
  let spec
  try {
    spec = JSON.parse(raw)
  } catch (e) {
    return { errors: [`不是合法 JSON：${e.message}。常见原因：多余的逗号、注释、中文引号。`] }
  }
  const errors = validate(spec)
  if (errors.length) return { errors }
  return { spec: normalize(spec), errors: [] }
}

function isObj(v) {
  return v !== null && typeof v === 'object' && !Array.isArray(v)
}

export function captionLength(text) {
  // 标点也占一格；英文字母按半格计
  let n = 0
  for (const ch of text) n += /[\u0000-ÿ]/.test(ch) ? 0.5 : 1
  return Math.ceil(n)
}

const OUTRO_KEYS = ['qrcodes', 'contacts', 'ms']
/**
 * 署名字段（brand.json 或品牌变体里的 name、org、slogan、outro）。label 是报错里的文件名，dir 是相对路径的基准目录，或把相对路径解析成绝对路径的函数
 */
function validateIdentity(d, label, dir, errors) {
  const abs = typeof dir === 'function' ? dir : (f) => path.resolve(dir, f)
  const err = (k, m) => errors.push(`${label} 的 ${k}: ${m}`)
  const file = (k, f, exts) => {
    if (typeof f !== 'string' || !f) return err(k, '必填，图片文件路径')
    if (!exts.includes(path.extname(f).toLowerCase())) return err(k, `只支持 ${exts.join(' / ')}，当前是 ${f}`)
    if (!fs.existsSync(abs(f))) err(k, `找不到文件 ${abs(f)}`)
  }
  const text = (k, v, max) => {
    if (typeof v !== 'string' || !v.trim()) return err(k, '非空字符串')
    if (captionLength(v) > max) err(k, `不超过 ${max} 字，当前 ${captionLength(v)} 字`)
  }
  if (d.name !== undefined) text('name', d.name, 20)
  if (d.slogan !== undefined) text('slogan', d.slogan, 20)
  if (d.org !== undefined) {
    if (!isObj(d.org)) err('org', '对象，{"name": "出品方名称", "logo": "横版 logo 的 SVG 文件"}')
    else if (d.org.logo !== undefined) file('org.logo', d.org.logo, ['.svg'])
  }
  if (d.outro === undefined) return
  if (!isObj(d.outro)) return err('outro', `对象，可写 ${OUTRO_KEYS.join(' / ')}`)
  for (const k of Object.keys(d.outro))
    if (!OUTRO_KEYS.includes(k)) err(`outro.${k}`, `不支持，可用：${OUTRO_KEYS.join(' / ')}`)
  const { qrcodes, contacts, ms } = d.outro
  if (qrcodes !== undefined) {
    if (!Array.isArray(qrcodes) || qrcodes.length > 3)
      err('outro.qrcodes', '数组，最多 3 个 {"image": "图片文件", "label": "说明"}')
    else
      qrcodes.forEach((q, i) => {
        if (!isObj(q)) return err(`outro.qrcodes[${i}]`, '对象，{"image": "图片文件", "label": "说明"}')
        file(`outro.qrcodes[${i}].image`, q.image, IMAGE_EXTS)
        text(`outro.qrcodes[${i}].label`, q.label, 10)
      })
  }
  if (contacts !== undefined) {
    if (!Array.isArray(contacts) || contacts.length > 3) err('outro.contacts', '数组，最多 3 行文字')
    else contacts.forEach((c, i) => text(`outro.contacts[${i}]`, c, 28))
  }
  if (ms !== undefined && !(Number.isInteger(ms) && ms >= 2000 && ms <= 10000))
    err('outro.ms', '片尾时长（毫秒），2000–10000 的整数')
}

/** 分镜顶层的 brand：品牌变体的名字，变体文件要存在且字段合法 */
function validateBrand(spec, errors) {
  if (spec.brand === undefined) return
  if (typeof spec.brand !== 'string' || !/^[a-z0-9-]+$/.test(spec.brand))
    return errors.push('brand: 品牌变体的名字，小写字母、数字和连字符，例如 "inner"；用户没有要求换署名时不写')
  const v = readVariant(spec.brand)
  if (v.error) return errors.push(`brand: ${v.error}`)
  if (!isObj(v.data)) return errors.push(`${v.file}: 顶层必须是对象`)
  for (const k of Object.keys(v.data))
    if (!IDENTITY_KEYS.includes(k))
      errors.push(
        `${v.file} 的 ${k}: 变体只能写 ${IDENTITY_KEYS.join(' / ')}；颜色、字号、动效所有视频统一，在 brand/brand.json 里改`
      )
  validateIdentity(v.data, v.file, path.dirname(v.file), errors)
}

function validateTarget(t, at, errors, PAGES) {
  if (!isObj(t)) return errors.push(`${at}: 必须是对象，例如 {"page": "host", "text": "提交"}`)
  const keys = TARGET_KEYS.filter((k) => t[k] !== undefined)
  if (keys.length === 0) errors.push(`${at}: 需要 ${TARGET_KEYS.join(' / ')} 之一`)
  if (keys.length > 1) errors.push(`${at}: ${keys.join('、')} 只能用一个（role 要和 name 搭配）`)
  if (t.role !== undefined && typeof t.name !== 'string')
    errors.push(`${at}.name: 使用 role 时需要 name（按钮或链接上的文字）`)
  if (t.page !== undefined && !PAGES.includes(t.page))
    errors.push(`${at}.page: 只能是 ${PAGES.join(' / ')}，当前是 "${t.page}"`)
  for (const k of Object.keys(t))
    if (![...TARGET_KEYS, 'name', 'page', 'nth', 'exact'].includes(k)) errors.push(`${at}.${k}: 不认识的字段`)
}

export function validate(spec) {
  const errors = []
  if (!isObj(spec)) return ['顶层必须是对象']
  if (spec.product !== undefined && !PRODUCT_NAMES.includes(spec.product))
    errors.push(
      `product: 只能是 ${PRODUCT_NAMES.map((n) => `"${n}"`).join(' / ')}，当前是 ${JSON.stringify(spec.product)}`
    )
  const product = productOf(spec)
  const ACTIONS = actionsOf(product)
  const PAGES = pagesOf(product)
  const SETUP_KEYS = ['window', 'capture', 'profile', ...product.setupKeys]
  for (const k of ['id', 'title']) if (typeof spec[k] !== 'string' || !spec[k]) errors.push(`${k}: 必填字符串`)
  if (spec.id && !/^[a-z0-9-]+$/.test(spec.id)) errors.push('id: 只能用小写字母、数字和连字符')
  if (!Array.isArray(spec.chapters) || spec.chapters.length === 0) errors.push('chapters: 至少一个章节')
  if (spec.template !== undefined && !TEMPLATE_NAMES.includes(spec.template))
    errors.push(
      `template: 只能是 ${TEMPLATE_NAMES.map((n) => `"${n}"（${TEMPLATES[n].use}）`).join('、')}，当前是 ${JSON.stringify(spec.template)}`
    )
  const tplName = TEMPLATE_NAMES.includes(spec.template) ? spec.template : 'tutorial'
  const [minCh, maxCh] = TEMPLATES[tplName].chapters
  const nCh = Array.isArray(spec.chapters) ? spec.chapters.length : 0
  if (nCh && (nCh < minCh || nCh > maxCh))
    errors.push(
      `chapters: "${tplName}" 要 ${minCh === maxCh ? minCh : `${minCh}–${maxCh}`} 章，当前 ${nCh} 章。` +
        (nCh > maxCh ? '一条视频只讲一件事，拆成两条' : '按操作阶段拆成几章')
    )
  // 片头、片尾的标题用大字号，超长时 render 才会报放不下
  for (const [k, v, max] of [
    ['title', spec.title, 24],
    ['subtitle', spec.subtitle, 40],
    ['end.title', spec.end?.title, 24],
    ['productName', spec.productName, 20]
  ])
    if (typeof v === 'string' && captionLength(v) > max)
      errors.push(`${k}: 不超过 ${max} 字，当前 ${captionLength(v)} 字`)
  // 片尾还要放署名的联系方式和二维码，结果说明最多 2 行
  const endLines = spec.end?.lines
  if (endLines !== undefined) {
    if (!Array.isArray(endLines) || endLines.length > 2) errors.push('end.lines: 数组，最多 2 行')
    else
      endLines.forEach((l, i) => {
        if (typeof l !== 'string') errors.push(`end.lines[${i}]: 字符串`)
        else if (captionLength(l) > 28) errors.push(`end.lines[${i}]: 不超过 28 字，当前 ${captionLength(l)} 字`)
      })
  }
  if (spec.style !== undefined && !STYLE_NAMES.includes(spec.style))
    errors.push(
      `style: 只能是 ${STYLE_NAMES.map((n) => `"${n}"（${STYLES[n].use}）`).join('、')}，当前是 ${JSON.stringify(spec.style)}。` +
        '用户没有指定风格时不写'
    )
  if (spec.cover !== undefined) {
    if (!isObj(spec.cover)) errors.push('cover: 对象，可写 title（封面标题）和 step（封面截图取哪一步）')
    else {
      if (tplName === 'doc-clip') errors.push('cover: doc-clip 的封面取成片第一帧，不写 cover')
      for (const k of Object.keys(spec.cover))
        if (!COVER_KEYS.includes(k)) errors.push(`cover.${k}: 不支持这个字段，可用：${COVER_KEYS.join(' / ')}`)
      if (spec.cover.title !== undefined) {
        if (typeof spec.cover.title !== 'string' || !spec.cover.title.trim()) errors.push('cover.title: 非空字符串')
        else if (captionLength(spec.cover.title) > 16)
          errors.push(`cover.title: 封面标题不超过 16 字，当前 ${captionLength(spec.cover.title)} 字`)
      }
      if (spec.cover.step !== undefined && typeof spec.cover.step !== 'string')
        errors.push('cover.step: 步骤的 id（字符串）')
    }
  }
  if (spec.productName !== undefined && (typeof spec.productName !== 'string' || !spec.productName.trim()))
    errors.push('productName: 用户指定的产品名，非空字符串；用户没有指定时不写这个字段')
  if (product.identityFile)
    validateIdentity(
      productIdentity(product),
      path.relative(SKILL_DIR, product.identityFile),
      path.dirname(product.identityFile),
      errors
    )
  else if (spec.productName === undefined)
    errors.push(
      `productName: "product": "${spec.product}" 没有默认产品名，写网站或产品的名称，显示在片头、片尾和封面上`
    )
  validateBrand(spec, errors)
  if (spec.setup !== undefined && !isObj(spec.setup)) errors.push('setup: 必须是对象')
  const setup = spec.setup ?? {}
  if (setup.capture !== undefined && !['page', 'desktop'].includes(setup.capture))
    errors.push('setup.capture: 只能是 "page"（默认，录浏览器页面）或 "desktop"（录整个屏幕，macOS 和 Windows）')
  const desktop = setup.capture === 'desktop'
  if (desktop && setup.profile !== undefined) errors.push('setup.profile: "capture": "desktop" 时不支持已登录配置')
  if (setup.profile !== undefined && !(typeof setup.profile === 'string' && /^[a-z0-9-]+$/.test(setup.profile)))
    errors.push('setup.profile: 小写字母、数字和连字符组成的名字，例如 "site"（先用 login 命令登录一次）')
  for (const k of Object.keys(setup))
    if (!SETUP_KEYS.includes(k)) errors.push(`setup.${k}: 不支持这个字段，可用：${SETUP_KEYS.join(' / ')}`)
  product.validateSetup(setup, errors, { desktop })
  const ids = new Set()
  let spotlights = 0
  let marks = 0
  // 产品动作之间的先后规则（例如先打开面板才能在面板里操作），按步骤顺序检查
  const productStep = product.stepRules(setup, { desktop })
  for (const [ci, ch] of (Array.isArray(spec.chapters) ? spec.chapters : []).entries()) {
    const cat = `chapters[${ci}]`
    if (!isObj(ch)) {
      errors.push(`${cat}: 必须是对象`)
      continue
    }
    if (typeof ch.title !== 'string' || !ch.title) errors.push(`${cat}.title: 必填`)
    else if (captionLength(ch.title) > 16)
      errors.push(`${cat}.title: 章节标题不超过 16 字，当前 ${captionLength(ch.title)} 字`)
    if (Array.isArray(ch.steps) && ch.steps.length && ch.steps.every((st) => ['pause', 'card'].includes(st?.do)))
      errors.push(`${cat}: 这一章只有 pause 或 card，没有操作步骤。把它并进前一章；只剩一章时，宣传片可以只有 1 章`)
    if (!Array.isArray(ch.steps) || ch.steps.length === 0) {
      errors.push(`${cat}.steps: 至少一步`)
      continue
    }
    for (const [si, st] of ch.steps.entries()) {
      const at = `${cat}.steps[${si}]`
      if (!isObj(st)) {
        errors.push(`${at}: 必须是对象`)
        continue
      }
      const def = ACTIONS[st.do]
      if (!def) {
        errors.push(`${at}.do: 只能是 ${Object.keys(ACTIONS).join(' / ')}，当前是 ${JSON.stringify(st.do)}`)
        continue
      }
      for (const r of def.required) if (st[r] === undefined) errors.push(`${at}.${r}: "${st.do}" 必填`)
      for (const k of Object.keys(st))
        if (![...COMMON, ...def.required, ...def.optional].includes(k))
          errors.push(`${at}.${k}: "${st.do}" 不支持这个字段`)
      if (st.id !== undefined) {
        if (typeof st.id !== 'string' || !st.id) errors.push(`${at}.id: 非空字符串；不需要自定义时不写`)
        else if (ids.has(st.id)) errors.push(`${at}.id: 与前面的步骤重复 "${st.id}"`)
        ids.add(st.id)
      }
      for (const k of ['say', 'sayWhile'])
        if (st[k] !== undefined) {
          if (typeof st[k] !== 'string' || !st[k].trim()) errors.push(`${at}.${k}: 必须是非空字符串`)
          else if (captionLength(st[k]) > CAPTION_MAX)
            errors.push(
              `${at}.${k}: 字幕不超过 ${CAPTION_MAX} 字（两行），当前 ${captionLength(st[k])} 字，请拆到相邻步骤`
            )
        }
      // 画面上光标只是移过去，字幕写「点」会与画面不符
      if (st.do === 'hover' && typeof st.say === 'string' && /^\s*(先|再)?点/.test(st.say))
        errors.push(`${at}.say: "hover" 只把光标移到目标上，不点击。字幕写成「把鼠标移到……上」`)
      for (const k of ['url', 'text', 'title', 'key', 'menu'])
        if (st[k] !== undefined && (typeof st[k] !== 'string' || !st[k])) errors.push(`${at}.${k}: 必须是非空字符串`)
      if (st.target !== undefined) validateTarget(st.target, `${at}.target`, errors, PAGES)
      if (st.do === 'type') {
        if ((st.text === undefined) === (st.secret === undefined))
          errors.push(
            `${at}: "type" 要写 text 或 secret 之一。账号、密码用 secret 引用凭证名，例如 "secret": "public.password"`
          )
        if (st.secret !== undefined && !(typeof st.secret === 'string' && SECRET_REF.test(st.secret)))
          errors.push(`${at}.secret: 写成 "<凭证名>.<account | email | password>"，例如 "public.password"`)
      }
      if (st.focus !== undefined) {
        if (!FOCUS.includes(st.focus))
          errors.push(
            `${at}.focus: 只能是 ${FOCUS.map((f) => `"${f}"`).join(' / ')}，当前是 ${JSON.stringify(st.focus)}`
          )
        else if ((st.focus === 'zoom' || st.focus === 'spotlight') && st.target === undefined && st.do !== 'ask')
          errors.push(`${at}.focus: "${st.focus}" 要有目标，只能用在带 target 的步骤或 ask 上`)
        if (st.focus === 'spotlight') spotlights++
      }
      if (st.mark !== undefined) {
        if (!MARK_KINDS.includes(st.mark))
          errors.push(
            `${at}.mark: 只能是 ${MARK_KINDS.map((m) => `"${m}"`).join(' / ')}，当前是 ${JSON.stringify(st.mark)}`
          )
        else if (st.target === undefined && st.do !== 'ask')
          errors.push(`${at}.mark: 标注要有目标，只能用在带 target 的步骤或 ask 上`)
        else if (st.do === 'wait' && (st.gone || st.ms !== undefined))
          errors.push(
            `${at}.mark: 写了 ${st.gone ? 'gone' : 'ms'} 的 wait 不记录目标位置，标注画不出来。把 mark 移到定位这个目标的步骤上`
          )
        marks++
      }
      if (st.do === 'open' && typeof st.url === 'string' && !/^(https?:|chrome:|file:|data:)/.test(st.url))
        errors.push(`${at}.url: 需要完整地址，以 https:// 开头`)
      if (st.page !== undefined && !PAGES.includes(st.page)) errors.push(`${at}.page: 只能是 ${PAGES.join(' / ')}`)
      if (
        st.speed !== undefined &&
        !(st.speed === 'auto' || (Number.isInteger(st.speed) && st.speed >= 1 && st.speed <= 16))
      )
        errors.push(`${at}.speed: 1–16 的整数或 "auto"`)
      for (const k of ['ms', 'timeout', 'by'])
        if (st[k] !== undefined && !(typeof st[k] === 'number' && st[k] > 0))
          errors.push(`${at}.${k}: 必须是正数（毫秒或像素）`)
      if (st.do === 'card' && typeof st.title === 'string' && captionLength(st.title) > 24)
        errors.push(`${at}.title: 说明卡标题不超过 24 字，当前 ${captionLength(st.title)} 字`)
      if (
        st.do === 'card' &&
        st.lines !== undefined &&
        !(Array.isArray(st.lines) && st.lines.every((l) => typeof l === 'string'))
      )
        errors.push(`${at}.lines: 字符串数组`)
      if (
        st.do === 'ask' &&
        st.expect !== undefined &&
        !(Array.isArray(st.expect) && st.expect.every((l) => typeof l === 'string'))
      )
        errors.push(`${at}.expect: 字符串数组（回答里必须出现的词）`)
      if (st.do === 'wait' && st.target === undefined && st.text === undefined && st.ms === undefined)
        errors.push(`${at}: wait 需要 target、text 或 ms 之一`)
      productStep(st, at, errors)
    }
  }
  if (marks > MAX_MARKS)
    errors.push(`mark: 全片最多 ${MAX_MARKS} 处标注，当前 ${marks} 处。只留给观众最容易找不到的入口或最关键的结果`)
  if (spotlights > MAX_SPOTLIGHTS)
    errors.push(`focus: "spotlight" 全片最多 ${MAX_SPOTLIGHTS} 次，当前 ${spotlights} 次。只留给最关键的入口或结果`)
  // 显式 id 不能和自动生成的 c<章>s<步> 撞名
  if (Array.isArray(spec.chapters) && spec.chapters.every((c) => isObj(c) && Array.isArray(c.steps))) {
    const all = spec.chapters.flatMap((c, ci) =>
      c.steps.map((st, si) => (isObj(st) && st.id) || `c${ci + 1}s${si + 1}`)
    )
    const dup = all.filter((id, i) => all.indexOf(id) !== i)
    if (dup.length) errors.push(`步骤 id 重复：${[...new Set(dup)].join('、')}。自定义 id 不要用 c<数字>s<数字> 的形式`)
    if (typeof spec.cover?.step === 'string' && !all.includes(spec.cover.step))
      errors.push(`cover.step: 没有 id 为 "${spec.cover.step}" 的步骤（没写 id 的步骤按 c<章>s<步> 编号，例如 "c2s3"）`)
  }
  // 凭证引用只能写在 type 的 secret 里：写进字幕、任务文本等地方会出现在画面或日志上
  const walk = (v, at) => {
    if (typeof v === 'string') {
      if (!at.endsWith('.secret') && REF_IN_TEXT.test(v))
        errors.push(`${at}: 凭证引用名只能写在 type 的 "secret" 里，不要写进字幕、任务文本或网址`)
    } else if (Array.isArray(v)) v.forEach((x, i) => walk(x, `${at}[${i}]`))
    else if (isObj(v)) for (const [k, x] of Object.entries(v)) walk(x, at ? `${at}.${k}` : k)
  }
  walk(spec, '')
  const json = JSON.stringify(spec)
  if (/sk-[A-Za-z0-9]{16,}|Bearer\s+[A-Za-z0-9]/.test(json))
    errors.push('分镜里出现了疑似密钥。删掉它：密钥只放在模型配置里（见 doctor 的「模型配置」一行）')
  return errors
}

export function normalize(spec) {
  const setup = {
    ...productOf(spec).setupDefaults,
    window: templateOf(spec).window,
    ...spec.setup
  }
  let n = 0
  const chapters = spec.chapters.map((ch, ci) => ({
    title: ch.title,
    steps: ch.steps.map((st, si) => ({ ...st, id: st.id ?? `c${ci + 1}s${si + 1}`, index: n++, chapter: ci }))
  }))
  return { ...spec, setup, chapters, subtitle: spec.subtitle ?? '', end: spec.end ?? null }
}
