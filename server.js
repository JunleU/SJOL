import { createServer } from 'node:http'
import { randomInt, randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { extname } from 'node:path'
import { WebSocketServer, WebSocket } from 'ws'
import { createPolling } from './polling.js'
import { targets } from './web/rules.js'
import { seats, start, tick, act, view } from './game.js'

const mime = {
  '.html': 'text/html',
  '.css': 'text/css',
  '.js': 'text/javascript',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
}
const poll = createPolling(receive, (client) => leave(client, false))
function sameOrigin(req) {
  const { origin, host } = req.headers
  if (!origin) return true
  if (!URL.canParse(origin)) return false
  const url = new URL(origin)
  return url.host === host || (url.protocol === 'https:' && url.host === process.env.CODEX_PREVIEW_HOST)
}

const http = createServer(async (req, res) => {
  try {
    const file = req.url.split('?')[0]
    if (file === '/sync') {
      if (!sameOrigin(req)) return res.writeHead(403).end()
      return await poll(req, res)
    }
    const path = file === '/' ? '/index.html' : file
    const type = mime[extname(path)]
    if (!type || !/^\/(art\/)?[\w-]+\.\w+$/.test(path)) throw Error()
    const data = await readFile(new URL('./web' + path, import.meta.url))
    res.writeHead(200, {
      'Content-Type': type,
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'no-cache',
    })
    res.end(data)
  } catch {
    res.writeHead(404).end()
  }
})
const wss = new WebSocketServer({ server: http, path: '/ws', maxPayload: 4096 })
const rooms = new Map()
const robot = ['松风', '听雨', '青岚', '白露']
function send(ws, data) {
  if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify(data))
}
function broadcast(r) {
  const players = r.players.map((p, i) =>
    p
      ? {
          name: p.name,
          bot: p.bot,
          online: !!p.ws,
          auto: p.auto || !p.ws,
        }
      : null,
  )
  r.players.forEach((p, i) => {
    if (!p?.ws) return
    send(p.ws, {
      type: 'state',
      now: Date.now(),
      code: r.code,
      seat: i,
      host: r.host,
      options: r.options,
      players,
      token: p.token,
      game: r.game ? view(r.game, i) : null,
    })
  })
}
function leave(ws, quit) {
  const r = ws.room,
    s = ws.seat
  if (!r || r.players[s]?.ws !== ws) return
  ws.room = null
  const p = r.players[s]
  p.ws = null
  p.gone = Date.now()
  if (quit) {
    if (r.game) r.players[s] = { name: robot[s], bot: true }
    else r.players[s] = null
    send(ws, { type: 'left' })
  }
  if (r.host === s) {
    const online = r.players.findIndex((p) => p?.ws)
    if (online >= 0) r.host = online
  }
  if (!r.players.some((p) => p && !p.bot)) rooms.delete(r.code)
  else broadcast(r)
}
function seatPlayer(ws, m) {
  let r = rooms.get(m.code)
  let seat
  if (m.type === 'resume') {
    seat = r?.players.findIndex((p) => p?.token && p.token === m.token)
    if (seat == null || seat < 0) return send(ws, { type: 'expired' })
    const prev = r.players[seat].ws
    if (prev) {
      prev.room = null
      send(prev, { type: 'left' })
      prev.close()
    }
    r.players[seat].ws = ws
  } else {
    if (m.type === 'create') {
      if (rooms.size >= 500) throw Error('牌室已满，请稍后再试')
      let code
      do {
        code = String(randomInt(100000, 1000000))
      } while (rooms.has(code))
      const options = {
        target: targets.includes(m.target) ? m.target : 12,
        minutes: [10, 20, 30, 60].includes(m.minutes) ? m.minutes : 0,
        fast: !!m.fast,
        solo: !!m.solo,
        shuffler: 0,
      }
      r = { code, host: 0, players: seats.map(() => null), options }
      rooms.set(code, r)
    }
    if (!r || (r.options.solo && m.type === 'join')) throw Error('没有找到这个房间，请检查房间号')
    if (r.game) throw Error('这桌已开局')
    seat = r.players.indexOf(null)
    if (seat < 0) throw Error('房间已满')
    const base =
      String(m.name || '')
        .trim()
        .slice(0, 10) || '闲云客'
    let name = base
    for (let suffix = 2; r.players.some((p) => p?.name === name); suffix++) name = base + suffix
    r.players[seat] = { name, auto: false, bot: false, token: randomUUID(), ws }
  }
  ws.room = r
  ws.seat = seat
  if (!r.players[r.host]?.ws) r.host = seat
  if (m.type === 'create' && r.options.solo) launch(r)
}
function launch(r) {
  seats.forEach((i) => (r.players[i] ??= { name: robot[i], bot: true }))
  r.game = start(r.options)
  r.emptySince = 0
}
function message(ws, m) {
  if (!ws.room) {
    if (!['create', 'join', 'resume'].includes(m.type)) throw Error('请先进入房间')
    seatPlayer(ws, m)
    if (ws.room) broadcast(ws.room)
    return
  }
  const r = ws.room,
    s = ws.seat
  if (m.type === 'quit') return leave(ws, true)
  if (!r.game) {
    if (m.type === 'start' && s === r.host) launch(r)
    else if (m.type === 'shuffle' && s === r.host && seats.includes(m.seat)) r.options.shuffler = m.seat
    else if (m.type === 'move' && seats.includes(m.seat) && !r.players[m.seat]) {
      r.players[m.seat] = r.players[s]
      r.players[s] = null
      if (r.host === s) r.host = m.seat
      ws.seat = m.seat
    }
  } else if (m.type === 'auto') r.players[s].auto = !!m.on
  else act(r.game, s, m, Date.now())
  broadcast(r)
}
function receive(client, m) {
  if (!client.at || Date.now() - client.at > 1000) {
    client.at = Date.now()
    client.count = 0
  }
  if (++client.count > 40) return client.close()
  try {
    message(client, m)
  } catch (e) {
    send(client, { type: 'error', message: e.message })
  }
}

wss.on('connection', (ws, req) => {
  ws.on('error', () => ws.terminate())
  if (!sameOrigin(req)) return ws.close(1008, 'Origin mismatch')
  ws.alive = true
  ws.on('pong', () => (ws.alive = true))
  ws.on('close', () => leave(ws, false))
  ws.on('message', (raw) => {
    try {
      receive(ws, JSON.parse(raw))
    } catch {
      ws.close(1007)
    }
  })
  if (req.url === '/ws?hello') send(ws, { type: 'hello' })
})
setInterval(() => {
  for (const ws of wss.clients) {
    if (!ws.alive) ws.terminate()
    else {
      ws.alive = false
      ws.ping()
    }
  }
}, 15000)
setInterval(() => {
  const now = Date.now()
  for (const r of rooms.values()) {
    if (!r.players.some((p) => p?.ws)) {
      r.emptySince ||= now
      if (now - r.emptySince > 1800000) rooms.delete(r.code)
      continue
    }
    r.emptySince = 0
    const g = r.game
    if (!g) {
      for (const s of seats) {
        const p = r.players[s]
        if (p && !p.ws && now - p.gone > 30000) {
          r.players[s] = null
          broadcast(r)
        }
      }
      continue
    }
    const auto = r.players.map((p) => p.bot || p.auto || (!p.ws && now - p.gone > 8000))
    if (g.phase === 'end') {
      if (r.players.every((p, i) => p.bot || g.ready.includes(i) || (!p.ws && now - p.gone > 15000))) {
        for (const p of r.players) p.auto = false
        r.game = start(r.options, now, g.outcome.finished ? null : g)
        broadcast(r)
      }
    } else if (tick(g, auto, now)) broadcast(r)
  }
}, 60)
http.listen(Number(process.env.PORT || 3000), '0.0.0.0', () =>
  console.log('SJOL listening on ' + http.address().port),
)
