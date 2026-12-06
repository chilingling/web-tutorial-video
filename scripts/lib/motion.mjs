// 逐帧渲染 CSS 动画：暂停页面上全部动画，每帧设置 currentTime 后截图，经管道编码成视频片段。
// 同一份 HTML 在同一台机器上两次渲染逐帧相同（浏览器要带 --disable-threaded-animation 启动，见 cards.mjs）。
// 模板里的动画只能用 CSS @keyframes 或 transition，
// 不能用 JS 定时器、Math.random() 或 GIF：这些不受 currentTime 控制。
import { spawn } from 'node:child_process'

/** 中间文件的编码：合成时还要再编码，用接近无损的质量（CRF 8），避免多次编码累积损失 */
export const ENC_MID = ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '8', '-pix_fmt', 'yuv420p']

/**
 * @param page Playwright page，视口与输出尺寸相同
 * @param o.html 完整 HTML
 * @param o.ms 片段时长（毫秒）
 * @param o.out 输出文件（相对 o.cwd）
 * @param o.alpha true：qtrle .mov，背景透明；false：H.264 mp4
 * 全部动画结束后的帧不再截图，用最后一帧补足时长。
 */
export async function renderClip(page, { html, ms, out, ffmpeg, cwd, fps = 30, alpha = false, enc }) {
  await page.setContent(html)
  await page.evaluate(() => document.fonts.ready)
  const total = Math.max(1, Math.round((ms / 1000) * fps))
  const endMs = await page.evaluate(async () => {
    const list = document.getAnimations()
    list.forEach((a) => a.pause())
    // 暂停在动画开始前是挂起状态，等它生效后再逐帧设置 currentTime
    await Promise.all(list.map((a) => a.ready))
    return Math.max(0, ...list.map((a) => a.effect?.getComputedTiming().endTime ?? 0).filter(Number.isFinite))
  })
  const frames = Math.min(total, Math.ceil((endMs / 1000) * fps) + 1)
  // 预热：设到第 0 毫秒后先截一张丢弃。上一个页面刚换掉时，第一张截图偶尔取到还没画出动画首帧的画面
  await page.evaluate(() => document.getAnimations().forEach((a) => (a.currentTime = 0)))
  await page.screenshot({ type: 'png', omitBackground: alpha })
  const codec = alpha ? ['-c:v', 'qtrle', '-pix_fmt', 'argb'] : (enc ?? ENC_MID)
  const pad = total > frames ? ['-vf', `tpad=stop_mode=clone:stop=${total - frames}`] : []
  const args = ['-y', '-v', 'error', '-f', 'image2pipe', '-framerate', String(fps), '-i', '-', ...pad]
  args.push(...codec, '-r', String(fps), '-frames:v', String(total), '-an', out)
  const p = spawn(ffmpeg, args, { cwd, stdio: ['pipe', 'ignore', 'pipe'] })
  let err = ''
  p.stderr.on('data', (d) => (err += d))
  const done = new Promise((res, rej) =>
    p.on('close', (c) => (c ? rej(new Error(`ffmpeg 编码动画片段失败（${out}）：${err.trim()}`)) : res()))
  )
  for (let i = 0; i < frames; i++) {
    const t = (i * 1000) / fps
    await page.evaluate((t) => document.getAnimations().forEach((a) => (a.currentTime = t)), t)
    const buf = await page.screenshot({ type: 'png', omitBackground: alpha })
    if (!p.stdin.write(buf)) await new Promise((r) => p.stdin.once('drain', r))
  }
  p.stdin.end()
  await done
  return { file: out, ms: (total * 1000) / fps, frames }
}
