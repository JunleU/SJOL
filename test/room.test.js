import test from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import WebSocket from 'ws'
import { choices } from '../web/rules.js'

test(
  'four clients: cut, reconnect, play a full deal, ready up, replace a quitter',
  { timeout: 45000 },
  async (t) => {
    const server = spawn(process.execPath, ['server.js'], {
      env: { ...process.env, PORT: '0' },
      stdio: ['ignore', 'pipe', 'inherit'],
    })
    t.after(() => server.kill())
    const port = String((await once(server.stdout, 'data'))[0]).match(/listening on (\d+)/)[1]
    async function open() {
      const socket = new WebSocket('ws://127.0.0.1:' + port + '/ws')
      t.after(() => socket.terminate())
      await once(socket, 'open')
      const client = {
        socket,
        send: (m) => socket.send(JSON.stringify(m)),
        async until(check) {
          while (!client.msg || !check(client.msg)) await once(socket, 'message')
          return client.msg
        },
      }
      socket.on('message', (d) => (client.msg = JSON.parse(d)))
      return client
    }
    const players = await Promise.all([open(), open(), open(), open()])
    const host = players[0]
    host.send({ type: 'create', name: 'P0', fast: true })
    const { code } = await host.until((m) => m.type === 'state')
    for (const i of [1, 2, 3]) {
      players[i].send({ type: 'join', name: 'P' + i, code })
      await players[i].until((m) => m.seat === i)
    }
    host.send({ type: 'start' })
    await players[1].until((m) => m.game?.phase === 'cut')
    players[1].send({ type: 'cut', n: 12 })
    await Promise.all(players.map((p) => p.until((m) => m.game?.phase === 'bid')))
    const hands = players.flatMap((p) => p.msg.game.hand)
    assert.equal(new Set(hands).size, 104)
    const old = players[2].msg
    players[2].socket.close()
    players[2] = await open()
    players[2].send({ type: 'resume', code, token: old.token })
    const resumed = await players[2].until((m) => m.game?.phase === 'bid')
    assert.deepEqual(resumed.game.hand, old.game.hand)
    for (const p of players) p.send({ type: 'pass' })
    await host.until((m) => m.game?.phase === 'bury')
    host.send({ type: 'bury', cards: host.msg.game.hand.slice(0, 4) })
    await players[3].until((m) => m.game?.phase === 'play')
    assert.deepEqual(players[3].msg.game.bottom, [])
    assert(!players[3].msg.game.hands)
    players[3].send({ type: 'play', cards: [players[3].msg.game.hand[0]] })
    await players[3].until((m) => m.type === 'error')
    let n = 0
    while (n < 104) {
      const { game: g } = await host.until(
        (m) => m.game?.phase === 'play' && 104 - m.game.counts.reduce((a, b) => a + b) === n,
      )
      const client = players[g.turn]
      const { game } = await client.until(
        (m) =>
          m.game?.phase === 'play' &&
          m.game.turn === g.turn &&
          m.game.history.length === g.history.length,
      )
      const cards = choices(game.hand, game, g.turn)[0]
      client.send({ type: 'play', cards })
      n += cards.length
    }
    await Promise.all(players.map((p) => p.until((m) => m.game?.phase === 'end')))
    for (const p of players) {
      assert.deepEqual(p.msg.game.outcome, host.msg.game.outcome)
      assert.equal(p.msg.game.bottom.length, 4)
      p.send({ type: 'ready' })
    }
    await host.until((m) => m.game?.round === 2)
    players[2].send({ type: 'quit' })
    await host.until((m) => m.players[2].bot)
  },
)
