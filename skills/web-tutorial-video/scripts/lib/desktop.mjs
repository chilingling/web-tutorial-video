// 桌面录制（setup.capture 为 "desktop"）：本机 Chrome、整屏录像、系统鼠标与键盘、系统界面元素定位。
// 浏览器之外的操作（解压、系统文件夹对话框）只能这样录到。录制期间脚本占用鼠标，屏幕必须解锁。
// 平台相关的部分在 desktop-mac.mjs 与 desktop-win.mjs，两者导出同一组接口；坐标一律用网页 screenX 的单位
// （macOS 的屏幕点、Windows 的 DIP），录像像素 = 坐标 × scale。
import { spawn } from 'node:child_process'
import { ffmpegPaths, sleep } from './env.mjs'
import * as mac from './desktop-mac.mjs'
import * as win from './desktop-win.mjs'

const impl = { darwin: mac, win32: win }[process.platform]

/** 当前平台能否桌面录制 */
export const supported = !!impl
export const platform = impl ?? win

/** 录制区域就是浏览器窗口，16:9，成片缩放到 1920×1080 */
export const STAGE = { w: 1280, h: 720 }

/** 整屏录像，录制时就裁到录制区域，屏幕上的其他内容不写进文件 */
export class ScreenRecorder {
  constructor(file, stage, scale) {
    this.file = file
    this.stage = stage
    this.scale = scale
    this.firstFrame = null
  }

  async start() {
    const { ffmpeg } = ffmpegPaths()
    // -progress 每 0.25 秒报一次已写出的时长，用来把录像时间对齐到时间线。
    // zerolatency 关掉编码器的预读缓冲，否则写出时长比实际采集落后约 0.25 秒，对时随之偏晚
    this.proc = spawn(
      ffmpeg,
      [
        '-hide_banner',
        '-loglevel',
        'error',
        '-y',
        ...platform.captureArgs(ffmpeg, this.stage, this.scale),
        '-c:v',
        'libx264',
        '-preset',
        'veryfast',
        '-tune',
        'zerolatency',
        '-crf',
        '18',
        '-pix_fmt',
        'yuv420p',
        '-progress',
        'pipe:1',
        '-stats_period',
        '0.25',
        this.file
      ],
      { stdio: ['pipe', 'pipe', 'pipe'] }
    )
    this.stderr = ''
    this.proc.stderr.on('data', (d) => (this.stderr += d))
    let buf = ''
    this.proc.stdout.on('data', (d) => {
      buf += d
      const lines = buf.split('\n')
      buf = lines.pop()
      for (const l of lines) {
        const m = /^out_time_us=(\d+)/.exec(l)
        if (!m || m[1] === '0') continue
        const t = Date.now() - Number(m[1]) / 1000
        this.firstFrame = this.firstFrame === null ? t : Math.min(this.firstFrame, t)
      }
    })
    for (let i = 0; i < 100 && this.firstFrame === null && this.proc.exitCode === null; i++) await sleep(100)
    if (this.firstFrame === null) {
      this.proc.kill('SIGKILL')
      throw new Error(
        `屏幕录像没有开始：${this.stderr.trim().split('\n').pop() || 'ffmpeg 10 秒内没有输出'}。运行 doctor 检查桌面录制的各项`
      )
    }
  }

  async stop(limitMs = 30_000) {
    if (!this.proc || this.proc.exitCode !== null) return 'ok'
    const closed = new Promise((r) => this.proc.on('close', r))
    this.proc.stdin.write('q')
    const r = await Promise.race([closed.then(() => 'ok'), sleep(limitMs).then(() => 'timeout')])
    if (r === 'timeout') this.proc.kill('SIGKILL')
    return r
  }
}
