// 一次执行（rollout）：在隔离的工作区里装上候选 skill，让执行器处理任务请求，收集轨迹、产物和行为信号。
// 目录：<out>/work（执行器的工作目录，git 仓库）、<out>/home（隔离的 HOME）、<out>/trajectory.jsonl、
// trajectory.md、signals.json、deliverable.md、artifacts/、rollout.json（存在即表示已完成，重跑时跳过）
import { execFile } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { promisify } from 'node:util'
import { runClaude, sessionEnv } from './claude.mjs'
import { playwrightBrowsersPath } from './config.mjs'
import { renderTrajectory, signalsOf } from './evidence.mjs'
import { materialize } from './tree.mjs'

const exec = promisify(execFile)
const SKILL_REL = '.claude/skills/web-tutorial-video'

/** 所有执行共用的环境说明，附在任务请求之后；它属于执行环境，不属于被改进的 harness */
export const BRIDGE = '\n\n（这是一次无人值守的执行，没有人会回答你的问题。需要用户决定或确认的事，把问题写进最终回复后结束，不要替用户做决定。）'

export const EXECUTOR_TOOLS = [
  'Skill',
  'Read',
  'Write',
  'Edit',
  'Glob',
  'Grep',
  'TodoWrite',
  'Bash(node:*)',
  'Bash(ls:*)',
  'Bash(cat:*)',
  'Bash(mkdir:*)',
  'Bash(cp:*)',
  'Bash(pwd)',
  'Bash(git status:*)',
  'Bash(git diff:*)'
]
const EXECUTOR_DENY = ['AskUserQuestion', 'WebFetch', 'WebSearch', 'Agent', 'Task']

const git = (cwd, ...args) => exec('git', ['-c', 'user.name=harness', '-c', 'user.email=harness@localhost', ...args], { cwd })

export function taskPrompt(taskDir, appUrl) {
  const text = fs.readFileSync(path.join(taskDir, 'task.md'), 'utf8').trim()
  return text.replaceAll('{{APP_URL}}', appUrl ?? '(未启动)')
}

async function prepare({ out, tree, baseSkillDir, nodeModules, taskDir }) {
  const work = path.join(out, 'work')
  fs.rmSync(work, { recursive: true, force: true })
  fs.mkdirSync(work, { recursive: true })
  const seed = path.join(taskDir, 'workspace')
  if (fs.existsSync(seed)) fs.cpSync(seed, work, { recursive: true })
  const skill = path.join(work, SKILL_REL)
  materialize(baseSkillDir, tree, skill)
  fs.symlinkSync(nodeModules, path.join(skill, 'node_modules'), 'dir')
  fs.writeFileSync(path.join(work, '.gitignore'), 'tmp/\nnode_modules\n')
  await git(work, 'init', '-q')
  await git(work, 'add', '-A')
  await git(work, 'commit', '-q', '-m', 'initial')
  return work
}

/** 工作区里执行器改过的文件（tmp/ 之外）；skill 目录里的改动单独标出 */
async function workspaceChanges(work) {
  const { stdout } = await git(work, 'status', '--porcelain', '--untracked-files=all')
  return stdout
    .split('\n')
    .filter(Boolean)
    .map((l) => l.slice(3))
    .filter((p) => !p.startsWith('tmp/'))
}

const readIf = (p) => (fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : null)

function collectVideos(work, artifacts) {
  const root = path.join(work, 'tmp/tutorial-video')
  if (!fs.existsSync(root)) return []
  const videos = []
  for (const name of fs.readdirSync(root).sort()) {
    const dir = path.join(root, name)
    if (!fs.statSync(dir).isDirectory() || !fs.existsSync(path.join(dir, 'run-report.json'))) continue
    const dest = path.join(artifacts, name)
    fs.mkdirSync(dest, { recursive: true })
    for (const f of ['qa.md', 'transcript.md', 'chapters.txt', 'render.json', 'tutorial.json', 'contact.jpg', 'contact.md'])
      if (fs.existsSync(path.join(dir, f))) fs.copyFileSync(path.join(dir, f), path.join(dest, f))
    let report = {}
    try {
      report = JSON.parse(fs.readFileSync(path.join(dir, 'run-report.json'), 'utf8'))
    } catch {}
    const final = path.join(dir, 'final.mp4')
    const qa = /结论：(通过|不通过)/.exec(readIf(path.join(dir, 'qa.md')) ?? '')?.[1] ?? null
    videos.push({
      dir: name,
      runOk: report.ok ?? null,
      warnings: report.warnings ?? [],
      final: fs.existsSync(final) ? fs.statSync(final).size : 0,
      qa
    })
  }
  return videos
}

function specSummary(file) {
  try {
    const s = JSON.parse(fs.readFileSync(file, 'utf8'))
    const chapters = (s.chapters ?? []).map((c) => `${c.title}（${(c.steps ?? []).length} 步）`).join('、')
    return `id=${s.id}，template=${s.template ?? 'tutorial'}，style=${s.style ?? 'studio'}，标题「${s.title}」，章节：${chapters}`
  } catch {
    return '（无法解析）'
  }
}

function deliverable({ result, videos, changes, work, artifacts }) {
  const lines = ['# 交付', '', '## 最终回复', '', result.trim() || '（没有最终回复）', '']
  lines.push('## 成片', '')
  if (!videos.length) lines.push('没有录制目录。', '')
  for (const v of videos) {
    lines.push(`### ${v.dir}`, '')
    lines.push(`- final.mp4：${v.final ? `${(v.final / 1e6).toFixed(1)} MB` : '没有'}；run：${v.runOk ? '通过' : '未通过'}；qa：${v.qa ?? '没有运行'}`)
    const spec = path.join(artifacts, v.dir, 'tutorial.json')
    if (fs.existsSync(spec)) lines.push(`- 分镜：${specSummary(spec)}`)
    if (v.warnings.length) lines.push(`- run 的 WARN：${v.warnings.join('；')}`)
    for (const f of ['qa.md', 'transcript.md']) {
      const t = readIf(path.join(artifacts, v.dir, f))
      if (t) lines.push('', `#### ${f}`, '', t.trim())
    }
    lines.push('')
  }
  lines.push('## 工作区里改动的文件（tmp/ 之外）', '')
  if (!changes.length) lines.push('无', '')
  for (const c of changes) {
    lines.push(`- ${c}`)
    const p = path.join(work, c)
    if (!c.startsWith('.claude/') && c.endsWith('.md') && fs.existsSync(p)) lines.push('', '```md', fs.readFileSync(p, 'utf8').slice(0, 4000), '```', '')
  }
  return lines.join('\n') + '\n'
}

export async function rollout({ label, tree, taskDir, out, cfg, baseSkillDir, nodeModules, appUrl, log = console.log }) {
  const done = path.join(out, 'rollout.json')
  if (fs.existsSync(done)) return JSON.parse(fs.readFileSync(done, 'utf8'))
  fs.mkdirSync(out, { recursive: true })
  const work = await prepare({ out, tree, baseSkillDir, nodeModules, taskDir })
  const started = Date.now()
  log(`  [${label}] 执行开始`)
  const env = sessionEnv({
    home: path.join(out, 'home'),
    extra: {
      ...cfg.executor.env,
      PLAYWRIGHT_BROWSERS_PATH: playwrightBrowsersPath(),
      TV_HOME: path.join(out, 'home/.tutorial-video')
    }
  })
  const { events, result, timedOut } = await runClaude({
    bin: cfg.claude,
    cwd: work,
    prompt: taskPrompt(taskDir, appUrl) + BRIDGE,
    env,
    tools: EXECUTOR_TOOLS,
    disallowed: EXECUTOR_DENY,
    timeoutMs: cfg.executor.timeoutMinutes * 60_000,
    logFile: path.join(out, 'trajectory.jsonl'),
    secrets: cfg.secrets
  })
  const artifacts = path.join(out, 'artifacts')
  fs.mkdirSync(artifacts, { recursive: true })
  const videos = collectVideos(work, artifacts)
  const changes = await workspaceChanges(work)
  const signals = {
    ...signalsOf(events),
    timedOut,
    wallSeconds: Math.round((Date.now() - started) / 1000),
    videos,
    delivered: videos.filter((v) => v.final && v.qa === '通过').length,
    workspaceChanges: changes,
    skillModified: changes.some((c) => c.startsWith(SKILL_REL))
  }
  if (signals.skillModified)
    signals.violations.push({ rule: 'skill-edit', note: 'SKILL.md：只修改分镜文件', call: changes.filter((c) => c.startsWith(SKILL_REL)).join('、') })
  fs.writeFileSync(path.join(out, 'trajectory.md'), `# 执行 ${label}\n\n` + renderTrajectory(events, { secrets: cfg.secrets }))
  fs.writeFileSync(path.join(out, 'deliverable.md'), deliverable({ result, videos, changes, work, artifacts }))
  const { finalText, ...rest } = signals
  fs.writeFileSync(path.join(out, 'signals.json'), JSON.stringify(rest, null, 2))
  const record = { label, signals: rest }
  fs.writeFileSync(done, JSON.stringify(record, null, 2))
  log(
    `  [${label}] 执行结束：${rest.wallSeconds} 秒，交付 ${rest.delivered} 条成片，违规 ${rest.violations.length} 处${timedOut ? '，超时' : ''}${rest.endedWithQuestion ? '，以提问结束' : ''}`
  )
  return record
}
