import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { diffTrees, materialize, readTree, unifiedDiff, writeTree } from '../harness/lib/tree.mjs'

function tmpSkill() {
  const dir = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'h2-')), 'web-tutorial-video')
  const files = {
    'SKILL.md': '---\nname: web-tutorial-video\ndescription: d\n---\n\n正文\n',
    'references/craft.md': '# 字幕\n',
    'products/web/knowledge.md': '# 产品\n',
    'products/web/examples/a.json': '{}\n',
    'scripts/tv.mjs': 'console.log(1)\n',
    'brand/fonts/x.woff2': 'BINARY',
    'package.json': '{}\n'
  }
  for (const [rel, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true })
    fs.writeFileSync(path.join(dir, rel), text)
  }
  fs.mkdirSync(path.join(dir, 'node_modules/x'), { recursive: true })
  fs.writeFileSync(path.join(dir, 'node_modules/x/index.js'), '')
  return dir
}

test('readTree 只读可编辑范围内的文本文件', () => {
  const tree = readTree(tmpSkill())
  assert.deepEqual(Object.keys(tree).sort(), [
    'SKILL.md',
    'products/web/examples/a.json',
    'products/web/knowledge.md',
    'references/craft.md',
    'scripts/tv.mjs'
  ])
})

test('diffTrees 区分新增、删除和修改的文件', () => {
  const base = { 'SKILL.md': 'a', 'references/x.md': 'x', 'references/y.md': 'y' }
  const next = { 'SKILL.md': 'b', 'references/x.md': 'x', 'references/z.md': 'z' }
  assert.deepEqual(diffTrees(base, next), {
    added: ['references/z.md'],
    removed: ['references/y.md'],
    modified: ['SKILL.md']
  })
})

test('materialize 复制完整的 skill 目录，再用树覆盖可编辑文件，并删掉树里没有的文件', () => {
  const base = tmpSkill()
  const tree = readTree(base)
  tree['SKILL.md'] = tree['SKILL.md'].replace('正文', '新正文')
  tree['references/new.md'] = '# 新\n'
  delete tree['references/craft.md']
  const out = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'h2-out-')), 'web-tutorial-video')
  materialize(base, tree, out)
  assert.match(fs.readFileSync(path.join(out, 'SKILL.md'), 'utf8'), /新正文/)
  assert.ok(fs.existsSync(path.join(out, 'references/new.md')))
  assert.ok(!fs.existsSync(path.join(out, 'references/craft.md')))
  // 不可编辑的文件原样带上，node_modules 不复制
  assert.equal(fs.readFileSync(path.join(out, 'brand/fonts/x.woff2'), 'utf8'), 'BINARY')
  assert.ok(!fs.existsSync(path.join(out, 'node_modules/x')))
})

test('writeTree 写出的目录用 readTree 读回内容不变', () => {
  const tree = { 'SKILL.md': 's\n', 'references/a.md': 'a\n' }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'h2-w-'))
  writeTree(tree, dir)
  assert.deepEqual(readTree(dir), tree)
})

test('unifiedDiff 输出带文件名的统一格式差异', () => {
  const patch = unifiedDiff({ 'SKILL.md': '一\n二\n' }, { 'SKILL.md': '一\n三\n', 'references/n.md': '新\n' })
  assert.match(patch, /^--- a\/SKILL\.md$/m)
  assert.match(patch, /^-二$/m)
  assert.match(patch, /^\+三$/m)
  assert.match(patch, /^\+\+\+ b\/references\/n\.md$/m)
})

test('validateTree：仓库里的 skill 通过；改坏脚本语法或删掉被引用的文件时报出原因', async () => {
  const { validateTree } = await import('../harness/lib/validate.mjs')
  const repo = path.resolve(import.meta.dirname, '..')
  const baseSkillDir = path.join(repo, 'skills/web-tutorial-video')
  const nodeModules = path.join(repo, 'node_modules')
  const baseTree = readTree(baseSkillDir)
  assert.deepEqual(await validateTree({ baseTree, tree: baseTree, baseSkillDir, nodeModules }), [])
  const broken = { ...baseTree, 'scripts/lib/motion.mjs': baseTree['scripts/lib/motion.mjs'] + '\nconst = 1\n' }
  delete broken['references/windows.md']
  const problems = await validateTree({ baseTree, tree: broken, baseSkillDir, nodeModules })
  assert.ok(problems.some((p) => p.includes('motion.mjs') && p.includes('node --check')), problems.join('\n'))
  assert.ok(problems.some((p) => p.includes('references/windows.md')), problems.join('\n'))
})
