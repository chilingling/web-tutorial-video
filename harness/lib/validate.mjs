// 候选 harness 的校验：执行前运行，不通过的提案带着错误信息重试一次，仍不通过就沿用起点的 harness。
// 检查项对应 harness/prompts/editor.md 里「会让整个提案作废的规则」。
import { execFile } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { promisify } from 'node:util'
import { validateSkill } from '../../tools/validate-skill.mjs'
import { diffTrees, materialize } from './tree.mjs'

const exec = promisify(execFile)

/** 返回问题列表，空列表表示通过 */
export async function validateTree({ baseTree, tree, baseSkillDir, nodeModules }) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'h2-validate-'))
  const dir = path.join(tmp, 'web-tutorial-video')
  try {
    materialize(baseSkillDir, tree, dir)
    fs.symlinkSync(nodeModules, path.join(dir, 'node_modules'), 'dir')
    const problems = await validateSkill(dir)
    const { added, modified } = diffTrees(baseTree, tree)
    for (const rel of [...added, ...modified].filter((r) => r.endsWith('.mjs'))) {
      try {
        await exec(process.execPath, ['--check', path.join(dir, rel)])
      } catch (e) {
        problems.push(`${rel} 无法通过 node --check：${String(e.stderr).split('\n').slice(0, 4).join(' ')}`)
      }
    }
    const examples = Object.keys(tree).filter((r) => /^products\/[^/]+\/examples\/.+\.json$/.test(r))
    for (const rel of examples) {
      try {
        // check 只读分镜，不需要用户配置；在临时目录里运行，产物不会落到仓库
        await exec(process.execPath, [path.join(dir, 'scripts/tv.mjs'), 'check', path.join(dir, rel)], {
          cwd: tmp,
          env: { ...process.env, TV_HOME: path.join(tmp, 'tv-home') }
        })
      } catch (e) {
        problems.push(`示例 ${rel} 没有通过 tv.mjs check：${String(e.stdout || e.stderr).trim().slice(0, 400)}`)
      }
    }
    return problems
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true })
  }
}
