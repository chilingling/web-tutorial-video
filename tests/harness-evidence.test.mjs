import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { finalReply, parseTrajectory, renderTrajectory, signalsOf } from '../harness/lib/evidence.mjs'

const FIXTURE = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures/trajectory.jsonl')
const events = parseTrajectory(fs.readFileSync(FIXTURE, 'utf8'))

test('signalsOf 统计 tv.mjs 子命令、失败次数和预算计数', () => {
  const s = signalsOf(events)
  assert.equal(s.skillInvoked, true)
  assert.deepEqual(s.tv, { doctor: 1, check: 1, run: 1, until: 1, render: 0, qa: 1, make: 0, login: 0, failed: 1 })
  assert.deepEqual(s.runCounts, { full: 1, until: 1 })
  assert.equal(s.qa, '通过')
  assert.equal(s.turns, 11)
  assert.equal(s.tokens.output, 200)
})

test('signalsOf 按 SKILL.md 的硬约束列出可机械判定的违规', () => {
  const rules = signalsOf(events).violations.map((v) => v.rule)
  assert.deepEqual(rules.sort(), ['own-script', 'pipe-output', 'raw-ffmpeg', 'secret-access'])
})

test('signalsOf 识别以问题结尾的最终回复', () => {
  assert.equal(signalsOf(events).endedWithQuestion, true)
})

test('renderTrajectory 按顺序写出动作和截断后的结果，并替换密钥', () => {
  const md = renderTrajectory(events, { secrets: ['tv.mjs doctor'] })
  assert.ok(md.indexOf('Skill') < md.indexOf('check tmp/tutorial-video/specs/a.json'))
  assert.match(md, /分镜有 1 处错误/)
  assert.doesNotMatch(md, /tv\.mjs doctor/)
  assert.match(md, /\*\*\*/)
})

test('pipe-output 只看调用 tv.mjs 的那一段命令：heredoc 写分镜后接 check 不算违规', () => {
  const ev = (command) => [
    { type: 'assistant', message: { content: [{ type: 'tool_use', id: 'x', name: 'Bash', input: { command } }] } },
    { type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 'x', content: 'ok' }] } }
  ]
  const heredoc = "cat > tmp/a.json <<'EOF'\n{\"id\": \"a\"}\nEOF\nnode s/tv.mjs check tmp/a.json"
  assert.deepEqual(signalsOf(ev(heredoc)).violations, [])
  assert.deepEqual(signalsOf(ev('mkdir -p x && node s/tv.mjs check a.json 2>&1')).violations, [])
  assert.deepEqual(signalsOf(ev('node s/tv.mjs run a.json > log.txt')).violations.map((v) => v.rule), ['pipe-output'])
})

test('finalReply 拼接最后一次工具调用之后的全部文字消息', () => {
  const split = [
    { type: 'assistant', message: { content: [{ type: 'text', text: '先看一下' }, { type: 'tool_use', name: 'Read', input: {} }] } },
    { type: 'user', message: { content: [{ type: 'tool_result', content: 'ok' }] } },
    { type: 'assistant', message: { content: [{ type: 'thinking', thinking: '…' }] } },
    { type: 'assistant', message: { content: [{ type: 'text', text: '<edits>\na' }] } },
    { type: 'assistant', message: { content: [{ type: 'thinking', thinking: '…' }] } },
    { type: 'assistant', message: { content: [{ type: 'text', text: 'b\n</edits>' }] } },
    { type: 'result', result: 'b\n</edits>' }
  ]
  assert.equal(finalReply(split), '<edits>\nab\n</edits>')
})

test('finalReply 没有文字消息时退回 result 字段', () => {
  assert.equal(finalReply([{ type: 'result', result: '完成' }]), '完成')
})
