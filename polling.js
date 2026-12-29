import { randomUUID } from 'node:crypto'

// One waiting response per client. Reuse the same seat, action and visibility
// checks as WebSocket clients. Transport IDs are never included in URLs.
export function createPolling(receive, disconnected) {
  const clients = new Map()
  function open() {
    const id = randomUUID()
    const client = {
      readyState: 1,
      seen: Date.now(),
      queue: [],
      send(raw) {
        const msg = JSON.parse(raw)
        // While a phone is asleep only the latest full snapshot is needed.
        if (msg.type === 'state' && this.queue.at(-1)?.type === 'state') this.queue.pop()
        this.queue.push(msg)
        this.flush?.()
      },
      close() {
        this.readyState = 3
        this.flush?.()
        clients.delete(id)
        disconnected(this)
      },
    }
    clients.set(id, client)
    return id
  }
  setInterval(() => {
    for (const c of clients.values()) if (Date.now() - c.seen > 25000) c.close()
  }, 5000).unref()

  return async (req, res) => {
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('Content-Type', 'application/json')
    const reply = (status, data) => res.writeHead(status).end(JSON.stringify(data))
    if (req.method !== 'POST' || req.headers['content-type'] !== 'application/json') return reply(400, {})
    let body = ''
    req.setEncoding('utf8')
    for await (const chunk of req) {
      body += chunk
      if (body.length > 4096) return reply(413, {})
    }
    const { id, action } = JSON.parse(body)
    if (id === undefined) {
      if (clients.size >= 2048) return reply(503, {})
      return reply(200, { id: open() })
    }
    const c = clients.get(id)
    if (!c) return reply(410, {})
    if (action) {
      receive(c, action)
      return reply(200, {})
    }
    if (c.flush) return reply(409, {})
    c.seen = Date.now()
    const timer = setTimeout(flush, 9000)
    function flush() {
      clearTimeout(timer)
      c.flush = null
      reply(200, c.queue.splice(0))
    }
    c.flush = flush
    if (c.queue.length) flush()
  }
}
