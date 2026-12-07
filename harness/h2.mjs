#!/usr/bin/env node
// harness 迭代的命令行。方法和目录说明见 harness/README.md。
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { loadConfig } from './lib/config.mjs'
import { Library } from './lib/library.mjs'
import { REPO, TaskRun, baseCommit, renderSummary } from './lib/pipeline.mjs'

const HERE = path.dirname(fileURLToPath(import.meta.url))
// 运行目录必须在仓库之外：Claude Code 会从工作目录逐级向上读取 CLAUDE.md，
// 放在仓库里时执行器和编辑会话都会读到本仓库的开发说明
const RUNS = path.resolve(process.env.H2_RUNS_DIR ?? path.join(os.homedir(), '.cache/web-tutorial-video/harness-runs'))
const HELP = `用法：
  node harness/h2.mjs run --tasks <id,id…|all> [--k 2] [--tag <名字>] [--config <文件>] [--library <目录>]
        按顺序处理任务：每个任务 base×k → INV×k、DOM×k → compose×k → 选择 → 反思并写入改进库
  node harness/h2.mjs report --tag <名字>          汇总一次运行里各任务的 summary.md
  node harness/h2.mjs demo                         用假 claude 跑一遍 t1（k=2），不需要模型凭证

  --config 默认 harness/config.local.json（从 config.example.json 复制）；--library 默认 harness/library；
  运行目录在 $H2_RUNS_DIR/<tag>/<任务>/（默认 ~/.cache/web-tutorial-video/harness-runs），必须在仓库之外；
  同一个 tag 重跑时跳过已完成的执行和阶段。汇总另存一份到 harness/reports/<tag>.md。`

function arg(name, fallback) {
  const i = process.argv.indexOf(name)
  return i < 0 ? fallback : process.argv[i + 1]
}

const tasks = JSON.parse(fs.readFileSync(path.join(HERE, 'tasks/tasks.json'), 'utf8'))

async function runStream({ ids, k, tag, cfg, libraryRoot }) {
  const library = new Library(libraryRoot, 'web')
  const runRoot = path.join(RUNS, tag)
  fs.mkdirSync(runRoot, { recursive: true })
  const log = (line) => {
    console.log(line)
    fs.appendFileSync(path.join(runRoot, 'h2.log'), `${new Date().toISOString()} ${line}\n`)
  }
  const needsApp = ids.some((id) => tasks.find((t) => t.id === id)?.app)
  const app = needsApp ? await (await import('./tasks/_app/server.mjs')).startApp(Number(arg('--app-port', 0))) : null
  if (app) log(`演示应用：${app.url}`)
  const commit = await baseCommit()
  const results = []
  try {
    for (const id of ids) {
      if (!tasks.some((t) => t.id === id)) throw new Error(`没有任务 ${id}，可选：${tasks.map((t) => t.id).join('、')}`)
      const runDir = path.join(runRoot, id)
      // 重跑一个没完成的任务时，先删掉它自己在库里的旧条目，免得读到自己
      if (!fs.existsSync(path.join(runDir, 'summary.json'))) library.forget(id)
      const run = new TaskRun({
        task: id,
        taskDir: path.join(HERE, 'tasks', id),
        runDir,
        k,
        cfg,
        library,
        baseSkillDir: path.join(REPO, 'skills/web-tutorial-video'),
        nodeModules: path.join(REPO, 'node_modules'),
        appUrl: app?.url,
        log
      })
      run.baseCommitId = commit
      const summary = await run.run()
      log(`任务 ${id} 完成：选中 ${summary.selected}，${summary.libraryEntry ? `写入 ${summary.libraryEntry}` : '没有写入改进库'}`)
      results.push(summary)
    }
  } finally {
    app?.close()
  }
  const report = results.map(renderSummary).join('\n')
  fs.writeFileSync(path.join(runRoot, 'report.md'), report)
  if (tag !== 'demo') {
    fs.mkdirSync(path.join(HERE, 'reports'), { recursive: true })
    fs.writeFileSync(path.join(HERE, 'reports', `${tag}.md`), report)
  }
  log(`汇总：${path.join(runRoot, 'report.md')}`)
}

const cmd = process.argv[2]
if (cmd === 'run') {
  const sel = arg('--tasks')
  if (!sel) {
    console.log(HELP)
    process.exit(2)
  }
  const ids = sel === 'all' ? tasks.map((t) => t.id) : sel.split(',')
  const cfg = loadConfig(arg('--config', path.join(HERE, 'config.local.json')))
  await runStream({
    ids,
    k: Number(arg('--k', 2)),
    tag: arg('--tag', new Date().toISOString().slice(0, 10)),
    cfg,
    libraryRoot: path.resolve(arg('--library', path.join(HERE, 'library')))
  })
} else if (cmd === 'demo') {
  const cfg = loadConfig(null)
  cfg.claude = path.join(HERE, 'demo/fake-claude.mjs')
  const tag = 'demo'
  fs.rmSync(path.join(RUNS, tag), { recursive: true, force: true })
  await runStream({ ids: ['t1-wiki-lookup'], k: 2, tag, cfg, libraryRoot: path.join(RUNS, tag, 'library') })
} else if (cmd === 'report') {
  const root = path.join(RUNS, arg('--tag', ''))
  const parts = fs.existsSync(root)
    ? fs.readdirSync(root).filter((d) => fs.existsSync(path.join(root, d, 'summary.md'))).map((d) => fs.readFileSync(path.join(root, d, 'summary.md'), 'utf8'))
    : []
  console.log(parts.join('\n') || `${root} 下还没有完成的任务`)
} else console.log(HELP)
