// 成片自动质检。每项给出 PASS / WARN / FAIL 和修改建议，写入 qa.md 与 qa.json；有 FAIL 时退出码为 1。
import fs from 'node:fs'
import path from 'node:path'
import { ffmpegPaths } from './env.mjs'
import { findLeaks, registerKnownSecrets } from './secrets.mjs'
import { captionLength } from './spec.mjs'
import { templateOf } from './templates.mjs'
import { execFileSync, spawnSync } from 'node:child_process'

const ERROR_MARKERS =
  /请求失败|出错了|发生错误|网络错误|额度不足|余额不足|额度已用完|已达到限额|请先登录|未登录|无法连接|Internal Server Error|Unauthorized|Invalid API Key|rate limit|\b(429|401|403|502|503)\b/i

export async function qa(runDir) {
  const items = []
  const add = (level, name, detail, fix = '') => items.push({ level, name, detail, fix: level === 'PASS' ? '' : fix })
  const read = (f) => JSON.parse(fs.readFileSync(path.join(runDir, f), 'utf8'))
  const final = path.join(runDir, 'final.mp4')
  if (!fs.existsSync(final)) {
    console.log('没有 final.mp4，先执行 render')
    return 2
  }
  const tl = read('timeline.json')
  const rj = read('render.json')
  const report = read('run-report.json')
  const spec = rj.spec ?? tl.spec
  const stepAt = (t) => {
    const s = (rj.steps ?? []).find((x) => x.end >= t)
    return s ? `（${s.id}）` : ''
  }
  const { ffmpeg, ffprobe } = ffmpegPaths()

  // 1. 媒体参数
  const probe = JSON.parse(
    execFileSync(ffprobe, ['-v', 'error', '-print_format', 'json', '-show_streams', '-show_format', final], {
      encoding: 'utf8'
    })
  )
  const vs = probe.streams.find((s) => s.codec_type === 'video')
  const dur = Number(probe.format.duration)
  // 成片尺寸按 render 的 --resolution；没有 output 的 render.json 是 1920×1080
  const want = rj.output ?? { width: 1920, height: 1080 }
  const okMedia =
    vs.width === want.width && vs.height === want.height && vs.codec_name === 'h264' && vs.pix_fmt === 'yuv420p'
  add(
    okMedia ? 'PASS' : 'FAIL',
    '媒体参数',
    `${vs.width}×${vs.height} ${vs.codec_name} ${vs.pix_fmt} ${vs.r_frame_rate}`,
    okMedia ? '' : '重新执行 render'
  )
  const tpl = templateOf(spec)
  const tplName = spec.template ?? 'tutorial'
  const maxDur = spec.maxSeconds ?? tpl.maxSeconds
  if (dur < tpl.minSeconds) add('FAIL', '时长', `${dur.toFixed(1)} 秒，短于 ${tpl.minSeconds} 秒`, '检查是否漏了步骤')
  else if (dur > maxDur)
    add(
      'WARN',
      '时长',
      `${dur.toFixed(1)} 秒，超过 ${maxDur} 秒`,
      '一条视频只讲一件事；拆成两条，或删去与主题无关的步骤'
    )
  else add('PASS', '时长', `${dur.toFixed(1)} 秒`)

  // 2. 黑帧与长时间静止
  const det = spawnSync(
    ffmpeg,
    [
      '-hide_banner',
      '-i',
      final,
      '-vf',
      'blackdetect=d=0.5:pix_th=0.10,freezedetect=n=-60dB:d=4',
      '-an',
      '-f',
      'null',
      '-'
    ],
    {
      encoding: 'utf8'
    }
  ).stderr
  const blacks = [...det.matchAll(/black_start:([\d.]+) black_end:([\d.]+)/g)].map((m) => [+m[1], +m[2]])
  add(
    blacks.length ? 'FAIL' : 'PASS',
    '黑屏',
    blacks.length ? blacks.map(([a, b]) => `${a.toFixed(1)}–${b.toFixed(1)}s${stepAt(a)}`).join('，') : '无',
    '括号里是这段时间所在的步骤：网页打不开就换网址后重新 run，其他情况停下把运行目录报告给用户'
  )
  const fs0 = [...det.matchAll(/freeze_start: ([\d.]+)/g)].map((m) => +m[1])
  const fd = [...det.matchAll(/freeze_duration: ([\d.]+)/g)].map((m) => +m[1])
  // 卡片本来就是静止画面，不计入
  const cards = rj.segments.filter((s) => s.kind === 'card').map((s) => [s.o, s.o + s.od])
  // 有光标活动的时间段把静止区间切开，只保留切开后的最长一段
  const activity = rj.activity ?? []
  const stillParts = ([s, d]) => {
    let parts = [[s, s + d]]
    for (const [a, b] of activity)
      parts = parts.flatMap(([x, y]) =>
        b <= x || a >= y
          ? [[x, y]]
          : [
              [x, a],
              [b, y]
            ].filter(([p, q]) => q - p > 0.05)
      )
    return parts.map(([x, y]) => [x, y - x])
  }
  const freezes = fs0
    .map((s, i) => [s, fd[i] ?? 0])
    .filter(([s, d]) => !cards.some(([a, b]) => s >= a - 0.3 && s + d <= b + 0.6))
    .flatMap(stillParts)
    .filter(([, d]) => d >= 4)
  const longFreeze = freezes.filter(([, d]) => d >= 6)
  if (longFreeze.length)
    add(
      'FAIL',
      '画面长时间不动',
      longFreeze.map(([s, d]) => `${s.toFixed(1)}s 起 ${d.toFixed(1)}s${stepAt(s)}`).join('，'),
      '括号里是静止开始时所在的步骤：缩短这一步的 pause 或 ms，或删掉这一步'
    )
  else if (freezes.length)
    add(
      'WARN',
      '画面长时间不动',
      freezes.map(([s, d]) => `${s.toFixed(1)}s 起 ${d.toFixed(1)}s${stepAt(s)}`).join('，'),
      '确认这段静止是否必要'
    )
  else add('PASS', '画面长时间不动', '无 4 秒以上的静止')

  // 3. 执行结果
  add(
    report.ok ? 'PASS' : 'FAIL',
    '步骤执行',
    `${report.steps.filter((s) => s.ok).length}/${report.steps.length} 步成功`,
    '先按 run 的输出修好失败的步骤，run 通过后再 render'
  )

  // 4. 字幕
  const short = rj.captions.filter((c) => c.end - c.start < Math.max(1.2, captionLength(c.text) / 9))
  add(
    short.length ? 'FAIL' : 'PASS',
    '字幕停留时长',
    short.length
      ? short.map((c) => `「${c.text}」只显示 ${(c.end - c.start).toFixed(1)}s`).join('；')
      : `${rj.captions.length} 条字幕都能读完（每秒不超过 9 字）`,
    short.length ? '这条字幕显示后很快进入了加速段或下一条字幕：在该步骤后加 pause，或把字幕移到加速段之前的步骤' : ''
  )
  const steps = spec.chapters.flatMap((c) => c.steps)
  const silent = steps.filter((s) => !s.say).length
  if (steps.length && silent / steps.length > 0.5)
    add('WARN', '字幕覆盖', `${silent}/${steps.length} 步没有字幕`, '每个关键动作配一条字幕，说明「做什么、为什么」')
  const missing = (tl.labelChecks ?? []).filter((c) => !c.found)
  add(
    missing.length ? 'FAIL' : 'PASS',
    '字幕引用的界面文字',
    missing.length ? missing.map((m) => `${m.step}「${m.label}」画面中没有`).join('；') : '「」中的文字都出现在画面上',
    missing.length
      ? '「」里只写界面上的原文；run 的 WARN 列出了画面上相近的文字，每步画面上的全部文字在 run-report.json 的 visible 字段'
      : ''
  )

  // 5. AI 回答
  for (const a of tl.answers ?? []) {
    const lack = (a.expect ?? []).filter((w) => !a.answer.includes(w))
    if (!a.answer)
      add(
        'FAIL',
        `回答 ${a.step}`,
        '回答为空',
        '检查模型配置、网络和登录状态'
      )
    else if (a.error)
      add('FAIL', `回答 ${a.step}`, `回答显示错误：${a.answer.slice(0, 80)}`, '检查模型配置、额度或登录状态后重新 run')
    else if (ERROR_MARKERS.test(a.answer.slice(0, 200)))
      add(
        'WARN',
        `回答 ${a.step}`,
        `回答开头出现疑似错误信息：${a.answer.slice(0, 80)}`,
        '打开 answer 文件确认是不是报错；是报错就检查模型配置后重新 run'
      )
    else if (lack.length)
      add(
        'FAIL',
        `回答 ${a.step}`,
        `回答里缺少：${lack.join('、')}`,
        '回答原文在 answer 文件里；重新 run 一次仍缺少时，调整任务文本或 expect'
      )
    else add('PASS', `回答 ${a.step}`, a.answer.replace(/\s+/g, ' ').slice(0, 80))
  }

  // 6. 结构
  for (const ch of spec.chapters)
    if (ch.steps.length > 7)
      add('WARN', '章节长度', `「${ch.title}」有 ${ch.steps.length} 步`, '每章不超过 7 步，过长时拆成两章')
  const speedSegs = rj.segments.filter((s) => s.f > 1)
  const noBadge = speedSegs.filter((s) => !s.badge).length
  add(
    noBadge ? 'FAIL' : 'PASS',
    '加速标注',
    noBadge
      ? `${speedSegs.length} 段加速中有 ${noBadge} 段没有倍速角标`
      : speedSegs.length
        ? `${speedSegs.length} 段加速，均有倍速角标`
        : '没有加速段',
    '这是合成脚本的问题，不是分镜问题：停下，把运行目录报告给用户'
  )

  // 7. 模板
  if (tplName === 'promo' && spec.chapters[0]?.steps.some((s) => s.do === 'openOptions'))
    add(
      'WARN',
      '宣传片开头',
      `第 1 章「${spec.chapters[0].title}」先进入配置页`,
      '宣传片从触发功能的操作开始：开启开关这类准备动作放进第 1 章前一两步并写 "focus": "off"，字幕一句带过；不要让第 1 章围绕配置页展开'
    )
  if (tplName === 'promo') {
    const cardSec = rj.segments.filter((s) => s.kind === 'card').reduce((n, s) => n + s.od, 0)
    // 署名带二维码时片尾会延长，延长的部分不算进上限
    const outroSec = rj.segments.findLast((s) => s.kind === 'card' && s.title === 'end')?.d ?? 0
    const limit = 7 + Math.max(0, outroSec - templateOf(spec).outro.ms / 1000)
    add(
      cardSec > limit + 0.05 ? 'WARN' : 'PASS',
      '片头片尾与卡片',
      `合计 ${cardSec.toFixed(1)} 秒`,
      '宣传片里卡片不超过 7 秒：删掉 card 步骤，说明改写进字幕'
    )
  }
  if (tplName === 'doc-clip') {
    // 首帧亮度范围：纯色画面的最大值与最小值几乎相同
    const st = spawnSync(
      ffmpeg,
      ['-hide_banner', '-i', final, '-frames:v', '1', '-vf', 'signalstats,metadata=print', '-f', 'null', '-'],
      { encoding: 'utf8' }
    ).stderr
    const ymin = Number(/lavfi\.signalstats\.YMIN=(\d+)/.exec(st)?.[1] ?? 0)
    const ymax = Number(/lavfi\.signalstats\.YMAX=(\d+)/.exec(st)?.[1] ?? 0)
    add(
      ymax - ymin < 16 ? 'FAIL' : 'PASS',
      '首帧',
      `亮度范围 ${ymin}–${ymax}`,
      'doc-clip 的第一帧要有产品画面：第一步打开要演示的页面，不要以 card 或空白页开头'
    )
  }
  if (rj.zooms?.length) add('PASS', '推近', rj.zooms.map((z) => `${z.step}（${z.kind}）`).join('、'))
  for (const d of rj.zoomDropped ?? [])
    add(
      'WARN',
      '推近',
      `${d.step} 写了 focus: "zoom"，但没有推近：${d.reason}`,
      '不需要特写时改成 "focus": "off"；需要强调又推近不了时改用 "focus": "spotlight"'
    )

  const drawn = (rj.marks ?? []).filter((m) => !m.dropped)
  if (drawn.length)
    add(
      'PASS',
      '标注',
      drawn.map((m) => `${m.step}（${m.kind}${m.asked ? `，分镜写的是 ${m.asked}：${m.note}` : ''}）`).join('、')
    )
  for (const m of (rj.marks ?? []).filter((m) => m.dropped))
    add(
      'WARN',
      '标注',
      `${m.step} 写了 mark: "${m.kind}"，但没有画出来：${m.dropped}`,
      '把 mark 移到定位到这个目标的 click、hover 或 type 步骤上，或者删掉这个 mark'
    )
  // 封面：render 按风格生成；标题放不下时 render 已打印 WARN
  for (const c of rj.covers ?? []) {
    if (!fs.existsSync(path.join(runDir, c.file)))
      add('FAIL', '封面', `缺少 ${c.file}`, '重新执行 render；仍然缺少时把 render 的输出原样报告给用户')
    else if (c.warn)
      add(
        'WARN',
        '封面',
        c.warn,
        c.warn.includes('截图')
          ? '对运行目录重新执行 render，加 --cover-step <有截图的步骤 id>（截图在运行目录的 shots/ 下），再执行 qa'
          : '对运行目录重新执行 render，加 --cover-title "<16 字以内的短标题>"，再执行 qa'
      )
  }
  if ((rj.covers ?? []).length && !items.some((i) => i.name === '封面'))
    add('PASS', '封面', rj.covers.map((c) => `${c.file}（${c.w}×${c.h}）`).join('、'))

  // 8. 凭证：运行目录（含 render/）的文字文件里不能有凭证文件的值、模型 apiKey，也不能有 JWT、Bearer token 和未替换的 URL 鉴权参数
  registerKnownSecrets()
  const leaks = findLeaks(runDir)
  add(
    leaks.length ? 'FAIL' : 'PASS',
    '凭证',
    leaks.length ? `出现在 ${leaks.map((l) => `${l.file}（${l.what}）`).join('、')}` : '产物的文字文件里没有凭证',
    '不要交付或上传这份成片，也不要打开这些文件：停下，把这一行原样报告给用户'
  )

  // 9. 人工审核：画面上是否出现明文密码、token 由用户看片确认，这里列出要看的时间段
  const fmt = (t) => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`
  const secretSteps = (tl.events ?? []).filter((e) => e.type === 'secret')
  const spans = secretSteps.map((e) => {
    const s = (rj.steps ?? []).find((x) => x.id === e.step)
    return s
      ? `${fmt(s.start ?? s.end)}–${fmt(s.end)}（${e.step}，输入 ${e.ref}）`
      : `${e.step}（输入 ${e.ref}，成片里没有这一步）`
  })
  const firstSecret = (rj.steps ?? []).find((x) => secretSteps.some((e) => e.step === x.id))
  const after = firstSecret
    ? `；从 ${fmt(firstSecret.start ?? firstSecret.end)} 到片尾，确认地址栏、页面上没有 token、ticket 这类登录参数`
    : ''
  if (spans.length || spec.setup?.login)
    add(
      'WARN',
      '人工审核',
      [
        spans.length && `输入凭证的时间段：${spans.join('、')}。确认密码框只显示圆点${after}`,
        spec.setup?.login && `录制前用 ${spec.setup.login} 凭证登录过，确认开头的画面里没有登录页和密码`
      ]
        .filter(Boolean)
        .join('；'),
      '交付时把这一行原样转告用户，由用户看片确认；执行模型不要自己判断画面是否安全'
    )

  const fails = items.filter((i) => i.level === 'FAIL')
  const md = [
    `# 质检：${spec.title}`,
    '',
    `结论：${fails.length ? `不通过（${fails.length} 项 FAIL）` : '通过'}`,
    '',
    ...items.map((i) => `- ${i.level} ${i.name}：${i.detail}${i.fix ? `。建议：${i.fix}` : ''}`),
    '',
    '字幕说到的画面内容（例如「README 开头」「结果列表」）是否真的出现，按 run-report.json 每步的 visible 字段核对。另外打开 contact.jpg（每步结束前的画面，顺序见运行目录的 contact.md）检查遮挡、弹窗、白屏和翻译条这类整体画面问题；图里的小字不可靠，界面文字以 visible 为准。需要单独看某一步的成片画面时，打开运行目录 `render/sheet/01.jpg` 这类单帧图片（编号对应 contact.md 的序号）；不要为了查看画面另跑 ffmpeg 抽帧。'
  ]
  fs.writeFileSync(path.join(runDir, 'qa.md'), md.join('\n') + '\n')
  fs.writeFileSync(path.join(runDir, 'qa.json'), JSON.stringify({ ok: !fails.length, items }, null, 2))
  console.log(md.join('\n'))
  return fails.length ? 1 : 0
}
