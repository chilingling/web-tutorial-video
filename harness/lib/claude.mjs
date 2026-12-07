// 启动一次无头 Claude Code 会话（claude -p），输出 stream-json 轨迹。
// 必须异步运行：同一进程里还跑着任务用的应用服务器，同步等待子进程会让浏览器加载不到页面。
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { parseTrajectory, redactText } from './evidence.mjs'

/**
 * 会话环境：隔离的 HOME 让它读不到使用者的全局 CLAUDE.md、skill、插件和 MCP 配置；
 * --setting-sources project 只加载工作目录里的 .claude/（执行器的 skill 就放在那里）
 */
export function sessionEnv({ home, extra = {} }) {
  fs.mkdirSync(home, { recursive: true })
  return {
    HOME: home,
    PATH: process.env.PATH,
    LANG: process.env.LANG ?? 'en_US.UTF-8',
    TMPDIR: process.env.TMPDIR ?? '/tmp',
    CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1',
    DISABLE_AUTOUPDATER: '1',
    DISABLE_TELEMETRY: '1',
    ...extra
  }
}

/**
 * 运行一次会话。返回 { events, result, timedOut, code }；轨迹写到 logFile（已替换密钥）。
 * tools：放行的工具；disallowed：显式禁用的工具
 */
export function runClaude({ bin, cwd, prompt, env, tools, disallowed = [], timeoutMs, logFile, secrets = [] }) {
  const args = [
    '-p',
    prompt,
    '--output-format',
    'stream-json',
    '--verbose',
    '--setting-sources',
    'project',
    '--strict-mcp-config',
    '--no-session-persistence',
    '--permission-mode',
    'dontAsk',
    '--allowedTools',
    tools.join(','),
    ...(disallowed.length ? ['--disallowedTools', disallowed.join(',')] : [])
  ]
  fs.mkdirSync(path.dirname(logFile), { recursive: true })
  const raw = `${logFile}.part`
  const out = fs.openSync(raw, 'w')
  return new Promise((resolve) => {
    const child = spawn(bin, args, { cwd, env, stdio: ['ignore', out, 'pipe'] })
    let stderr = ''
    child.stderr.on('data', (d) => (stderr = (stderr + d).slice(-4000)))
    let timedOut = false
    const timer = setTimeout(() => {
      timedOut = true
      child.kill('SIGTERM')
      setTimeout(() => child.kill('SIGKILL'), 10_000).unref()
    }, timeoutMs)
    child.on('close', (code) => {
      clearTimeout(timer)
      fs.closeSync(out)
      const text = redactText(fs.readFileSync(raw, 'utf8'), secrets)
      fs.writeFileSync(logFile, text)
      fs.rmSync(raw, { force: true })
      if (stderr.trim()) fs.writeFileSync(`${logFile}.stderr.txt`, redactText(stderr, secrets))
      const events = parseTrajectory(text)
      const result = events.findLast((e) => e.type === 'result')?.result ?? ''
      resolve({ events, result: String(result), timedOut, code })
    })
  })
}
