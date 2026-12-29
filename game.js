import { randomInt } from 'node:crypto'
import {
  bids,
  choices,
  face,
  invalid,
  kind,
  points,
  rank,
  result,
  sortHand,
  winning,
} from './web/rules.js'

export const seats = [0, 1, 2, 3]
const next = (s) => (s + 1) % 4
const demand = (ok, msg = '当前不能这样操作') => {
  if (!ok) throw new Error(msg)
}
const pace = (g) => (g.fast ? 0.48 : 1)
function phase(g, name, now, duration = 0) {
  g.phase = name
  g.since = now
  g.until = duration ? now + duration : 0
}
function shuffled() {
  const deck = Array.from({ length: 108 }, (_, i) => i)
  for (let i = deck.length - 1; i > 0; i--) {
    const j = randomInt(i + 1)
    ;[deck[j], deck[i]] = [deck[i], deck[j]]
  }
  return deck
}
export function start(
  { target = 12, minutes = 0, fast = false, solo = false, shuffler = 0 } = {},
  now = Date.now(),
  prev = null,
) {
  const dealer = prev?.outcome.nextDealer ?? shuffler
  const g = {
    target,
    minutes,
    fast,
    solo,
    end: prev?.end ?? (minutes ? now + minutes * 60000 : 0),
    round: prev ? prev.round + 1 : 1,
    levels: prev?.levels ?? [0, 0],
    dealer,
    deck: shuffled(),
    hands: seats.map(() => []),
    bottom: [],
    cut: null,
    bid: null,
    called: [],
    passed: [],
    trump: -1,
    turn: dealer,
    score: 0,
    captures: [],
    plays: [],
    history: [],
    outcome: null,
    ready: [],
  }
  phase(g, 'cut', now, solo ? 4500 : 9000)
  return g
}

export function canCut(g, s) {
  return g.phase === 'cut' && (g.round === 1 ? s !== g.dealer : s % 2 !== g.dealer % 2)
}
function deal(g, s, n, now) {
  g.cut = { seat: s, n }
  g.deck.push(...g.deck.splice(0, n))
  phase(g, 'deal', now)
}
function call(g, s, m, now) {
  const b = bids(g.hands[s], g, s).find((o) => o.card === m.card && o.double === m.double)
  demand(b, '这手牌已不能喊，请重新选择')
  g.bid = { ...b, seat: s }
  g.trump = Math.floor(face(b.card) / 13)
  g.called.push(s)
  g.passed = []
  if (g.phase === 'bid') g.until = now + 5000
}
function take(g, now) {
  if (g.round === 1 && g.bid) g.dealer = g.bid.seat
  g.turn = g.dealer
  g.hands[g.dealer].push(...g.deck.splice(0))
  phase(g, 'bury', now, g.solo ? 0 : 60000)
}
function bury(g, s, cards, now) {
  demand(g.phase === 'bury' && g.dealer === s)
  demand(
    cards.length === 4 && new Set(cards).size === 4 && cards.every((c) => g.hands[s].includes(c)),
    '请选择 4 张底牌',
  )
  g.bottom = cards
  g.hands[s] = g.hands[s].filter((c) => !cards.includes(c))
  phase(g, 'play', now, g.solo ? 0 : 35000)
}
function play(g, s, cards, now) {
  demand(g.phase === 'play' && s === g.turn, '还没轮到你')
  const error = invalid(g.hands[s], cards, g.plays[0]?.cards, g.trump)
  demand(!error, error)
  g.hands[s] = g.hands[s].filter((c) => !cards.includes(c))
  g.plays.push({ seat: s, cards: sortHand(cards, g.trump) })
  if (g.plays.length < 4) {
    g.turn = next(s)
    phase(g, 'play', now, g.solo ? 0 : 35000)
    return
  }
  const winner = winning(g.plays, g.trump)
  const last = !g.hands[s].length
  const multiplier = last && kind(winner.cards[0], g.trump) === 4 ? cards.length : 0
  const pot = g.plays.flatMap((p) => p.cards)
  const bonus = points(g.bottom) * multiplier
  const sum = points(pot) + bonus
  const captured = winner.seat % 2 !== g.dealer % 2
  if (captured) {
    g.score += sum
    g.captures.push(...pot.filter((c) => points([c])))
  }
  g.turn = winner.seat
  g.history.push({ plays: g.plays, winner: g.turn, sum, bonus, multiplier, captured })
  phase(g, 'trick', now, Math.round(1700 * pace(g)))
}
function settle(g, now, foul = null) {
  const score = foul === null ? g.score : foul % 2 === g.dealer % 2 ? 120 : 5
  const { change, gain } = result(score, g.round === 1)
  const nextDealer = change ? next(g.dealer) : g.dealer
  g.levels = [...g.levels]
  g.levels[nextDealer % 2] += gain
  const high = Math.max(...g.levels)
  const finished = g.minutes ? now >= g.end : high >= g.target
  const winner = g.levels[0] === g.levels[1] ? -1 : g.levels.indexOf(high)
  g.outcome = { score, change, gain, nextDealer, finished, winner, foul }
  phase(g, 'end', now)
}
export function act(g, s, m, now) {
  switch (m.type) {
    case 'cut':
      demand(canCut(g, s) && Number.isInteger(m.n) && m.n >= 0 && m.n < 108)
      deal(g, s, m.n, now)
      break
    case 'call':
      call(g, s, m, now)
      break
    case 'pass':
      demand(g.phase === 'bid')
      if (!g.passed.includes(s)) g.passed.push(s)
      break
    case 'bury':
    case 'play':
      demand(Array.isArray(m.cards) && m.cards.length <= 26)
      if (m.type === 'bury') bury(g, s, m.cards, now)
      else play(g, s, m.cards, now)
      break
    case 'foul':
      demand(['bury', 'play', 'trick'].includes(g.phase))
      settle(g, now, s)
      break
    case 'ready':
      demand(g.phase === 'end')
      if (!g.ready.includes(s)) g.ready.push(s)
      break
    default:
      demand(false)
  }
}

// Advance at most one visible step per tick so slow clients can still observe each turn.
export function tick(g, auto, now) {
  const elapsed = now - g.since,
    expired = g.until && now >= g.until
  const s = g.turn
  if (g.phase === 'cut') {
    const eligible = seats.filter((i) => canCut(g, i))
    if (expired) deal(g, -1, 0, now)
    else if (eligible.every((i) => auto[i]) && elapsed > 850)
      deal(g, eligible[0], randomInt(1, 108), now)
    else return false
    return true
  }
  if (['deal', 'bid', 'bury'].includes(g.phase)) {
    for (const i of seats) {
      if (!auto[i]) continue
      const opts = bids(g.hands[i], g, i)
      if (!opts.length || (g.phase === 'deal' && (g.hands[i].length < 10 || randomInt(10) > 0))) continue
      if (g.phase !== 'deal' && elapsed < 700 + i * 150) continue
      const best = opts.sort(
        (a, b) => Number(b.double) - Number(a.double) || rank(b.card) - rank(a.card),
      )[0]
      call(g, i, best, now)
      return true
    }
  }
  switch (g.phase) {
    case 'deal':
      if (elapsed < 240 * pace(g)) return false
      for (let i = 0; i < 4; i++) g.hands[(g.dealer + i) % 4].push(g.deck.shift())
      if (g.deck.length === 4) phase(g, 'bid', now, g.solo ? 10500 : 14000)
      else g.since = now
      break
    case 'bid': {
      const done = seats.every((i) => g.passed.includes(i) || !bids(g.hands[i], g, i).length)
      if (!expired && !(done && elapsed > 1100)) return false
      take(g, now)
      break
    }
    case 'bury':
      if (!expired && !(auto[s] && elapsed > (g.round > 1 ? 5200 : 1900))) return false
      bury(g, s, choices(g.hands[s], g, s)[0], now)
      break
    case 'play':
      if (!expired && !(auto[s] && elapsed > 850 * pace(g))) return false
      play(g, s, choices(g.hands[s], g, s)[0], now)
      break
    case 'trick':
      if (!expired) return false
      if (!g.hands[s].length) settle(g, now)
      else {
        g.plays = []
        phase(g, 'play', now, g.solo ? 0 : 35000)
      }
      break
    default:
      return false
  }
  return true
}
export function view(g, s) {
  const { hands, deck, bottom, ...data } = g
  const pickup = g.phase === 'bury' && s === g.dealer ? hands[s].slice(-4) : []
  return {
    ...data,
    pickup,
    hand: sortHand(hands[s], g.trump),
    counts: hands.map((h) => h.length),
    bottom: g.phase === 'end' || s === g.dealer ? bottom : [],
    canCut: canCut(g, s),
  }
}
