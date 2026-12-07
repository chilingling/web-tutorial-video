#!/usr/bin/env node
// 演示与测试用的假 claude：接受与 claude -p 相同的参数，按提示词扮演执行器、编辑器、组合器、选择器或反思器，
// 输出 stream-json。不调用任何模型，用来在没有凭证的情况下检查整条流程（h2.mjs demo、tests/harness-pipeline.test.mjs）。
import fs from 'node:fs'
import path from 'node:path'

const prompt = process.argv[process.argv.indexOf('-p') + 1] ?? ''
const cwd = process.cwd()
const events = [{ type: 'system', subtype: 'init', model: 'fake', skills: ['web-tutorial-video'] }]
let n = 0
const call = (name, input, result, isError = false) => {
  const id = `t${++n}`
  events.push({ type: 'assistant', message: { content: [{ type: 'tool_use', id, name, input }] } })
  events.push({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: id, content: result, is_error: isError }] } })
}
const write = (rel, text) => {
  fs.mkdirSync(path.dirname(path.join(cwd, rel)), { recursive: true })
  fs.writeFileSync(path.join(cwd, rel), text)
}

let reply
if (prompt.includes('（这是一次无人值守的执行')) {
  const tv = 'node .claude/skills/web-tutorial-video/scripts/tv.mjs'
  call('Skill', { skill: 'web-tutorial-video' }, 'Launching skill: web-tutorial-video')
  call('Bash', { command: `${tv} doctor --product web` }, '环境检查通过。')
  // 候选 harness 在 craft.md 末尾带了演示标记时，少探测一次：给流程里的对比制造一个可见的行为差异
  const tuned = fs.readFileSync(path.join(cwd, '.claude/skills/web-tutorial-video/references/craft.md'), 'utf8').includes('演示标记')
  const until = tuned ? 1 : 3
  for (let i = 1; i <= until; i++) call('Bash', { command: `${tv} run tmp/tutorial-video/specs/demo.json --until open` }, `分镜 demo：这是第 0 次完整 run、第 ${i} 次 --until 探测（都含本次）`)
  call('Bash', { command: `${tv} run tmp/tutorial-video/specs/demo.json` }, `分镜 demo：这是第 1 次完整 run、第 ${until} 次 --until 探测（都含本次）\nrun 通过`)
  const run = 'tmp/tutorial-video/demo-1'
  write(`${run}/run-report.json`, JSON.stringify({ ok: true, warnings: [] }))
  write(`${run}/qa.md`, '# 质检：演示\n\n结论：通过\n')
  write(`${run}/transcript.md`, '# 演示\n\n- 打开页面\n')
  write(`${run}/tutorial.json`, JSON.stringify({ id: 'demo', title: '演示', chapters: [{ title: '打开页面', steps: [{ do: 'open' }] }] }))
  write(`${run}/final.mp4`, 'fake')
  call('Bash', { command: `${tv} qa ${run}` }, '# 质检：演示\n\n结论：通过')
  reply = `成片：${run}/final.mp4，qa 通过。`
} else if (prompt.startsWith('你在调整')) {
  const f = path.join(cwd, 'context/harness/references/craft.md')
  fs.appendFileSync(f, '\n<!-- 演示标记：写到入口就先探测一次 -->\n')
  reply = '<notes>\nreferences/craft.md 末尾加演示标记 -> base1 [4]–[6] 连续三次 --until\n</notes>'
} else if (prompt.startsWith('你在为一项工作组合')) {
  const src = path.join(cwd, 'context/candidates/inv1/harness/references/craft.md')
  fs.copyFileSync(src, path.join(cwd, 'context/harness/references/craft.md'))
  reply = '<notes>\nkept -> inv1 的 craft.md 标记 -> inv1 的 --until 从 3 次降到 1 次\n</notes>'
} else if (prompt.includes('候选交付中选出')) {
  const ids = fs.readdirSync(path.join(cwd, 'context/candidates')).map((f) => f.replace(/\.md$/, '')).sort()
  reply = `<why>\n都交付了，选第一个。\n</why>\n\n\`\`\`choice\n${ids[0]}\n\`\`\``
} else if (prompt.startsWith('你在阅读一轮改进的完整记录')) {
  reply = `<edits>
component: references/craft.md
candidates: inv1, dom1, compose1
change: 末尾加演示标记
observed: inv1 的 --until 从 3 次降到 1 次
verdict: confounded
</edits>

<experience>
cue: 执行器在同一个入口上连续多次 --until 探测
lesson: 在 references/craft.md 写明每个入口探测一次
evidence: craft.md 一行，inv1 与 base1 的探测次数
confidence: low，演示数据
</experience>`
} else reply = '（未识别的提示词）'

events.push({ type: 'assistant', message: { content: [{ type: 'text', text: reply }] } })
events.push({ type: 'result', subtype: 'success', is_error: false, num_turns: n + 1, duration_ms: 10, result: reply, usage: { input_tokens: 1, output_tokens: 1 } })
process.stdout.write(events.map((e) => JSON.stringify(e)).join('\n') + '\n')
