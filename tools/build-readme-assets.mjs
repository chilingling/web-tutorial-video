#!/usr/bin/env node
// 生成 README 用的演示素材：用演示应用「示例笔记」录一条教程，按四种风格分别合成，
// 输出 docs/assets/ 下的 GIF、示例 MP4 和风格对比图。需要 ffmpeg 和 Playwright Chromium。
// 用法：node tools/build-readme-assets.mjs [工作目录，默认 tmp/readme-assets]
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { startApp } from '../harness/tasks/_app/server.mjs'

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const TV = path.join(REPO, 'skills/web-tutorial-video/scripts/tv.mjs')
const OUT = path.join(REPO, 'docs/assets')
const WORK = path.resolve(process.argv[2] ?? path.join(REPO, 'tmp/readme-assets'))
const STYLES = ['studio', 'anime', 'notebook', 'pixel']

function sh(cmd, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { stdio: 'inherit', cwd: WORK })
    child.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`${cmd} ${args.join(' ')} 退出码 ${code}`))))
  })
}

const spec = (url) => ({
  id: 'demo-notes',
  productName: '示例笔记',
  title: '示例笔记快速上手',
  subtitle: '打开就能用 · 无需登录',
  chapters: [
    {
      title: '新建一条笔记',
      steps: [
        { do: 'open', url, say: '打开「全部笔记」页面' },
        { do: 'click', target: { role: 'button', name: '新建笔记' }, say: '点右上角的「新建笔记」' },
        { do: 'type', target: { placeholder: '给笔记起个名字' }, text: '本周计划', say: '填写标题' },
        { do: 'type', target: { placeholder: '写点什么……' }, text: '整理发布清单，周五前提交评审', say: '写下正文' },
        { do: 'click', target: { role: 'button', name: '保存笔记' }, say: '点「保存笔记」' },
        { do: 'pause', ms: 1600, say: '新笔记出现在列表最上面' }
      ]
    },
    {
      title: '搜索笔记',
      steps: [
        { do: 'type', target: { placeholder: '搜索笔记' }, text: '计划', enter: true, say: '在搜索框输入关键词，按回车' },
        { do: 'wait', text: '找到 1 条笔记', timeout: 10000 },
        { do: 'pause', ms: 1600, say: '搜索结果只剩下匹配的笔记' }
      ]
    },
    {
      title: '开启深色外观',
      steps: [
        { do: 'click', target: { role: 'link', name: '设置' }, say: '打开顶部的「设置」' },
        { do: 'click', target: { role: 'switch', name: '深色外观' }, mark: 'circle', say: '打开「深色外观」开关' },
        { do: 'pause', ms: 1800, say: '页面立即换成深色，不用刷新' }
      ]
    }
  ],
  end: { title: '上手完成', lines: ['下一步：给笔记加上标签分类'] }
})

fs.mkdirSync(WORK, { recursive: true })
fs.mkdirSync(OUT, { recursive: true })
const app = await startApp(4173)
try {
  fs.writeFileSync(path.join(WORK, 'demo-notes.json'), JSON.stringify(spec(app.url), null, 2))
  const run = path.join(WORK, 'run')
  await sh(process.execPath, [TV, 'run', 'demo-notes.json', '--out', run])
  for (const style of STYLES) {
    await sh(process.execPath, [TV, 'render', run, '--style', style, '--resolution', '1080', '--crf', '26'])
    await sh(process.execPath, [TV, 'qa', run])
    fs.copyFileSync(path.join(run, 'final.mp4'), path.join(WORK, `${style}.mp4`))
    fs.copyFileSync(path.join(run, 'cover.jpg'), path.join(WORK, `${style}-cover.jpg`))
  }
} finally {
  app.close()
}

// 示例 MP4：studio 风格完整成片（1080p）
fs.copyFileSync(path.join(WORK, 'studio.mp4'), path.join(OUT, 'demo-tutorial.mp4'))
fs.copyFileSync(path.join(WORK, 'pixel.mp4'), path.join(OUT, 'demo-pixel.mp4'))

// GIF：studio 成片从片头之后截 16 秒，960 px 宽、10 fps，调色板优化
const chapters = fs.readFileSync(path.join(WORK, 'run/chapters.txt'), 'utf8').trim().split('\n')
const start = chapters[0].split(' ')[0]
await sh('ffmpeg', [
  '-hide_banner', '-loglevel', 'error', '-y', '-ss', start, '-t', '16', '-i', path.join(WORK, 'studio.mp4'),
  '-filter_complex', 'fps=10,scale=960:-2:flags=lanczos,split[a][b];[a]palettegen=max_colors=128:stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle',
  '-loop', '0', path.join(OUT, 'demo.gif')
])

// 风格对比图：四种风格的封面拼成 2×2，每格 800 px 宽
await sh('ffmpeg', [
  '-hide_banner', '-loglevel', 'error', '-y',
  ...STYLES.flatMap((s) => ['-i', path.join(WORK, `${s}-cover.jpg`)]),
  '-filter_complex', STYLES.map((_, i) => `[${i}:v]scale=800:-2[v${i}]`).join(';') + ';[v0][v1][v2][v3]xstack=inputs=4:layout=0_0|w0_0|0_h0|w0_h0:fill=white[out]',
  '-map', '[out]', '-q:v', '4', path.join(OUT, 'styles.jpg')
])
for (const f of fs.readdirSync(OUT)) console.log(`${f}  ${(fs.statSync(path.join(OUT, f)).size / 1e6).toFixed(2)} MB`)
