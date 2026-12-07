// 产品适配层的选择：分镜顶层的 product，不写时是 web。
// 产品是 products/<名字>/ 目录，里面有 adapter.mjs（接口见 products/web/adapter.mjs）和 knowledge.md；
// 新增产品只需新建这样一个目录，不改这里。
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { SKILL_DIR } from './env.mjs'

export const DEFAULT_PRODUCT = 'web'

const dir = path.join(SKILL_DIR, 'products')
const PRODUCTS = Object.fromEntries(
  await Promise.all(
    fs
      .readdirSync(dir, { withFileTypes: true })
      .filter((d) => d.isDirectory() && fs.existsSync(path.join(dir, d.name, 'adapter.mjs')))
      .map(async (d) => [d.name, await import(pathToFileURL(path.join(dir, d.name, 'adapter.mjs')).href)])
  )
)
export const PRODUCT_NAMES = Object.keys(PRODUCTS).sort()

/** 分镜对应的产品适配层；product 写错时退回 web，错误由分镜校验报告 */
export function productOf(spec) {
  return PRODUCTS[spec?.product] ?? PRODUCTS[DEFAULT_PRODUCT]
}
