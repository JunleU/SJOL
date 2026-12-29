// Wait for a server greeting before sending a create/join request. A proxy
// can accept the upgrade but close the connection before any data arrives.
export function connect({ ready, receive, offline }) {
  let socket, fallback = false
  const timer = setTimeout(useHttp, 3500)
  function useHttp() {
    if (fallback) return
    fallback = true
    offline()
    clearTimeout(timer)
    socket?.close()
    poll()
  }
  async function poll() {
    const controller = new AbortController()
    const request = async (data) => {
      const deadline = setTimeout(() => controller.abort(), 15000)
      try {
        const res = await fetch('/sync', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(data),
          signal: controller.signal,
        })
        if (!res.ok) throw Error('HTTP ' + res.status)
        return await res.json()
      } finally {
        clearTimeout(deadline)
      }
    }
    try {
      const { id } = await request({})
      if (!id) throw Error('Missing transport id')
      let queue = Promise.resolve()
      ready((action) => {
        queue = queue.then(() => request({ id, action })).catch(() => controller.abort())
      })
      while (!controller.signal.aborted) {
        const updates = await request({ id })
        for (const msg of updates) receive(msg)
      }
    } catch {
      controller.abort()
    }
    offline()
    setTimeout(poll, 1800)
  }
  try {
    socket = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ws?hello')
  } catch {
    useHttp()
    return
  }
  socket.onmessage = (e) => {
    if (fallback) return
    const msg = JSON.parse(e.data)
    if (msg.type === 'hello') {
      clearTimeout(timer)
      ready((action) => socket.send(JSON.stringify(action)))
    } else receive(msg)
  }
  socket.onclose = useHttp
}
