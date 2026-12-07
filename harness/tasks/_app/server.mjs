// 任务用的演示应用的静态服务器：harness 在执行前启动，执行器在任务请求里拿到它的地址。
// 只提供本目录下的 index.html；端口 0 表示由系统分配空闲端口。
import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const HTML = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), 'index.html'))

export function startApp(port = 0) {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      if (req.url === '/' || req.url.startsWith('/?') || req.url === '/index.html') {
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
        res.end(HTML)
      } else {
        res.writeHead(404)
        res.end()
      }
    })
    server.listen(port, '127.0.0.1', () => resolve({ url: `http://localhost:${server.address().port}/`, close: () => server.close() }))
  })
}
