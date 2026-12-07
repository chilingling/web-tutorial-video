// 任务级递归（并行形式，论文 §2.2.2）与 harness 级递归（论文 §2.3）。
// 一个任务：base×k 执行 → INV×k、DOM×k 编辑 → 每个候选执行一次 → compose×k 组合并执行 → 盲选 → 反思并写入改进库。
// 任务流按顺序处理多个任务；每个任务都从同一个基准 harness（仓库里的 skill）出发，只有改进库在任务之间累积。
import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { promisify } from 'node:util'
import { fileURLToPath } from 'node:url'
import { runClaude, sessionEnv } from './claude.mjs'
import { rollout, taskPrompt } from './executor.mjs'
import { parseExperience } from './library.mjs'
import { diffTrees, inventory, isUnchanged, readTree, unifiedDiff, writeTree } from './tree.mjs'
import { validateTree } from './validate.mjs'

const exec = promisify(execFile)
const HARNESS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
export const REPO = path.resolve(HARNESS, '..')
const PROMPTS = path.join(HARNESS, 'prompts')
const EDIT_TOOLS = ['Read', 'Write', 'Edit', 'Glob', 'Grep']
const READ_TOOLS = ['Read', 'Glob', 'Grep']
const SESSION_DENY = ['Bash', 'WebFetch', 'WebSearch', 'Agent', 'Task', 'AskUserQuestion']

/** 同时运行的任务数上限 */
export function limiter(n) {
  let active = 0
  const queue = []
  const next = () => {
    if (active >= n || !queue.length) return
    active++
    const { fn, resolve, reject } = queue.shift()
    fn()
      .then(resolve, reject)
      .finally(() => {
        active--
        next()
      })
  }
  return (fn) => new Promise((resolve, reject) => (queue.push({ fn, resolve, reject }), next()))
}

const prompt = (name) => fs.readFileSync(path.join(PROMPTS, `${name}.md`), 'utf8')
const fill = (text, vars) => text.replace(/\{\{([A-Z]+)\}\}/g, (m, k) => (k in vars ? vars[k] : m))
function sharedSections() {
  const m = /<!-- shared:start -->\n([\s\S]*?)<!-- shared:end -->\n/.exec(prompt('editor'))
  return m[1]
}
const stripMarkers = (t) => t.replace(/<!-- shared:(start|end) -->\n/g, '')
const notesOf = (text) => /<notes>\s*([\s\S]*?)\s*<\/notes>/.exec(text)?.[1] ?? text.trim()

function copyRollout(src, dest) {
  fs.mkdirSync(dest, { recursive: true })
  for (const f of ['trajectory.md', 'signals.json', 'deliverable.md'])
    if (fs.existsSync(path.join(src, f))) fs.copyFileSync(path.join(src, f), path.join(dest, f))
  if (fs.existsSync(path.join(src, 'artifacts'))) fs.cpSync(path.join(src, 'artifacts'), path.join(dest, 'artifacts'), { recursive: true })
}

export async function baseCommit() {
  try {
    const { stdout } = await exec('git', ['rev-parse', '--short', 'HEAD'], { cwd: REPO })
    const { stdout: dirty } = await exec('git', ['status', '--porcelain', '--', 'skills/'], { cwd: REPO })
    return stdout.trim() + (dirty.trim() ? '-dirty' : '')
  } catch {
    return ''
  }
}

export class TaskRun {
  constructor({ task, taskDir, runDir, k, cfg, library, baseSkillDir, nodeModules, appUrl, log = console.log }) {
    Object.assign(this, { task, taskDir, runDir, k, cfg, library, baseSkillDir, nodeModules, appUrl, log })
    this.baseTree = readTree(baseSkillDir)
    // 基准树的内容哈希：工作区有未提交改动时，提交号不足以确定补丁对应的基准
    this.baseHash = createHash('sha256').update(JSON.stringify(this.baseTree)).digest('hex').slice(0, 12)
    this.execute = limiter(cfg.concurrency)
    this.converse = limiter(cfg.sessionConcurrency)
    this.domain = prompt('domain')
  }

  rolloutDir(label) {
    return path.join(this.runDir, 'rollouts', label)
  }

  stageDir(label) {
    return path.join(this.runDir, 'stages', label)
  }

  runRollout(label, tree) {
    return this.execute(() =>
      rollout({
        label,
        tree,
        taskDir: this.taskDir,
        out: this.rolloutDir(label),
        cfg: this.cfg,
        baseSkillDir: this.baseSkillDir,
        nodeModules: this.nodeModules,
        appUrl: this.appUrl,
        log: this.log
      })
    )
  }

  /** 编辑类会话的工作区：context/ 下放证据，返回 context 目录 */
  context(label, { harness, baseHarness, bases = [], candidates = [], library = true, extra = {} }) {
    const dir = this.stageDir(label)
    const ctx = path.join(dir, 'context')
    fs.rmSync(ctx, { recursive: true, force: true })
    fs.mkdirSync(ctx, { recursive: true })
    fs.writeFileSync(path.join(ctx, 'task.md'), taskPrompt(this.taskDir, this.appUrl) + '\n')
    if (harness) writeTree(harness, path.join(ctx, 'harness'))
    if (baseHarness) writeTree(baseHarness, path.join(ctx, 'base_harness'))
    for (const b of bases) copyRollout(this.rolloutDir(b), path.join(ctx, 'rollouts', b))
    for (const c of candidates) {
      const cd = path.join(ctx, 'candidates', c.label)
      writeTree(c.tree, path.join(cd, 'harness'))
      fs.writeFileSync(path.join(cd, 'diff.patch'), unifiedDiff(this.baseTree, c.tree))
      fs.writeFileSync(path.join(cd, 'notes.md'), c.notes || '（没有说明）')
      if (c.executed) copyRollout(this.rolloutDir(c.label), path.join(cd, 'rollout'))
    }
    const lib = library && this.library.contextDir()
    if (lib) fs.cpSync(lib, path.join(ctx, 'library'), { recursive: true })
    for (const [rel, text] of Object.entries(extra)) {
      fs.mkdirSync(path.dirname(path.join(ctx, rel)), { recursive: true })
      fs.writeFileSync(path.join(ctx, rel), text)
    }
    return { dir, ctx }
  }

  session(label, dir, text, tools) {
    return this.converse(async () => {
      this.log(`  [${label}] 会话开始`)
      const r = await runClaude({
        bin: this.cfg.claude,
        cwd: dir,
        prompt: text,
        env: sessionEnv({ home: path.join(dir, 'home'), extra: this.cfg.editor.env }),
        tools,
        disallowed: SESSION_DENY,
        timeoutMs: this.cfg.editor.timeoutMinutes * 60_000,
        logFile: path.join(dir, `session-${Date.now()}.jsonl`),
        secrets: this.cfg.secrets
      })
      this.log(`  [${label}] 会话结束${r.timedOut ? '（超时）' : ''}`)
      return r
    })
  }

  /** 编辑或组合：会话在 context/harness 里改文件；不合法时带着问题重试一次，仍不合法就退回起点 */
  async editStage(label, dim, text, start, ctxSpec) {
    const done = path.join(this.stageDir(label), 'stage.json')
    if (fs.existsSync(done)) {
      const s = JSON.parse(fs.readFileSync(done, 'utf8'))
      return { ...s, tree: readTree(path.join(this.stageDir(label), 'harness')) }
    }
    const { dir, ctx } = this.context(label, { harness: start, ...ctxSpec })
    let problems = []
    let reply = ''
    let sessionError = ''
    let attempts = 0
    for (; attempts < 2; ) {
      attempts++
      const retry = problems.length
        ? `\n\n# 你上一次的提案被拒绝了\n\n${problems.map((p) => `- ${p}`).join('\n')}\n\n在 \`context/harness/\` 里改正后再回复。`
        : ''
      const r = await this.session(`${label}#${attempts}`, dir, text + retry, EDIT_TOOLS)
      reply = r.result
      sessionError = r.timedOut ? '会话超时' : r.events.some((e) => e.type === 'result') ? '' : `会话异常退出（退出码 ${r.code}）`
      problems = await validateTree({
        baseTree: this.baseTree,
        tree: readTree(path.join(ctx, 'harness')),
        baseSkillDir: this.baseSkillDir,
        nodeModules: this.nodeModules
      })
      if (!problems.length) break
    }
    const fellBack = problems.length > 0
    const tree = fellBack ? start : readTree(path.join(ctx, 'harness'))
    const stage = {
      label,
      dim,
      attempts,
      fellBack,
      problems,
      sessionError,
      keptBase: isUnchanged(this.baseTree, tree),
      changes: diffTrees(this.baseTree, tree),
      inventory: inventory(this.baseTree, tree),
      notes: notesOf(reply)
    }
    fs.rmSync(path.join(dir, 'harness'), { recursive: true, force: true })
    writeTree(tree, path.join(dir, 'harness'))
    fs.writeFileSync(path.join(dir, 'notes.md'), stage.notes + '\n')
    fs.writeFileSync(done, JSON.stringify(stage, null, 2))
    this.log(`  [${label}] ${fellBack ? '校验两次未通过，沿用起点' : stage.keptBase ? 'KEEP_BASE' : stage.inventory}${sessionError ? `（${sessionError}）` : ''}`)
    return { ...stage, tree }
  }

  async run() {
    const summaryFile = path.join(this.runDir, 'summary.json')
    if (fs.existsSync(summaryFile)) return JSON.parse(fs.readFileSync(summaryFile, 'utf8'))
    const { k } = this
    const bases = Array.from({ length: k }, (_, i) => `base${i + 1}`)
    this.log(`任务 ${this.task}：${k} 次基准执行`)
    await Promise.all(bases.map((b) => this.runRollout(b, this.baseTree)))

    this.log(`任务 ${this.task}：提出 ${2 * k} 个候选（INV×${k}、DOM×${k}）`)
    const editor = stripMarkers(prompt('editor'))
    const proposals = await Promise.all(
      ['inv', 'dom'].flatMap((dim) =>
        Array.from({ length: k }, (_, i) => {
          const label = `${dim}${i + 1}`
          const text = fill(editor, { DIMENSION: prompt(`dim-${dim}`), I: String(i + 1), K: String(k), DOMAIN: this.domain })
          return this.editStage(label, dim, text, this.baseTree, { bases })
        })
      )
    )
    // KEEP_BASE 或退回起点的候选与基准相同，不再单独执行
    await Promise.all(proposals.filter((p) => !p.keptBase).map((p) => this.runRollout(p.label, p.tree)))
    const pool = proposals.map((p) => ({ ...p, executed: !p.keptBase }))

    this.log(`任务 ${this.task}：${k} 个组合`)
    const composer = fill(prompt('composer'), { K: String(k), N: String(2 * k), SHARED: sharedSections(), DOMAIN: this.domain })
    const composed = await Promise.all(
      Array.from({ length: k }, (_, i) =>
        this.editStage(`compose${i + 1}`, 'compose', composer, this.baseTree, { baseHarness: this.baseTree, bases, candidates: pool })
      )
    )
    await Promise.all(composed.filter((c) => !c.keptBase).map((c) => this.runRollout(c.label, c.tree)))

    const executed = [...bases, ...pool.filter((p) => p.executed).map((p) => p.label), ...composed.filter((c) => !c.keptBase).map((c) => c.label)]
    const trees = Object.fromEntries([...bases.map((b) => [b, this.baseTree]), ...pool.map((p) => [p.label, p.tree]), ...composed.map((c) => [c.label, c.tree])])
    const selection = k > 1 ? await this.select(executed) : { label: composed[0].keptBase ? 'base1' : 'compose1', why: 'k=1：直接采用组合结果' }
    this.log(`任务 ${this.task}：选中 ${selection.label}`)

    const reflection = await this.reflect(bases, [...pool, ...composed.map((c) => ({ ...c, executed: !c.keptBase }))], selection)
    const adopted = trees[selection.label]
    const entry = this.library.add(this.task, {
      base: this.baseTree,
      adopted,
      label: selection.label,
      why: selection.why,
      edits: reflection.edits,
      experience: reflection.experience,
      baseCommit: `${this.baseCommitId || '未知'}，基准树 ${this.baseHash}`,
      runId: path.basename(path.dirname(this.runDir))
    })
    const rows = executed.map((label) => ({ label, ...JSON.parse(fs.readFileSync(path.join(this.rolloutDir(label), 'rollout.json'), 'utf8')).signals }))
    const summary = {
      task: this.task,
      k,
      baseHash: this.baseHash,
      selected: selection.label,
      why: selection.why,
      libraryEntry: entry ? path.relative(REPO, entry) : null,
      experience: reflection.experience,
      stages: [...proposals, ...composed].map(({ tree, ...s }) => s),
      rollouts: rows.map((r) => ({
        label: r.label,
        delivered: r.delivered,
        qa: r.videos.map((v) => v.qa ?? '无').join('/') || '无',
        violations: r.violations.map((v) => v.rule),
        runCounts: r.runCounts,
        turns: r.turns,
        wallSeconds: r.wallSeconds,
        endedWithQuestion: r.endedWithQuestion,
        skillInvoked: r.skillInvoked,
        timedOut: r.timedOut,
        outputTokens: r.tokens.output
      }))
    }
    fs.writeFileSync(summaryFile, JSON.stringify(summary, null, 2))
    fs.writeFileSync(path.join(this.runDir, 'summary.md'), renderSummary(summary))
    return summary
  }

  /** 盲选：交付物匿名、打乱顺序，选择者看不到 harness 和执行过程 */
  async select(labels) {
    const label = 'select'
    const done = path.join(this.stageDir(label), 'selection.json')
    if (fs.existsSync(done)) return JSON.parse(fs.readFileSync(done, 'utf8'))
    const ids = shuffle(labels).map((l, i) => ({ id: `c${String.fromCharCode(97 + i)}`, label: l }))
    const extra = Object.fromEntries(ids.map(({ id, label: l }) => [`candidates/${id}.md`, fs.readFileSync(path.join(this.rolloutDir(l), 'deliverable.md'), 'utf8')]))
    const { dir, ctx } = this.context(label, { library: false, extra })
    const seed = path.join(this.taskDir, 'workspace')
    fs.mkdirSync(path.join(ctx, 'source'), { recursive: true })
    if (fs.existsSync(seed)) fs.cpSync(seed, path.join(ctx, 'source'), { recursive: true })
    const reply = (await this.session(label, dir, fill(prompt('selector'), { N: String(ids.length) }), READ_TOOLS)).result
    const id = /```choice\s*\n?\s*([a-z0-9]+)\s*\n?```/i.exec(reply)?.[1]
    const hit = ids.find((x) => x.id === id)
    const selection = {
      label: hit?.label ?? 'base1',
      id: id ?? null,
      why: (/<why>\s*([\s\S]*?)\s*<\/why>/.exec(reply)?.[1] ?? '').trim() || (hit ? '' : `选择结果无法解析，退回 base1。原始回复：${reply.slice(0, 300)}`),
      mapping: ids
    }
    fs.writeFileSync(done, JSON.stringify(selection, null, 2))
    return selection
  }

  async reflect(bases, candidates, selection) {
    const label = 'reflect'
    const done = path.join(this.stageDir(label), 'reflection.json')
    if (fs.existsSync(done)) return JSON.parse(fs.readFileSync(done, 'utf8'))
    const { dir } = this.context(label, {
      baseHarness: this.baseTree,
      bases,
      candidates,
      library: false,
      extra: { 'selection.md': `# 选择\n\n- 被选中：\`${selection.label}\`\n\n${selection.why}\n` }
    })
    const reply = (await this.session(label, dir, fill(prompt('reflector'), {}), READ_TOOLS)).result
    const r = parseExperience(reply)
    fs.writeFileSync(path.join(dir, 'reply.md'), reply + '\n')
    fs.writeFileSync(done, JSON.stringify(r, null, 2))
    return r
  }
}

function shuffle(xs) {
  const a = [...xs]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

export function renderSummary(s) {
  const lines = [`# ${s.task}（k=${s.k}）`, '', `- 选中：\`${s.selected}\``, `- 改进库条目：${s.libraryEntry ?? '没有写入（NO_ENTRY）'}`]
  if (s.experience) lines.push(`- 经验：${s.experience.lesson}`)
  lines.push('', '## 阶段', '', '| 标签 | 改动 | 校验 |', '|---|---|---|')
  for (const st of s.stages) lines.push(`| ${st.label} | ${st.keptBase ? 'KEEP_BASE' : st.inventory} | ${st.fellBack ? `退回起点：${st.problems.join('；')}` : `通过（${st.attempts} 次）`} |`)
  lines.push('', '## 执行', '', '| 标签 | 交付成片 | qa | 违规 | 完整 run / --until | 回合 | 耗时（秒） | 以提问结束 |', '|---|---|---|---|---|---|---|---|')
  for (const r of s.rollouts)
    lines.push(
      `| ${r.label} | ${r.delivered} | ${r.qa} | ${r.violations.join('、') || '无'} | ${r.runCounts.full} / ${r.runCounts.until} | ${r.turns ?? '?'} | ${r.wallSeconds} | ${r.endedWithQuestion ? '是' : '否'}${r.skillInvoked ? '' : '（未触发 skill）'}${r.timedOut ? '（超时）' : ''} |`
    )
  return lines.join('\n') + '\n'
}
