import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { loadConfig } from '../harness/lib/config.mjs'
import { Library } from '../harness/lib/library.mjs'
import { REPO, TaskRun } from '../harness/lib/pipeline.mjs'

test('并行递归一个任务（k=2，假 claude）：执行、编辑、组合、盲选、反思并写入改进库', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'h2-pipe-'))
  const cfg = loadConfig(null)
  cfg.claude = path.join(REPO, 'harness/demo/fake-claude.mjs')
  const library = new Library(path.join(tmp, 'library'), 'web')
  const run = new TaskRun({
    task: 't1-wiki-lookup',
    taskDir: path.join(REPO, 'harness/tasks/t1-wiki-lookup'),
    runDir: path.join(tmp, 'run'),
    k: 2,
    cfg,
    library,
    baseSkillDir: path.join(REPO, 'skills/web-tutorial-video'),
    nodeModules: path.join(REPO, 'node_modules'),
    log: () => {}
  })
  const summary = await run.run()

  // 2 次基准 + 4 个候选 + 2 个组合，每个都执行了一次
  assert.deepEqual(summary.rollouts.map((r) => r.label).sort(), ['base1', 'base2', 'compose1', 'compose2', 'dom1', 'dom2', 'inv1', 'inv2'])
  // 假编辑器的改动让探测次数从 3 次降到 1 次：执行之间的行为差异进入了汇总
  const until = Object.fromEntries(summary.rollouts.map((r) => [r.label, r.runCounts.until]))
  assert.equal(until.base1, 3)
  assert.equal(until.inv1, 1)

  // 选择者看到的候选是匿名的：文件名不含标签
  const sel = JSON.parse(fs.readFileSync(path.join(tmp, 'run/stages/select/selection.json'), 'utf8'))
  const files = fs.readdirSync(path.join(tmp, 'run/stages/select/context/candidates'))
  assert.equal(files.length, 8)
  assert.ok(files.every((f) => /^c[a-h]\.md$/.test(f)), files.join(','))
  assert.equal(summary.selected, sel.label)

  // 改进库条目：改动文件、补丁、经验
  assert.deepEqual(library.entries(), ['t1-wiki-lookup'])
  const entry = library.entryDir('t1-wiki-lookup')
  assert.match(fs.readFileSync(path.join(entry, 'EXPERIENCE.md'), 'utf8'), /cue/)

  // 同一个运行目录再跑一次时直接读结果，不重复执行
  const again = await run.run()
  assert.deepEqual(again, summary)
})
