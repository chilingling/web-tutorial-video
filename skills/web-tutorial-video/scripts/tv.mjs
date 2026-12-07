#!/usr/bin/env node
// 教程视频录制命令行。用法见 node tv.mjs help。
import fs from 'node:fs'
import path from 'node:path'
import { REPO, TV_HOME, loadCredentials, profileDir, stamp, tvCmd } from './lib/env.mjs'
import {
  SECRET_REF,
  findLeaks,
  installOutputRedaction,
  redact,
  registerKnownSecrets,
  registeredValues,
  writeJson
} from './lib/secrets.mjs'
import { loadSpec } from './lib/spec.mjs'

// 先于任何输出：stdout、stderr 里的凭证、apiKey 和 URL 鉴权参数都会被替换
installOutputRedaction()
registerKnownSecrets()

const HELP = `用法（PowerShell 与 bash 写法相同；下面的 node tv.mjs 指 ${tvCmd()}）：
  node tv.mjs doctor [tutorial.json | --product <产品>]
                                             检查环境：Node、ffmpeg、Playwright Chromium、字体和产品自己的检查项
                                             带上分镜时按分镜的已登录配置、凭证和桌面录制条件检查
  node tv.mjs login <tutorial.json>          打开有界面的浏览器，由用户手动登录；登录状态保存为 setup.profile，供之后的 run 复用
  node tv.mjs check <tutorial.json>          只校验分镜，列出全部错误
  node tv.mjs run <tutorial.json> [--until <步骤id>] [--headed] [--out <目录>]
                                             执行分镜并录制；失败时输出原因、截图和候选元素
  node tv.mjs render <运行目录> [--style studio|anime|notebook|pixel] [--indicator caption|band] [--transition pullback|dim|card]
                     [--cover-title <短标题>] [--cover-step <步骤id>] [--spec <分镜文件>] [--resolution 1080|1440|2160] [--crf <0–30>]
                                             合成成片：final.mp4、final.srt、chapters.txt、contact.jpg、封面 cover*.jpg
                                             --style 换视觉风格；--indicator、--transition 只用于 tutorial 的 studio 风格；
                                             --cover-title、--cover-step 改封面标题和截图；
                                             --spec 用改过的分镜里的标题、片尾、章节标题、风格、封面和 focus；
                                             --resolution 成片高度（默认 1440）；--crf 成片画质（默认 18，越小越清晰、文件越大）。都不用重新 run
  node tv.mjs qa <运行目录>                  自动质检，写 qa.md；不通过时退出码为 1
  node tv.mjs make <tutorial.json> [--out <目录>] [--style …] [--indicator …] [--transition …] [--resolution …] [--crf …]
                                             run → render → qa 一次完成
运行目录默认在 <当前 git 仓库根目录>/tmp/tutorial-video/<id>-<时间>/；不在 git 仓库里时是当前目录下的 tmp/tutorial-video/。`

function arg(name) {
  const i = process.argv.indexOf(name)
  if (i < 0) return undefined
  const v = process.argv[i + 1]
  if (v === undefined || v.startsWith('--')) {
    console.log(`${name} 后面缺少取值。\n\n${HELP}`)
    process.exit(2)
  }
  return v
}

function printErrors(errors) {
  console.log(`分镜有 ${errors.length} 处错误：`)
  for (const e of errors) console.log(`  - ${e}`)
}

async function doRun(file) {
  const { spec, errors } = loadSpec(file)
  if (errors.length) {
    printErrors(errors)
    return { code: 2 }
  }
  const blocked = await preflightSecrets(spec)
  if (blocked) {
    console.log(blocked)
    return { code: 2 }
  }
  const runDir = path.resolve(arg('--out') ?? path.join(REPO, 'tmp/tutorial-video', `${spec.id}-${stamp()}`))
  fs.mkdirSync(runDir, { recursive: true })
  // 分镜里的网址可能带登录参数，副本同样脱敏
  fs.writeFileSync(path.join(runDir, 'tutorial.json'), redact(fs.readFileSync(file, 'utf8')))
  const { Runner } = await import('./lib/runner.mjs')
  const runner = new Runner(spec, runDir, { headed: process.argv.includes('--headed') })
  console.log(`运行目录：${runDir}`)
  // 按分镜 id 累计次数，执行模型按这里的数字对照预算，不用自己数。距上次超过 6 小时算新任务，从 0 计
  const countFile = path.join(REPO, 'tmp/tutorial-video/run-counts.json')
  let counts = {}
  try {
    counts = JSON.parse(fs.readFileSync(countFile, 'utf8'))
  } catch {}
  if (!(Date.now() - (counts[spec.id]?.at ?? 0) < 6 * 3600_000)) counts[spec.id] = { until: 0, full: 0 }
  const c = counts[spec.id]
  c[arg('--until') ? 'until' : 'full']++
  c.at = Date.now()
  // --out 指向别处时，计数文件所在的目录可能还不存在
  fs.mkdirSync(path.dirname(countFile), { recursive: true })
  fs.writeFileSync(countFile, JSON.stringify(counts, null, 2))
  console.log(
    `分镜 ${spec.id}：这是第 ${c.full} 次完整 run、第 ${c.until} 次 --until 探测（都含本次）。探测用了另一个 id 的分镜时，把那个 id 的次数也算上`
  )
  console.log(`每步完成时输出一行，同时写进 ${path.join(runDir, 'run.log')}`)
  let report
  try {
    await runner.launch()
    report = await runner.runAll({ until: arg('--until') })
  } catch (e) {
    report = { ok: false, steps: [], fatal: String(e.message ?? e).split('\n')[0] }
  }
  // 先写出报告再关闭浏览器：关闭过程卡住时，报告和时间线也已经在运行目录里
  const warns = []
  for (const m of runner.labelChecks.filter((c) => !c.found)) {
    const near = m.nearby?.length ? `。画面上相近的文字：${m.nearby.map((t) => `「${t}」`).join('、')}` : ''
    // type 带 enter 时页面可能在步骤结束前跳转，核对的是跳转后的画面
    if (m.action === 'type' && m.enter)
      warns.push(
        `WARN ${m.step} 字幕引用的「${m.label}」没有出现在画面中：这一步的 type 带 "enter": true，回车后页面可能已经跳转，核对的是跳转后的画面。引用的文字是输入内容时，把输入和回车拆成 type（去掉 enter）和 press（"key": "Enter"）两步；是跳转后的结果时，把这条字幕移到后面的 wait 或 pause；都不是时，按相近的文字改成界面上的原文${near}`
      )
    else warns.push(`WARN ${m.step} 字幕引用的「${m.label}」没有出现在画面中，改成界面上的原文${near}`)
  }
  for (const c of runner.scrollChecks.filter((c) => Math.abs(c.moved) < 5))
    warns.push(
      `WARN ${c.step} scroll 后画面没有移动（页面已到底，或内容一屏就能放下）。删掉这一步，或用 "target" 滚到要展示的元素`
    )
  for (const c of runner.typeChecks)
    warns.push(
      `WARN ${c.step} 输入框原来就有文字「${c.before}」，新输入的文字接在了它后面。要替换原来的文字，这一步加 "clear": true`
    )
  // 回答有问题时 qa 必然不通过，在 run 这一步就指出，不白跑 render
  for (const a of runner.answers) {
    const lack = a.expect.filter((w) => !a.answer.includes(w))
    if (!a.answer) warns.push(`WARN ${a.step} AI 回答为空：检查模型配置、网络和登录状态`)
    else if (a.error)
      warns.push(`WARN ${a.step} AI 回答显示错误：${a.answer.slice(0, 80)}。检查模型配置、额度或登录状态`)
    else if (lack.length)
      warns.push(
        `WARN ${a.step} AI 回答里缺少 expect 中的：${lack.join('、')}。回答原文在 answer-${a.step}.txt；重新 run 一次仍缺少时，调整任务文本或 expect`
      )
  }
  report.warnings = warns
  writeJson(path.join(runDir, 'timeline.json'), runner.timeline())
  writeJson(path.join(runDir, 'run-report.json'), report)
  // 每步画面文字另写一份纯文本：核对字幕和写下一步时直接读它，不用解析 run-report.json
  const visibleLines = []
  for (const s of report.steps ?? []) {
    visibleLines.push(`## ${s.id}`)
    for (const [page, text] of Object.entries(s.visible ?? {})) visibleLines.push(`${page}：${text}`)
    visibleLines.push('')
  }
  fs.writeFileSync(path.join(runDir, 'visible.md'), redact(visibleLines.join('\n')))
  await runner.close()
  noteCreatedAccounts(runner, report)
  const missing = runner.videos
    .map((v) => v.file)
    .filter((f) => !(fs.statSync(path.join(runDir, f), { throwIfNoEntry: false })?.size > 0))
  report.stopResults = runner.stopResults
  if (missing.length) {
    report.ok = false
    report.missingVideos = missing
  }
  // run.log 逐行写出时，运行中途才读到的值（token、URL 参数）还没登记：用最终的登记表重写一遍
  const logFile = path.join(runDir, 'run.log')
  if (fs.existsSync(logFile)) fs.writeFileSync(logFile, redact(fs.readFileSync(logFile, 'utf8')))
  const leaks = findLeaks(runDir, { shapes: false })
  if (leaks.length) {
    report.ok = false
    report.leaks = leaks
  }
  writeJson(path.join(runDir, 'run-report.json'), report)
  if (leaks.length) {
    console.log(`FAIL 运行目录里出现了凭证：${leaks.map((l) => `${l.file}（${l.what}）`).join('、')}`)
    console.log('run 未通过：这是录制脚本的问题，不是分镜问题。不要打开这些文件，停下把这段输出报告给用户。')
    return { code: 1, runDir }
  }
  if (missing.length) {
    console.log(
      `FAIL 录像文件没有写出：${missing.join('、')}。停止录像的结果：${(runner.stopResults ?? []).join('；')}`
    )
    console.log(
      'run 未通过：这是录制脚本或本机负载的问题，不是分镜问题。不要改分镜重跑，停下把这段输出和运行目录报告给用户。'
    )
    return { code: 1, runDir }
  }
  if (report.fatal) console.log(`启动失败：${report.fatal}`)
  for (const s of report.steps.filter((s) => !s.ok)) {
    console.log(`${s.id} 失败时的截图：${s.shots.map((f) => path.join(runDir, f)).join('  ')}`)
    if (s.candidates?.length && s.do === 'openOptions') {
      console.log('     设置页上可见的候选文字（把其中一个填进 menu）：')
      for (const c of s.candidates)
        console.log(`       ${c.seen}  →  "menu": ${JSON.stringify(c.target.text ?? c.seen)}`)
    } else if (s.candidates?.length) {
      console.log('     当前页面上可见的候选元素（可直接替换 target）：')
      for (const c of s.candidates) console.log(`       ${c.seen}  →  ${JSON.stringify(c.target)}`)
    }
  }
  for (const w of warns) console.log(w)
  for (const c of report.controls ?? []) {
    if (c.error) {
      console.log(`${c.page} 页面的控件列表没有取到（${c.error}）：查看这一步的截图和 visible.md`)
      continue
    }
    if (!c.items.length) {
      console.log(`${c.page} 页面上没有找到可交互控件（页面可能还在加载）：查看这一步的截图`)
      continue
    }
    console.log(`${c.page} 页面上可见的可交互控件（最多 40 个，写下一步时可直接用作 target）：`)
    for (const it of c.items) console.log(`  ${it.seen}  →  ${JSON.stringify(it.target)}`)
  }
  console.log(`每步画面上的文字：${path.join(runDir, 'visible.md')}`)
  const until = arg('--until')
  let code = 1
  if (!report.ok || warns.length) console.log('run 未通过：按上面的提示修改分镜后重新 run。')
  else if (until) {
    code = 0
    console.log(`已执行到 ${until}。这一步画面上的文字：`)
    for (const [page, text] of Object.entries(report.steps.at(-1)?.visible ?? {})) console.log(`  ${page}：${redact(text)}`)
    console.log('用这些文字核对「」里的界面文字和字幕内容，确认无误后去掉 --until 完整运行')
  } else {
    code = 0
    console.log(`run 通过。下一步：${tvCmd('render', runDir)}`)
  }
  return { code, runDir }
}

/**
 * run 之前的凭证检查：分镜的文字里不能出现凭证原值；要提交登录的账号最近 15 分钟的登录次数不能超过接口上限。
 * 不通过时返回要输出的说明
 */
async function preflightSecrets(spec) {
  const values = registeredValues()
  const hits = []
  const walk = (v, at) => {
    if (typeof v === 'string') {
      if (values.some((x) => v.includes(x))) hits.push(at)
    } else if (Array.isArray(v)) v.forEach((x, i) => walk(x, `${at}[${i}]`))
    else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) walk(x, at ? `${at}.${k}` : k)
  }
  walk(spec, '')
  if (hits.length)
    return `分镜里写了凭证的原值（${hits.join('、')}）。账号、密码只用 "secret" 引用凭证名，例如 "secret": "public.password"`
  const login = spec.setup.login
  const refs = login ? [`${login}.account`, `${login}.password`] : []
  for (const st of spec.chapters.flatMap((c) => c.steps)) {
    if (st.secret) refs.push(st.secret)
    if (st.id === arg('--until')) break
  }
  if (!refs.length) return ''
  const creds = loadCredentials()
  if (!creds.ok)
    return `分镜用到了凭证（${[...new Set(refs)].join('、')}），但${creds.error}。停下请用户准备凭证文件（格式见 references/storyboard.md §凭证），不要自己创建或读取它`
  const missing = [...new Set(refs)].filter((r) => {
    const [, name, field] = SECRET_REF.exec(r)
    return !(typeof creds.data[name]?.[field] === 'string' && creds.data[name][field])
  })
  if (missing.length) return `凭证文件里没有 ${missing.join('、')}。停下请用户在凭证文件里补上，不要自己创建或读取它`
  const { LOGIN_LIMIT, LOGIN_WINDOW_MS, recentLogins } = await import('./lib/secrets.mjs')
  const planned = {}
  // setup.login public 有同一账号的会话缓存时通常不提交登录；缓存失效时才会多登录一次
  if (login === 'public') {
    let cached = null
    try {
      cached = JSON.parse(fs.readFileSync(path.join(TV_HOME, 'sessions', 'public.json'), 'utf8'))
    } catch {}
    if (cached?.account === creds.data.public?.account) refs.splice(refs.indexOf('public.password'), 1)
  }
  for (const r of refs.filter((x) => x.endsWith('.password'))) {
    const name = SECRET_REF.exec(r)[1]
    // 模板生成的账号每次都是新账号，不受按账号的限流
    if (!Object.values(creds.data[name]).some((v) => String(v).includes('{stamp}')))
      planned[name] = (planned[name] ?? 0) + 1
  }
  for (const [name, n] of Object.entries(planned)) {
    const recent = recentLogins(name)
    if (recent.length + n > LOGIN_LIMIT) {
      if (n > LOGIN_LIMIT)
        return `分镜里凭证 ${name} 要提交登录 ${n} 次，登录接口每 15 分钟最多 ${LOGIN_LIMIT} 次（成功也计数）。拆成几条分镜，或减少登录次数`
      const wait = Math.ceil((recent[recent.length + n - LOGIN_LIMIT - 1] + LOGIN_WINDOW_MS - Date.now()) / 60_000)
      return `凭证 ${name} 最近 15 分钟已经提交登录 ${recent.length} 次，本次还要提交 ${n} 次，登录接口每 15 分钟最多 ${LOGIN_LIMIT} 次（成功也计数）。${wait} 分钟后再 run；探测用 --until 停在输入密码之前，不会计数`
    }
  }
  return ''
}

/** 用凭证模板注册的账号：值追加到用户目录的 created-accounts.txt，交给用户清理；运行目录和输出里只有引用名 */
function noteCreatedAccounts(runner, report) {
  if (!runner.createdAccounts.length) return
  const file = path.join(TV_HOME, 'created-accounts.txt')
  fs.mkdirSync(TV_HOME, { recursive: true, mode: 0o700 })
  for (const { name } of runner.createdAccounts) {
    const { account, email } = runner.generatedAccount(name)
    fs.appendFileSync(file, `${new Date().toISOString()}\t${name}\t${account}\t${email}\n`, { mode: 0o600 })
  }
  report.createdAccounts = { names: runner.createdAccounts.map((a) => a.name), file }
  console.log(
    `本次 run 用凭证模板 ${runner.createdAccounts.map((a) => a.name).join('、')} 生成了新账号（可能已注册），账号名和邮箱追加到 ${file}。交付时告诉用户按这个文件清理账号`
  )
}

/** 用户在有界面的浏览器里手动登录，登录状态留在 ~/.tutorial-video/profiles/<profile>/ */
async function doLogin(file) {
  const { spec, errors } = loadSpec(file)
  if (errors.length) {
    printErrors(errors)
    return 2
  }
  if (!spec.setup.profile) {
    console.log('分镜的 setup 里没有 "profile"。先加上，例如 "setup": { "profile": "site" }，再运行 login。')
    return 2
  }
  const dir = profileDir(spec.setup.profile)
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 })
  const runDir = path.join(REPO, 'tmp/tutorial-video', `login-${stamp()}`)
  fs.mkdirSync(runDir, { recursive: true })
  const { Runner } = await import('./lib/runner.mjs')
  const runner = new Runner(spec, runDir, { headed: true, profileDir: dir })
  // 打开分镜里第一个在 host 页打开的网址，用户在这个页面上登录
  const url = spec.chapters.flatMap((c) => c.steps).find((st) => st.do === 'open' && (st.page ?? 'host') === 'host')?.url
  try {
    await runner.launch()
    if (url) await runner.pages.host.goto(url)
    console.log(
      `已打开浏览器${url ? `（${url}）` : ''}。请用户在浏览器里完成登录，确认登录成功后，关闭这个浏览器窗口。`
    )
    await new Promise((resolve) => runner.context.on('close', resolve))
  } finally {
    await runner.close()
    fs.rmSync(runDir, { recursive: true, force: true })
  }
  console.log(`登录状态已保存：${dir}。分镜里保留 "profile": "${spec.setup.profile}"，之后的 run 会复用它。`)
  return 0
}

const [cmd, target] = process.argv.slice(2)
// render、make 的步骤指示和章节过渡（templates.mjs 的 INDICATORS、TRANSITIONS）
// --style 换视觉风格（styles/），不写时用分镜的 style；--cover-title、--cover-step 覆盖分镜的 cover
const look = {
  indicator: arg('--indicator'),
  transition: arg('--transition'),
  style: arg('--style'),
  coverTitle: arg('--cover-title'),
  coverStep: arg('--cover-step'),
  resolution: arg('--resolution'),
  crf: arg('--crf'),
  spec: cmd === 'render' ? arg('--spec') : undefined
}
let code = 0
if (['check', 'run', 'render', 'qa', 'make', 'login'].includes(cmd) && !target) {
  console.log(`${cmd} 缺少参数（分镜文件或运行目录）。\n\n${HELP}`)
  process.exit(2)
}
switch (cmd) {
  case 'check': {
    const { errors } = loadSpec(target)
    if (errors.length) {
      printErrors(errors)
      code = 2
    } else console.log('分镜校验通过。')
    break
  }
  case 'run':
    code = (await doRun(target)).code
    break
  case 'render': {
    const { render } = await import('./lib/render.mjs')
    code = await render(path.resolve(target), look)
    break
  }
  case 'qa': {
    const { qa } = await import('./lib/qa.mjs')
    code = await qa(path.resolve(target))
    break
  }
  case 'make': {
    const { spec, errors } = loadSpec(target)
    const { optsError } = await import('./lib/render.mjs')
    const wrong = errors.length ? '' : optsError(spec, look)
    if (wrong) {
      console.log(wrong)
      code = 2
      break
    }
    const r = await doRun(target)
    code = r.code
    if (code === 0) {
      const { render } = await import('./lib/render.mjs')
      code = await render(r.runDir, look)
    }
    if (code === 0) {
      const { qa } = await import('./lib/qa.mjs')
      code = await qa(r.runDir)
    }
    break
  }
  case 'doctor': {
    const { doctor } = await import('./lib/doctor.mjs')
    const { PRODUCT_NAMES } = await import('./lib/product.mjs')
    let spec
    const product = arg('--product')
    if (product !== undefined && !PRODUCT_NAMES.includes(product)) {
      console.log(`--product 只能是 ${PRODUCT_NAMES.join(' / ')}`)
      code = 2
      break
    }
    if (target && target !== '--product') {
      const r = loadSpec(target)
      if (r.errors.length) {
        printErrors(r.errors)
        code = 2
        break
      }
      spec = r.spec
    }
    code = await doctor(spec, product)
    break
  }
  case 'login':
    code = await doLogin(target)
    break
  default:
    console.log(HELP)
    code = cmd && cmd !== 'help' ? 2 : 0
}
process.exit(code)
