// 环境检查：逐项输出 PASS / FAIL 和修复命令。
import fs from 'node:fs'
import { spawnSync } from 'node:child_process'
import { STAGE, platform as desk, supported as deskSupported } from './desktop.mjs'
import { REPO, ffmpegPaths, loadCredentials, loadPlaywright, playwrightCli, profileDir, tvCmd } from './env.mjs'
import { SECRET_REF } from './secrets.mjs'
import { productOf } from './product.mjs'

/** product：还没有分镜时按哪个产品检查（doctor --product）；有分镜时用分镜的 product */
export async function doctor(spec, product) {
  const prod = productOf(spec ?? { product })
  const rows = []
  const add = (ok, name, detail, fix = '') => rows.push({ ok, name, detail, fix })

  const major = Number(process.versions.node.split('.')[0])
  add(major >= 20, 'Node.js', process.versions.node, '需要 Node.js 20 或更高版本')
  add(true, '工作目录', REPO)

  const { ffmpeg, ffprobe } = ffmpegPaths()
  if (!ffmpeg) add(false, 'ffmpeg', '未找到', '安装 ffmpeg 并加入 PATH，或设置 TV_FFMPEG=<ffmpeg 完整路径>')
  else if (!fs.existsSync(ffmpeg) && process.env.TV_FFMPEG)
    add(false, 'ffmpeg', ffmpeg, 'TV_FFMPEG 指向的文件不存在，改成 ffmpeg 可执行文件的完整路径')
  else {
    const enc = spawnSync(ffmpeg, ['-hide_banner', '-encoders'], { encoding: 'utf8' }).stdout ?? ''
    add(
      enc.includes('libx264'),
      'ffmpeg',
      ffmpeg,
      '这个 ffmpeg 不含 libx264 编码器，换一个完整版构建（Windows 可用 gyan.dev 的 full 版）'
    )
    const filters = spawnSync(ffmpeg, ['-hide_banner', '-filters'], { encoding: 'utf8' }).stdout ?? ''
    // 推近镜头用 perspective 滤镜；缺少时成片照常生成，只是没有推近
    const zoom = /\sperspective\s/.test(filters)
    add(true, 'ffmpeg perspective 滤镜', zoom ? '可用' : '缺少：成片不做推近，其余不受影响')
  }
  add(!!ffprobe, 'ffprobe', ffprobe ?? '未找到', 'ffprobe 与 ffmpeg 放在同一目录，或设置 TV_FFPROBE')

  const desktop = spec?.setup.capture === 'desktop'
  try {
    const { chromium } = loadPlaywright()
    const exe = chromium.executablePath()
    if (!desktop)
      add(
        fs.existsSync(exe),
        'Playwright Chromium',
        exe,
        `运行：node "${playwrightCli()}" install chromium`
      )
  } catch (e) {
    add(false, 'Playwright', e.message, '在 skill 目录运行：npm install')
  }
  if (desktop) {
    if (!deskSupported)
      add(false, '桌面录制', process.platform, '"capture": "desktop" 只支持 macOS 和 Windows。停下告诉用户，等用户决定')
    else {
      await desk.doctorRows(add, { ffmpeg, stage: STAGE, spec, extensionDir: prod.extensionDirFor(spec) })
    }
  }

  if (spec?.setup.profile) {
    const dir = profileDir(spec.setup.profile)
    add(
      fs.existsSync(dir),
      `已登录配置 "${spec.setup.profile}"`,
      dir,
      `请用户运行 ${tvCmd('login', '<分镜>')}，在打开的浏览器里登录`
    )
  }

  // 产品相关的检查
  prod.doctor(spec, add, rows)

  const fontDirs = {
    win32: ['C:/Windows/Fonts/msyh.ttc'],
    darwin: ['/System/Library/Fonts/PingFang.ttc', '/System/Library/AssetsV2']
  }
  const fonts = fontDirs[process.platform] ?? ['/usr/share/fonts']
  add(
    fonts.some((f) => fs.existsSync(f)),
    '中文字体',
    fonts.join(' 或 '),
    '安装微软雅黑或思源黑体，否则字幕会显示方框'
  )

  // 凭证只检查分镜用到的引用名是否配置了，不输出值
  const refs = [
    ...new Set(
      (spec?.chapters ?? [])
        .flatMap((c) => c.steps)
        .map((st) => st.secret)
        .filter(Boolean)
    )
  ]
  if (spec?.setup.login) refs.push(`${spec.setup.login}.account`, `${spec.setup.login}.password`)
  if (refs.length) {
    const c = loadCredentials()
    const missing = c.ok
      ? refs.filter((r) => {
          const [, name, field] = SECRET_REF.exec(r) ?? []
          return !(typeof c.data[name]?.[field] === 'string' && c.data[name][field])
        })
      : refs
    add(
      c.ok && !missing.length,
      '凭证',
      c.ok
        ? missing.length
          ? `${c.file} 里缺少 ${missing.join('、')}`
          : `${c.file} 里有 ${refs.join('、')}`
        : c.error,
      `请用户在 ${c.file} 里配置这些凭证（格式见 references/storyboard.md §凭证）。不要自己创建、读取或查找这个文件`
    )
  }
  for (const r of rows)
    console.log(
      `${r.info ? 'INFO' : r.ok ? 'PASS' : 'FAIL'} ${r.name}：${r.detail}${r.ok || !r.fix ? '' : `\n     修复：${r.fix}`}`
    )
  const bad = rows.filter((r) => !r.ok).length
  console.log(bad ? `${bad} 项未通过，修复后重新运行 doctor。` : '环境检查通过。')
  return bad ? 1 : 0
}
