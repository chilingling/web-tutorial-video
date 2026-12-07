import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const SKILL = path.join(REPO, 'skills/web-tutorial-video')
const TV = path.join(SKILL, 'scripts/tv.mjs')

function tv(...args) {
  // 隔离用户配置目录：check 不应依赖 ~/.tutorial-video 里的任何东西
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'tv-home-'))
  return spawnSync(process.execPath, [TV, ...args], { encoding: 'utf8', env: { ...process.env, TV_HOME: home } })
}

const examples = fs
  .readdirSync(path.join(SKILL, 'products'))
  .flatMap((p) => {
    const dir = path.join(SKILL, 'products', p, 'examples')
    return fs.existsSync(dir) ? fs.readdirSync(dir).map((f) => path.join(dir, f)) : []
  })

for (const file of examples) {
  test(`示例分镜 ${path.relative(SKILL, file)} 通过 check`, () => {
    const r = tv('check', file)
    assert.equal(r.status, 0, r.stdout + r.stderr)
    assert.match(r.stdout, /分镜校验通过/)
  })
}

test('type 同时写 text 和格式错误的 secret 时 check 报错，并给出凭证引用的写法', () => {
  const spec = JSON.parse(fs.readFileSync(examples[0], 'utf8'))
  spec.chapters[0].steps.push({ do: 'type', target: { placeholder: '密码' }, text: 'x', secret: 'site' })
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'spec-')), 'bad.json')
  fs.writeFileSync(file, JSON.stringify(spec))
  const r = tv('check', file)
  assert.notEqual(r.status, 0)
  assert.match(r.stdout, /分镜有 \d+ 处错误/)
  assert.match(r.stdout, /"secret": "[a-z]+\.password"/)
})

test('章节标题超过 16 字时 check 报错', () => {
  const spec = JSON.parse(fs.readFileSync(examples[0], 'utf8'))
  spec.chapters[0].title = '这是一个明显超过十六个字上限的章节标题文字'
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'spec-')), 'long.json')
  fs.writeFileSync(file, JSON.stringify(spec))
  const r = tv('check', file)
  assert.notEqual(r.status, 0)
  assert.match(r.stdout, /16/)
})
