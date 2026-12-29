import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { spawn } from 'node:child_process'
import WebSocket from 'ws'

test('preview proxy: greeting, exact allowed origin and fallback seat recovery', { timeout: 10000 }, async t => {
  const server = spawn(process.execPath, ['server.js'], {
    env: { ...process.env, PORT: '0', CODEX_PREVIEW_HOST: 'play.example.org' },
    stdio: ['ignore', 'pipe', 'inherit'],
  })
  t.after(() => server.kill())
  const port = String((await once(server.stdout, 'data'))[0]).match(/listening on (\d+)/)[1]
  const host = '127.0.0.1:' + port
  const origin = 'https://play.example.org'
  const url = 'ws://' + host + '/ws?hello'
  const rejected = new WebSocket(url, { origin: origin + '.invalid' })
  assert.equal((await once(rejected, 'close'))[0], 1008)
  const socket = new WebSocket(url, { origin })
  t.after(() => socket.terminate())
  const read = async () => JSON.parse((await once(socket, 'message'))[0])
  assert.equal((await read()).type, 'hello')
  socket.send(JSON.stringify({ type: 'create', name: 'Player' }))
  const { code, token } = await read()
  socket.close()
  await once(socket, 'close')

  const post = (data, from = origin) => fetch('http://' + host + '/sync', {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: from },
    body: JSON.stringify(data),
  })
  assert.equal((await post({}, 'https://other.example.org')).status, 403)
  const { id } = await (await post({})).json()
  assert.ok(id)
  const poll = async () => (await post({ id })).json()
  const send = async action => assert.equal((await post({ id, action })).status, 200)
  await send({ type: 'resume', code, token })
  const [resumed] = await poll()
  assert.equal(resumed.code, code)
  assert.equal(resumed.players[0].name, 'Player')
  const started = poll()
  await send({ type: 'start' })
  assert.equal((await started)[0].game.phase, 'cut')
  await send({ type: 'quit' })
  assert.equal((await poll())[0].type, 'left')
})
