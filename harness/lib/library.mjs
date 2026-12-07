// 改进库（论文 §2.3 的 harness improvement library）：每个任务结束后保存被采纳的 harness 和经验，
// 之后的任务在 Propose、Compose 阶段读取。目录结构：
//   <root>/<domain>/INDEX.md
//   <root>/<domain>/harnesses/<任务>/harness/<相对路径>   相对基准 skill 改过或新增的文件
//   <root>/<domain>/harnesses/<任务>/PATCH.diff          相对基准的统一格式差异，可 git apply
//   <root>/<domain>/harnesses/<任务>/EXPERIENCE.md        为什么采纳、每处改动的效果、可迁移的经验
// 论文保存完整的 harness 树；这里只存改动部分和基准提交号，未改动的文件从该提交还原，避免重复保存字体和脚本。
import fs from 'node:fs'
import path from 'node:path'
import { changedFiles, inventory, unifiedDiff, writeTree } from './tree.mjs'

const FIELDS = ['cue', 'lesson', 'evidence', 'confidence']

/** 解析 Reflector 的回复：<edits> 原文，以及 <experience> 的四个字段（NO_ENTRY 或缺字段时为 null） */
export function parseExperience(text) {
  const edits = /<edits>\s*([\s\S]*?)\s*<\/edits>/.exec(text)?.[1] ?? ''
  const block = /<experience>\s*([\s\S]*?)\s*<\/experience>/.exec(text)?.[1]
  if (!block) return { edits, experience: null }
  const experience = {}
  for (const line of block.split('\n')) {
    const m = /^(cue|lesson|evidence|confidence):\s*(.*)$/.exec(line.trim())
    if (m) experience[m[1]] = m[2].trim()
  }
  const complete = ['cue', 'lesson', 'evidence'].every((k) => experience[k])
  return { edits, experience: complete ? experience : null }
}

export class Library {
  constructor(root, domain) {
    this.root = root
    this.domain = domain
  }

  get dir() {
    return path.join(this.root, this.domain)
  }

  get index() {
    return path.join(this.dir, 'INDEX.md')
  }

  entryDir(task) {
    return path.join(this.dir, 'harnesses', task)
  }

  entries() {
    const d = path.join(this.dir, 'harnesses')
    return fs.existsSync(d) ? fs.readdirSync(d).filter((n) => fs.statSync(path.join(d, n)).isDirectory()).sort() : []
  }

  /** 交给编辑会话的目录；库为空时为 null */
  contextDir() {
    return this.entries().length ? this.dir : null
  }

  /** 删掉某个任务的旧条目；重跑这个任务前调用，避免它读到自己上一次的结果 */
  forget(task) {
    fs.rmSync(this.entryDir(task), { recursive: true, force: true })
    this.rebuildIndex()
  }

  add(task, { base, adopted, label, why = '', edits = '', experience, baseCommit = '', runId = '' }) {
    if (!experience) return null
    const d = this.entryDir(task)
    fs.rmSync(d, { recursive: true, force: true })
    const { files, removed } = changedFiles(base, adopted)
    writeTree(files, path.join(d, 'harness'))
    fs.mkdirSync(d, { recursive: true })
    fs.writeFileSync(path.join(d, 'PATCH.diff'), unifiedDiff(base, adopted))
    const lines = [
      `# ${task}`,
      '',
      `- 采纳：\`${label}\`${runId ? `（运行 \`${runId}\`）` : ''}`,
      `- 基准：skill 提交 \`${baseCommit || '未知'}\``,
      `- 改动：${inventory(base, adopted)}`,
      ...(removed.length ? [`- 删除的文件：${removed.join('、')}`] : []),
      ''
    ]
    if (why.trim()) lines.push('## 为什么选它', '', why.trim(), '')
    if (edits.trim()) lines.push('## 每处改动的效果', '', '```', edits.trim(), '```', '')
    lines.push('## 可迁移的经验', '', ...FIELDS.filter((f) => experience[f]).map((f) => `- **${f}**: ${experience[f]}`), '')
    fs.writeFileSync(path.join(d, 'EXPERIENCE.md'), lines.join('\n'))
    this.rebuildIndex()
    return d
  }

  rebuildIndex() {
    const rows = [
      `# 改进库：${this.domain}`,
      '',
      '每个条目是本领域里更早的一个任务被采纳的 harness：`harness/` 是相对基准改过的文件，`PATCH.diff` 是差异，',
      '`EXPERIENCE.md` 写了为什么采纳它和它解决了什么反复出现的问题。先看本索引，再打开与当前任务相关的条目。',
      ''
    ]
    const names = this.entries()
    if (!names.length) rows.push('（空：这是本领域的第一个任务）')
    for (const name of names) {
      const exp = path.join(this.entryDir(name), 'EXPERIENCE.md')
      const text = fs.existsSync(exp) ? fs.readFileSync(exp, 'utf8') : ''
      const cue = /^- \*\*cue\*\*: (.*)$/m.exec(text)?.[1]
      const changed = /^- 改动：(.*)$/m.exec(text)?.[1]
      rows.push(`## \`harnesses/${name}/\``, `- 改动：${changed ?? '未知'}`, `- 经验：\`harnesses/${name}/EXPERIENCE.md\``)
      if (cue) rows.push(`- cue：${cue}`)
      rows.push('')
    }
    fs.mkdirSync(this.dir, { recursive: true })
    fs.writeFileSync(this.index, rows.join('\n'))
    return this.index
  }
}
