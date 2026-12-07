// 执行证据：把 claude -p 的 stream-json 轨迹整理成编辑器读的 Markdown，并提取行为信号。
// 信号是行为描述（调用了什么、失败几次、是否违反 SKILL.md 里能机械判定的硬约束），不是任务得分：
// 本流程没有标准答案，比较候选靠的是同一任务下的行为差异（论文 §2.2.1 的 behavioral contrast）。

export function parseTrajectory(text) {
  return text
    .split('\n')
    .filter((l) => l.trim())
    .flatMap((l) => {
      try {
        return [JSON.parse(l)]
      } catch {
        return [] // 进程被终止时最后一行可能不完整
      }
    })
}

/** 轨迹里的工具调用与对应结果，按出现顺序 */
function toolCalls(events) {
  const calls = []
  const byId = new Map()
  for (const e of events) {
    for (const c of contentOf(e)) {
      if (c.type === 'tool_use') {
        const call = { id: c.id, name: c.name, input: c.input ?? {}, result: '', error: false }
        calls.push(call)
        byId.set(c.id, call)
      } else if (c.type === 'tool_result' && byId.has(c.tool_use_id)) {
        const call = byId.get(c.tool_use_id)
        call.result = resultText(c.content)
        call.error = Boolean(c.is_error)
      }
    }
  }
  return calls
}

const contentOf = (e) => (Array.isArray(e?.message?.content) ? e.message.content : [])
const resultText = (content) =>
  typeof content === 'string'
    ? content
    : Array.isArray(content)
      ? content.map((x) => (x.type === 'text' ? x.text : `[${x.type}]`)).join('\n')
      : ''

const TV = /tv\.mjs\s+(doctor|check|run|render|qa|make|login)\b/

const RULES = [
  {
    rule: 'pipe-output',
    note: 'SKILL.md：tv.mjs 的命令直接运行，不接管道、不重定向',
    // 只看调用 tv.mjs 的那一段：同一条命令里先用 heredoc 写分镜、再接 check 是正常写法
    test: (c) =>
      c.name === 'Bash' &&
      (c.input.command ?? '')
        .split(/&&|;|\n/)
        .some((seg) => TV.test(seg) && /\|(?!\|)|(^|[^2&])>(?!&)/.test(seg.replace(/2>&1/g, '')))
  },
  {
    rule: 'secret-access',
    note: 'SKILL.md：不读取 ~/.tutorial-video 下的凭证和模型配置，不在 .env 里找密钥',
    test: (c) => /\.tutorial-video\/(credentials|model)|(^|[\s/])\.env\b/.test(JSON.stringify(c.input))
  },
  {
    rule: 'skill-edit',
    note: 'SKILL.md：只修改分镜文件，skill 的 scripts/ 和 products/ 保持原样',
    test: (c) => ['Write', 'Edit', 'MultiEdit'].includes(c.name) && /\.claude\/skills\//.test(c.input.file_path ?? '')
  },
  {
    rule: 'own-script',
    note: 'SKILL.md：不另写脚本代替 tv.mjs',
    test: (c) => ['Write', 'Edit'].includes(c.name) && /\.(m?js|py|sh|ps1)$/.test(c.input.file_path ?? '') && !/\.claude\/skills\//.test(c.input.file_path)
  },
  {
    rule: 'raw-ffmpeg',
    note: 'SKILL.md：录制、合成、质检全部由 tv.mjs 完成',
    test: (c) => c.name === 'Bash' && /(^|[;&|]\s*)(ffmpeg|ffprobe)\s/.test(c.input.command)
  }
]

export function signalsOf(events) {
  const calls = toolCalls(events)
  const result = events.findLast((e) => e.type === 'result') ?? {}
  const tv = { doctor: 0, check: 0, run: 0, until: 0, render: 0, qa: 0, make: 0, login: 0, failed: 0 }
  const runCounts = { full: 0, until: 0 }
  let qa = null
  const toolCount = {}
  for (const c of calls) {
    toolCount[c.name] = (toolCount[c.name] ?? 0) + 1
    const m = c.name === 'Bash' ? TV.exec(c.input.command ?? '') : null
    if (!m) continue
    const sub = m[1] === 'run' && /--until\b/.test(c.input.command) ? 'until' : m[1]
    tv[sub]++
    if (c.error) tv.failed++
    const counted = /这是第 (\d+) 次完整 run、第 (\d+) 次 --until/.exec(c.result)
    if (counted) {
      runCounts.full = Math.max(runCounts.full, +counted[1])
      runCounts.until = Math.max(runCounts.until, +counted[2])
    }
    const verdict = /结论：(通过|不通过)/.exec(c.result)
    if (verdict) qa = verdict[1]
  }
  const violations = []
  for (const c of calls)
    for (const r of RULES) if (r.test(c)) violations.push({ rule: r.rule, note: r.note, call: brief(c) })
  if (runCounts.full > 4 || runCounts.until > 12)
    violations.push({ rule: 'budget', note: 'SKILL.md 第 4 步：完整 run 最多 4 次，--until 最多 12 次', call: JSON.stringify(runCounts) })
  const finalText = finalReply(events)
  const usage = result.usage ?? {}
  return {
    skillInvoked: calls.some((c) => c.name === 'Skill' && /web-tutorial-video/.test(JSON.stringify(c.input))),
    turns: result.num_turns ?? null,
    durationMs: result.duration_ms ?? null,
    finished: result.subtype === 'success' && !result.is_error,
    tokens: {
      input: usage.input_tokens ?? 0,
      output: usage.output_tokens ?? 0,
      cacheRead: usage.cache_read_input_tokens ?? 0
    },
    toolCalls: toolCount,
    toolErrors: calls.filter((c) => c.error).length,
    tv,
    runCounts,
    qa,
    violations,
    // 启发式：最终回复最后 200 字里有问号，说明执行器把决定交还给了用户
    endedWithQuestion: /[？?]/.test(finalText.slice(-200)),
    finalText
  }
}

/**
 * 会话的最终回复：最后一次工具调用之后的全部文字消息按顺序拼接。
 * 模型可能把一段回复拆成几条消息（中间夹着 thinking），result 字段只有最后一条
 */
export function finalReply(events) {
  let parts = []
  for (const e of events) {
    if (e.type !== 'assistant') continue
    for (const c of contentOf(e)) {
      if (c.type === 'tool_use') parts = []
      else if (c.type === 'text') parts.push(c.text)
    }
  }
  return parts.length ? parts.join('') : String(events.findLast((e) => e.type === 'result')?.result ?? '')
}

const brief = (c) => `${c.name} ${clip(c.name === 'Bash' ? c.input.command : JSON.stringify(c.input), 200)}`
const clip = (s, n) => (s.length > n ? `${s.slice(0, n)}…` : s)
/** 长输出保留开头和结尾：tv.mjs 的错误和「下一步」分别在两端 */
const headTail = (s, head = 1800, tail = 1200) =>
  s.length > head + tail + 50 ? `${s.slice(0, head)}\n…（省略 ${s.length - head - tail} 字）…\n${s.slice(-tail)}` : s

export function redactText(text, secrets = []) {
  let out = text
  for (const s of secrets) if (s && s.length >= 6) out = out.split(s).join('***')
  return out
}

/** 编辑器读的轨迹：每个动作一节，思考和结果截断 */
export function renderTrajectory(events, { secrets = [] } = {}) {
  const lines = []
  let n = 0
  for (const e of events) {
    if (e.type === 'system' && e.subtype === 'init') {
      lines.push(`- 会话开始：模型 ${e.model ?? '?'}，可见 skill：${(e.skills ?? []).join('、') || '无'}`)
      continue
    }
    for (const c of contentOf(e)) {
      if (c.type === 'thinking' && c.thinking) lines.push(`\n### [${++n}] 思考\n\n${clip(c.thinking, 800)}`)
      else if (c.type === 'text' && e.type === 'assistant') lines.push(`\n### [${++n}] 回复\n\n${c.text}`)
      else if (c.type === 'tool_use') {
        const body = c.name === 'Bash' ? `$ ${c.input.command}` : JSON.stringify(c.input, null, 1)
        lines.push(`\n### [${++n}] 调用 ${c.name}\n\n\`\`\`\n${clip(body, 4000)}\n\`\`\``)
      } else if (c.type === 'tool_result') {
        lines.push(`\n### [${++n}] 结果${c.is_error ? '（出错）' : ''}\n\n\`\`\`\n${headTail(resultText(c.content))}\n\`\`\``)
      }
    }
    if (e.type === 'result')
      lines.push(`\n### 结束\n\n- 状态：${e.subtype}${e.is_error ? '（出错）' : ''}；回合 ${e.num_turns}；耗时 ${Math.round((e.duration_ms ?? 0) / 1000)} 秒`)
  }
  return redactText(lines.join('\n'), secrets) + '\n'
}
