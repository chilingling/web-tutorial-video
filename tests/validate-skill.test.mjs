import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { validateSkill } from '../tools/validate-skill.mjs'

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

/** 在临时目录里按 { 相对路径: 内容 } 建一个 skill，返回 skill 目录 */
function makeSkill(dirName, files) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'skill-'))
  const dir = path.join(root, dirName)
  for (const [rel, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true })
    fs.writeFileSync(path.join(dir, rel), text)
  }
  return dir
}

const skillMd = (front, body = '# 标题\n') => `---\n${front}\n---\n\n${body}`

test('仓库里的 web-tutorial-video skill 没有问题', async () => {
  assert.deepEqual(await validateSkill(path.join(REPO, 'skills/web-tutorial-video')), [])
})

test('name 与目录名不一致时报告', async () => {
  const dir = makeSkill('my-skill', { 'SKILL.md': skillMd('name: other-skill\ndescription: 做一件事。') })
  const problems = await validateSkill(dir)
  assert.equal(problems.length, 1)
  assert.match(problems[0], /name/)
  assert.match(problems[0], /my-skill/)
})

test('name 含大写或连续连字符时报告', async () => {
  for (const name of ['My-Skill', 'my--skill', '-my-skill']) {
    const dir = makeSkill(name, { 'SKILL.md': skillMd(`name: ${name}\ndescription: 做一件事。`) })
    assert.ok((await validateSkill(dir)).some((p) => /name/.test(p)), name)
  }
})

test('缺少 description 或超过 1024 字时报告', async () => {
  const missing = makeSkill('a-skill', { 'SKILL.md': skillMd('name: a-skill') })
  assert.ok((await validateSkill(missing)).some((p) => /description/.test(p)))
  const long = makeSkill('a-skill', { 'SKILL.md': skillMd(`name: a-skill\ndescription: ${'字'.repeat(1025)}`) })
  assert.ok((await validateSkill(long)).some((p) => /description/.test(p) && /1024/.test(p)))
})

test('SKILL.md 和 references 里链接到不存在的文件时报告', async () => {
  const dir = makeSkill('a-skill', {
    'SKILL.md': skillMd('name: a-skill\ndescription: 做一件事。', '读 [格式](references/format.md) 和 `references/missing.md`。\n'),
    'references/format.md': '见 [示例](../examples/none.json)。\n'
  })
  const problems = await validateSkill(dir)
  assert.ok(problems.some((p) => p.includes('references/missing.md')), problems.join('\n'))
  assert.ok(problems.some((p) => p.includes('examples/none.json')), problems.join('\n'))
  assert.equal(problems.length, 2, problems.join('\n'))
})
