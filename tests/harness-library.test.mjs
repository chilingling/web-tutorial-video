import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { Library, parseExperience } from '../harness/lib/library.mjs'

const base = { 'SKILL.md': '一\n', 'references/craft.md': '字幕\n' }
const adopted = { 'SKILL.md': '一\n二\n', 'references/craft.md': '字幕\n' }
const reply = `<edits>
component: SKILL.md
candidates: inv1
change: 第 4 步加了 --until 的停止条件
observed: inv1 的 --until 从 9 次降到 3 次
verdict: helped
</edits>

<experience>
cue: 执行器反复用 --until 探测同一个入口
lesson: 在 SKILL.md 第 4 步写明每个入口探测一次后就写下一步
evidence: SKILL.md 一行，inv1 与 base 的探测次数对比
confidence: medium，只有一次执行
</experience>`

test('parseExperience 读出 edits 和 experience 各字段；NO_ENTRY 时 experience 为空', () => {
  const r = parseExperience(reply)
  assert.match(r.edits, /verdict: helped/)
  assert.equal(r.experience.cue, '执行器反复用 --until 探测同一个入口')
  assert.equal(r.experience.confidence, 'medium，只有一次执行')
  assert.equal(parseExperience('<edits>\n…\n</edits>\nNO_ENTRY').experience, null)
})

test('add 写出改动文件、补丁和 EXPERIENCE.md，INDEX.md 列出条目和 cue', () => {
  const lib = new Library(fs.mkdtempSync(path.join(os.tmpdir(), 'lib-')), 'web')
  const { experience, edits } = parseExperience(reply)
  const dir = lib.add('t1-wiki', { base, adopted, label: 'compose1', why: '交付完整', edits, experience, baseCommit: 'abc123' })
  assert.equal(fs.readFileSync(path.join(dir, 'harness/SKILL.md'), 'utf8'), '一\n二\n')
  assert.ok(!fs.existsSync(path.join(dir, 'harness/references/craft.md')), '没改的文件不存')
  assert.match(fs.readFileSync(path.join(dir, 'PATCH.diff'), 'utf8'), /^\+二$/m)
  const exp = fs.readFileSync(path.join(dir, 'EXPERIENCE.md'), 'utf8')
  assert.match(exp, /abc123/)
  assert.match(exp, /lesson/)
  const index = fs.readFileSync(lib.index, 'utf8')
  assert.match(index, /harnesses\/t1-wiki\//)
  assert.match(index, /执行器反复用 --until 探测同一个入口/)
})

test('没有经验条目时 add 不写入，库保持为空', () => {
  const lib = new Library(fs.mkdtempSync(path.join(os.tmpdir(), 'lib-')), 'web')
  assert.equal(lib.add('t1', { base, adopted, label: 'x', experience: null }), null)
  assert.deepEqual(lib.entries(), [])
  assert.equal(lib.contextDir(), null)
})
