// harness 树：skill 目录里执行器会读到、编辑器可以改的文本文件，表示为 { 相对路径: 内容 }。
// 候选 harness 之间的差异就是这些文件的差异；字体、依赖等不可编辑的文件在物化时从基准 skill 目录复制。
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

/** 可编辑范围：与论文的组件对应关系见 harness/README.md §组件 */
const EDITABLE = [/^SKILL\.md$/, /^references\/.+\.md$/, /^products\/[^/]+\/.+\.(md|json|mjs)$/, /^scripts\/.+\.(mjs|cs|ps1)$/]
const SKIP_DIRS = new Set(['node_modules', '.git'])

export const isEditable = (rel) => EDITABLE.some((re) => re.test(rel))

function walk(dir, root = dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP_DIRS.has(e.name) || e.name === '.DS_Store') continue
    const p = path.join(dir, e.name)
    if (e.isDirectory()) walk(p, root, out)
    else if (e.isFile()) out.push(path.relative(root, p).split(path.sep).join('/'))
  }
  return out
}

export function readTree(dir) {
  const tree = {}
  for (const rel of walk(dir).sort()) if (isEditable(rel)) tree[rel] = fs.readFileSync(path.join(dir, rel), 'utf8')
  return tree
}

export function writeTree(tree, dir) {
  for (const [rel, text] of Object.entries(tree)) {
    const p = path.join(dir, rel)
    fs.mkdirSync(path.dirname(p), { recursive: true })
    fs.writeFileSync(p, text)
  }
}

export function diffTrees(base, next) {
  const added = Object.keys(next).filter((k) => !(k in base)).sort()
  const removed = Object.keys(base).filter((k) => !(k in next)).sort()
  const modified = Object.keys(next).filter((k) => k in base && base[k] !== next[k]).sort()
  return { added, removed, modified }
}

export const isUnchanged = (base, next) => {
  const d = diffTrees(base, next)
  return !d.added.length && !d.removed.length && !d.modified.length
}

/** 只含变化部分的树：新增和修改的文件，删除的文件另列 */
export function changedFiles(base, next) {
  const d = diffTrees(base, next)
  return { files: Object.fromEntries([...d.added, ...d.modified].map((k) => [k, next[k]])), removed: d.removed }
}

/**
 * 在 out 生成可运行的 skill 目录：复制 baseDir 的全部文件（node_modules 除外），
 * 再删掉 baseDir 里可编辑、但 tree 里没有的文件，最后写入 tree
 */
export function materialize(baseDir, tree, out) {
  fs.rmSync(out, { recursive: true, force: true })
  fs.cpSync(baseDir, out, {
    recursive: true,
    filter: (src) => !SKIP_DIRS.has(path.basename(src)) && path.basename(src) !== '.DS_Store'
  })
  for (const rel of walk(out)) if (isEditable(rel) && !(rel in tree)) fs.rmSync(path.join(out, rel))
  writeTree(tree, out)
  return out
}

/** 两棵树的统一格式差异（git diff --no-index），路径以 a/、b/ 开头，可直接 git apply */
export function unifiedDiff(base, next) {
  const { files, removed } = changedFiles(base, next)
  if (!Object.keys(files).length && !removed.length) return ''
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'h2-diff-'))
  const touched = [...Object.keys(files), ...removed]
  writeTree(Object.fromEntries(touched.filter((k) => k in base).map((k) => [k, base[k]])), path.join(tmp, 'a'))
  writeTree(files, path.join(tmp, 'b'))
  fs.mkdirSync(path.join(tmp, 'a'), { recursive: true })
  fs.mkdirSync(path.join(tmp, 'b'), { recursive: true })
  const r = spawnSync('git', ['diff', '--no-index', '--no-color', '--src-prefix=', '--dst-prefix=', 'a', 'b'], {
    cwd: tmp,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024
  })
  fs.rmSync(tmp, { recursive: true, force: true })
  if (r.status !== 0 && r.status !== 1) throw new Error(`git diff 失败：${r.stderr}`)
  return r.stdout
}

/** 一行概况：改了哪些文件、SKILL.md 正文的字数（每次执行都要加载的部分） */
export function inventory(base, next) {
  const d = diffTrees(base, next)
  const bits = [
    d.modified.length && `改 ${d.modified.join('、')}`,
    d.added.length && `增 ${d.added.join('、')}`,
    d.removed.length && `删 ${d.removed.join('、')}`
  ].filter(Boolean)
  const skillChars = [...(next['SKILL.md'] ?? '')].length
  const baseChars = [...(base['SKILL.md'] ?? '')].length
  return `${bits.join('；') || '没有改动'}；SKILL.md ${skillChars} 字（基准 ${baseChars}）`
}
