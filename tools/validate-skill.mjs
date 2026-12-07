#!/usr/bin/env node
// 按 Agent Skills 规范（https://agentskills.io/specification）校验一个 skill 目录，并检查文档里的相对链接。
// CI 和 harness 的候选校验共用这里：问题以字符串列表返回，空列表表示通过。
// 用法：node tools/validate-skill.mjs [skill 目录…]，不带参数时校验 skills/ 下的全部 skill。
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const NAME = /^[a-z0-9]+(-[a-z0-9]+)*$/
const KNOWN_KEYS = new Set(['name', 'description', 'license', 'compatibility', 'metadata', 'allowed-tools'])
const MAX_BODY_LINES = 500

/**
 * 只解析 SKILL.md frontmatter 用到的 YAML 子集：`键: 值` 和一层嵌套的 `键:` 加缩进的 `子键: 值`。
 * 值两侧的引号去掉；不支持的写法当作解析错误报告，不静默忽略。
 */
export function parseFrontmatter(text) {
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/.exec(text)
  if (!m) return { error: 'SKILL.md 必须以 --- 包围的 YAML frontmatter 开头' }
  const data = {}
  let parent = null
  for (const [i, raw] of m[1].split(/\r?\n/).entries()) {
    if (!raw.trim() || raw.trimStart().startsWith('#')) continue
    const kv = /^(\s*)([A-Za-z0-9_-]+):\s*(.*)$/.exec(raw)
    if (!kv) return { error: `frontmatter 第 ${i + 1} 行无法解析：${raw}` }
    const [, indent, key, rawValue] = kv
    const value = rawValue.replace(/^(['"])(.*)\1$/, '$2')
    if (indent && parent) data[parent][key] = value
    else if (indent) return { error: `frontmatter 第 ${i + 1} 行的缩进没有上级键：${raw}` }
    else if (value === '') {
      data[key] = {}
      parent = key
    } else {
      data[key] = value
      parent = null
    }
  }
  return { data, body: m[2] }
}

/** Markdown 里指向本 skill 内文件的相对路径：[文字](路径) 形式的链接，以及反引号里带扩展名的路径 */
function referencedPaths(text) {
  const found = new Set()
  for (const [, target] of text.matchAll(/\]\(([^)\s#]+)(?:#[^)]*)?\)/g)) {
    if (!/^[a-z]+:/i.test(target)) found.add(target)
  }
  // 反引号里只认以本 skill 的目录名开头、带扩展名、不含占位符的路径，例如 `references/storyboard.md`
  for (const [, p] of text.matchAll(/`((?:references|scripts|products|brand|assets)\/[^`\s<>*{}]+\.[a-z0-9]+)`/g)) found.add(p)
  return [...found]
}

function markdownFiles(dir) {
  const out = []
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name === 'node_modules' || e.name.startsWith('.')) continue
    const p = path.join(dir, e.name)
    if (e.isDirectory()) out.push(...markdownFiles(p))
    else if (e.name.endsWith('.md')) out.push(p)
  }
  return out
}

export async function validateSkill(dir) {
  const problems = []
  const file = path.join(dir, 'SKILL.md')
  if (!fs.existsSync(file)) return [`${dir} 下没有 SKILL.md`]
  const { data, body, error } = parseFrontmatter(fs.readFileSync(file, 'utf8'))
  if (error) return [error]

  const dirName = path.basename(path.resolve(dir))
  const name = data.name
  if (typeof name !== 'string' || !name) problems.push('frontmatter 缺少 name')
  else {
    if (name.length > 64 || !NAME.test(name))
      problems.push(`name「${name}」只能用小写字母、数字和单个连字符，不能以连字符开头或结尾，最多 64 字符`)
    if (name !== dirName) problems.push(`name「${name}」必须与所在目录名「${dirName}」相同`)
  }
  const desc = data.description
  if (typeof desc !== 'string' || !desc.trim()) problems.push('frontmatter 缺少 description')
  else if ([...desc].length > 1024) problems.push(`description 有 ${[...desc].length} 字，上限 1024`)
  if (data.compatibility !== undefined && (typeof data.compatibility !== 'string' || [...data.compatibility].length > 500))
    problems.push('compatibility 必须是不超过 500 字的字符串')
  if (data.metadata !== undefined && (typeof data.metadata !== 'object' || Object.values(data.metadata).some((v) => typeof v !== 'string')))
    problems.push('metadata 必须是字符串到字符串的映射')
  for (const key of Object.keys(data)) if (!KNOWN_KEYS.has(key)) problems.push(`frontmatter 有规范之外的字段「${key}」`)

  const lines = body.split('\n').length
  if (lines > MAX_BODY_LINES) problems.push(`SKILL.md 正文有 ${lines} 行，规范建议不超过 ${MAX_BODY_LINES} 行，细节移到 references/`)

  // 相对链接按所在文件的目录解析；反引号路径按 skill 根目录解析
  for (const md of markdownFiles(dir)) {
    const text = fs.readFileSync(md, 'utf8')
    for (const ref of referencedPaths(text)) {
      const base = ref.startsWith('.') || !/^(references|scripts|products|brand|assets)\//.test(ref) ? path.dirname(md) : dir
      const resolved = path.resolve(base, ref)
      if (!fs.existsSync(resolved)) problems.push(`${path.relative(dir, md)} 引用的 ${ref} 不存在`)
    }
  }
  return problems
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
  const dirs = process.argv.slice(2).length
    ? process.argv.slice(2)
    : fs.readdirSync(path.join(repo, 'skills')).map((d) => path.join(repo, 'skills', d))
  let failed = false
  for (const dir of dirs) {
    const problems = await validateSkill(dir)
    if (problems.length) {
      failed = true
      console.log(`FAIL ${dir}`)
      for (const p of problems) console.log(`  - ${p}`)
    } else console.log(`PASS ${dir}`)
  }
  process.exit(failed ? 1 : 0)
}
