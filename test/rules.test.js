import test from 'node:test'
import assert from 'node:assert/strict'
import {
  kind,
  pattern,
  winning,
  invalid,
  bids,
  level,
  result,
  points,
  choices,
  label,
} from '../web/rules.js'
import { start, act, tick, view, canCut } from '../game.js'

const heart = 1
const pair = (c) => [c, c + 54]
const run = (...ids) => ids.flatMap(pair)
const win = (a, b, t = heart) =>
  winning(
    [
      { seat: 0, cards: a },
      { seat: 1, cards: b },
    ],
    t,
  ).seat

test('108 cards, 200 points, 4 natural groups and no-trump game', () => {
  const deck = Array.from({ length: 108 }, (_, i) => i)
  assert.equal(points(deck), 200)
  assert.equal(deck.filter((c) => kind(c, -1) === 4).length, 28)
  assert.equal(deck.filter((c) => kind(c, heart) === 4).length, 48)
  assert.equal(label(107), '大王')
  assert.equal(level(13), 'A(1)')
  assert.equal(level(27), '2(2)')
})
test('every adjacent trump comparison, ties, off-suit and pairs', () => {
  const order = [16, 18, 19, 20, 21, 22, 23, 24, 25, 13, 1, 14, 2, 15, 52, 53, 4, 17]
  for (let i = 1; i < order.length; i++) {
    assert.equal(win([order[i - 1]], [order[i]]), 1)
    assert.equal(win(pair(order[i]), pair(order[i - 1])), 0)
  }
  assert.equal(win([4], [30]), 0)
  assert.equal(win([3], [26]), 0)
  assert.equal(win([0], [16]), 1)
  assert.equal(win(pair(3), [53, 52]), 0)
  assert.equal(win([0], [13], -1), 0)
})
test('tractor ranking, ace ends, no gaps or mixed suits', () => {
  const order = [
    run(0, 12),
    run(14, 13),
    run(15, 16),
    run(17, 16),
    run(18, 17),
    run(24, 25),
    run(13, 25),
    run(1, 2),
    run(14, 15),
    run(52, 53),
  ]
  for (let i = 1; i < order.length; i++) assert.equal(win(order[i - 1], order[i]), 1)
  assert.equal(win(run(13, 14, 15), run(14, 15, 16)), 1)
  assert.equal(win(run(23, 24, 25), run(24, 25, 13)), 1)
  assert.equal(win(run(1, 2), run(27, 28)), 0)
  for (const x of [run(3, 5), run(1, 28), run(12, 0, 1), run(1, 2, 3), [0, 0, 1, 1]])
    assert.equal(pattern(x, heart), null)
})
test('following suit, pairs, partial and complete tractors', () => {
  const hand = [...run(5, 6, 8), 0, 10, 11, 13]
  assert.match(invalid(hand, [0, 10], pair(9), heart), /对/)
  assert.match(invalid(hand, run(5, 8), run(10, 11), heart), /连拖/)
  assert.match(invalid(hand, [...run(5, 6), 0, 10], run(9, 10, 11), heart), /对/)
  assert.equal(invalid(hand, run(5, 6, 8), run(9, 10, 11), heart), '')
  assert.match(invalid(hand, [13], [3], heart), /黑桃/)
  assert.equal(invalid([0, 13], [0, 13], pair(3), heart), '')
  assert.match(invalid([0, 13, 67], pair(13), pair(3), heart), /全部/)
  assert.equal(invalid([13, 67, 16], [13, 16], pair(3), heart), '')
  assert.match(invalid(hand, [0, 0], null, heart), /手里/)
})
test('first bid can only be raised with a higher pair, once per seat', () => {
  const g = start({}, 0)
  g.phase = 'deal'
  g.hands[0] = run(0, 12)
  g.hands[1] = run(13, 24, 52)
  act(g, 0, { type: 'call', card: 0, double: true }, 0)
  assert.deepEqual(bids(g.hands[0], g, 0), [])
  assert.deepEqual(
    bids(g.hands[1], g, 1).map((o) => o.card),
    [24],
  )
  act(g, 1, { type: 'call', card: 24, double: true }, 1)
  g.phase = 'bid'
  tick(g, [false, false, false, false], 5000)
  assert.equal(g.dealer, 1)
  assert.equal(g.trump, 1)
})
test('level call, changing and locking trump, no calling after taking bottom', () => {
  const g = start()
  Object.assign(g, {
    round: 2,
    phase: 'deal',
    levels: [13, 3],
    hands: [run(0, 13), pair(26), pair(39), []],
  })
  const call = (seat, card, double) => act(g, seat, { type: 'call', card, double }, 0)
  call(0, 0, false)
  assert.throws(() => call(0, 13, true))
  assert.throws(() => call(1, 26, false))
  assert.equal(bids(g.hands[0], g, 0)[0].action, '定主')
  g.phase = 'bury'
  assert.throws(() => call(0, 0, true))
  call(1, 26, true)
  assert.equal(g.bid.action, '更主')
  assert.throws(() => call(2, 39, true))
})
test('cut permissions, dealt in order, hidden cards, out-of-turn and invalid bury rejected', () => {
  const g = start(),
    deck = [...g.deck]
  assert.equal(canCut(g, 2), true)
  assert.throws(() => act(g, 0, { type: 'cut', n: 50 }, 0))
  g.round = 2
  assert.equal(canCut(g, 2), false)
  act(g, 3, { type: 'cut', n: 10 }, 0)
  for (let i = 1; i <= 26; i++) tick(g, [], i * 300)
  assert.equal(g.hands[0][0], deck[10])
  assert.equal(g.hands[3][25], deck[5])
  tick(g, [], 30000)
  assert.equal(g.hands[0].length, 30)
  assert.deepEqual(view(g, 0).pickup, deck.slice(6, 10))
  assert.deepEqual(view(g, 2).pickup, [])
  const cards = g.hands[0].slice(0, 4)
  assert.throws(() => act(g, 0, { type: 'play', cards }, 31000))
  assert.throws(() => act(g, 0, { type: 'bury', cards: cards.slice(1) }, 31000))
  act(g, 0, { type: 'bury', cards }, 31000)
  const v = view(g, 1)
  assert.equal(v.hand.length, 26)
  assert(!v.hands && !v.deck && v.bottom.length === 0)
  assert.deepEqual(view(g, 0).bottom, cards)
  assert.throws(() => act(g, 1, { type: 'play', cards: [g.hands[1][0]] }, 32000))
})
test('settlement boundaries across first and regular rounds', () => {
  for (const [n, change, gain] of [
    [0, false, 3],
    [5, false, 2],
    [35, false, 2],
    [40, false, 1],
    [75, false, 1],
    [80, true, 0],
    [115, true, 0],
    [120, true, 1],
    [265, true, 1],
  ]) {
    assert.deepEqual(result(n, false), { change, gain })
    assert.deepEqual(result(n, true), { change, gain: change ? gain : gain - 1 })
  }
})
test('last trick must win with trump to multiply buried points', () => {
  for (const [card, total] of [
    [14, 60],
    [0, 0],
  ]) {
    const g = start()
    Object.assign(g, {
      phase: 'play',
      trump: 1,
      hands: [pair(3), pair(card), pair(6), pair(8)],
      bottom: run(4, 12),
    })
    for (const i of [0, 1, 2, 3]) act(g, i, { type: 'play', cards: g.hands[i] }, 0)
    tick(g, [], 3000)
    assert.equal(g.score, total)
    assert.equal(g.outcome.score, total)
    assert.equal(g.history[0].winner, 1)
  }
})
test('foul by either side, timed match and level rollover', () => {
  for (const seat of [0, 1]) {
    const g = start({ minutes: 10 }, 0)
    Object.assign(g, { round: 2, levels: [11, 12], phase: 'play' })
    act(g, seat, { type: 'foul' }, 600000)
    assert.equal(g.outcome.score, seat === 0 ? 120 : 5)
    assert.equal(g.outcome.nextDealer, 1 - seat)
    assert.equal(g.outcome.finished, true)
    assert.equal(g.levels[1 - seat], 13)
    assert.throws(() => act(g, 1 - seat, { type: 'foul' }, 600000))
  }
})
test('100 simulated rounds: all moves legal, cards conserved, score reconciles', () => {
  let now = 0,
    prev = null
  for (let i = 0; i < 100; i++) {
    const g = start({ target: 26 }, now, prev)
    for (let step = 0; g.phase !== 'end' && step < 250; step++) {
      if (g.phase === 'play') {
        const h = g.hands[g.turn]
        for (const option of choices(h, g, g.turn))
          assert.equal(invalid(h, option, g.plays[0]?.cards, g.trump), '')
      }
      tick(g, [true, true, true, true], (now += 2000))
    }
    assert.equal(g.phase, 'end')
    const cards = g.history.flatMap((h) => h.plays.flatMap((p) => p.cards))
    assert.equal(cards.length, 104)
    assert.equal(new Set([...cards, ...g.bottom]).size, 108)
    assert.equal(points(g.captures) + (g.history.at(-1).captured ? g.history.at(-1).bonus : 0), g.score)
    prev = g.outcome.finished ? null : g
  }
})
