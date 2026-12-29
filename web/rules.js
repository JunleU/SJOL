// 0..53 and 54..107 are separate copies. A card id stays stable through a deal.
export const ranks = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K']
export const targets = Array.from({ length: 13 }, (_, i) => i + 1).concat(26)
export const suits = ['♠', '♥', '♣', '♦']
export const suitNames = ['黑桃', '红桃', '梅花', '方块', '主牌']
export const face = (c) => c % 54
export const suit = (c) => Math.floor(face(c) / 13)
export const rank = (c) => face(c) % 13
export const label = (c) =>
  suit(c) === 4 ? (face(c) === 53 ? '大王' : '小王') : suits[suit(c)] + ranks[rank(c)]
export const level = (n) => ranks[n % 13] + (n >= 13 ? '(' + Math.floor(n / 13) + ')' : '')
export const points = (cards) =>
  cards.reduce(
    (n, c) => n + (suit(c) === 4 ? 0 : [9, 12].includes(rank(c)) ? 10 : rank(c) === 4 ? 5 : 0),
    0,
  )
export const kind = (c, t) => (suit(c) === t || [1, 2, 4].includes(rank(c)) ? 4 : suit(c))

// Card power is only compared within one kind. Equal off-suit natural trumps tie.
export function power(c, t) {
  if (suit(c) === 4) return face(c) - 32
  const r = rank(c)
  const natural = { 1: 15, 2: 17, 4: 24 }[r]
  if (natural) return natural + Number(suit(c) === t)
  return r || 13
}
export function sortHand(hand, t) {
  const weight = (c) => (kind(c, t) === 4 ? 500 : (4 - suit(c)) * 100) + 4 * power(c, t) + suit(c)
  return [...hand].sort((a, b) => weight(b) - weight(a) || a - b)
}
export function pairs(hand) {
  const seen = new Map(),
    out = []
  for (const c of hand) {
    const f = face(c)
    if (seen.has(f)) out.push([seen.get(f), c])
    else seen.set(f, c)
  }
  return out
}

// Every legal run uses the same printed suit. Ace can be low OR high, never wrap.
export function runs(hand, t, limit = 13) {
  const map = new Map(pairs(hand).map((p) => [face(p[0]), p]))
  const out = []
  if (limit < 2) return out
  if (map.has(52) && map.has(53)) out.push([...map.get(52), ...map.get(53)])
  for (const [f, p] of map) {
    if (f >= 52) continue
    const cards = [...p]
    for (let i = 1; i < limit && rank(f) + i <= 13 && i < 13; i++) {
      const next = suit(f) * 13 + ((rank(f) + i) % 13)
      if (!map.has(next) || kind(next, t) !== kind(f, t)) break
      cards.push(...map.get(next))
      out.push([...cards])
    }
  }
  return out
}
export function pattern(cards, t) {
  if (!cards.length) return null
  const c = cards[0],
    type = kind(c, t)
  if (cards.length === 1 || (cards.length === 2 && face(c) === face(cards[1]))) {
    return { type, value: power(c, t), name: cards.length === 1 ? '单张' : '对子' }
  }
  if (cards.length % 2 || cards.length < 4) return null
  const run = runs(cards, t).find((x) => x.length === cards.length)
  if (!run) return null
  const start = run[0],
    n = cards.length / 2
  let value = rank(start)
  if (n === 2) {
    if (face(start) === 52) value = 16
    else if (value === 1) value = suit(start) === t ? 15 : 14
  }
  return { type, value, name: n + ' 连拖' }
}

export function winning(plays, t) {
  return plays.reduce((best, p) => {
    const a = pattern(best.cards, t),
      b = pattern(p.cards, t)
    return b && (b.type === a.type ? b.value > a.value : b.type === 4) ? p : best
  })
}

const without = (hand, cards) => hand.filter((c) => !cards.includes(c))
// First preserve the longest possible run, then as many remaining pairs as possible.
function obligation(pool, n, t) {
  const longest = runs(pool, t, n / 2).reduce((m, x) => Math.max(m, x.length), 0)
  return { longest, count: Math.min(n / 2, pairs(pool).length) }
}
export function invalid(hand, cards, lead, t) {
  if (new Set(cards).size !== cards.length || cards.some((c) => !hand.includes(c)))
    return '请选择手里的牌'
  if (!cards.length) return '请先选牌'
  if (!lead) return pattern(cards, t) ? '' : '首出须为单张、对子或同门连拖'
  const n = lead.length,
    k = kind(lead[0], t)
  if (cards.length !== n) return '请跟出 ' + n + ' 张牌'
  const match = (c) => kind(c, t) === k
  const pool = hand.filter(match),
    used = cards.filter(match)
  if (used.length !== Math.min(pool.length, n)) return '请优先跟出' + suitNames[k] + '，不足时须全部跟出'
  if (n > 1) {
    const need = obligation(pool, n, t),
      got = obligation(used, n, t)
    if (got.longest < need.longest) return '须跟出 ' + need.longest / 2 + ' 连拖'
    if (got.count < need.count) return '须跟出 ' + need.count + ' 对' + suitNames[k]
  }
  return ''
}

export function bids(hand, g, seat) {
  if (
    !['deal', 'bid', 'bury'].includes(g.phase) ||
    (g.phase === 'bury' && (g.round === 1 || seat === g.dealer))
  )
    return []
  const top = g.bid
  if (g.round === 1) {
    if (g.called.includes(seat)) return []
    return pairs(hand)
      .filter(([c]) => suit(c) < 4 && (!top || rank(c) > rank(top.card)))
      .map(([card]) => ({ card, double: true, action: '抢庄' }))
  }
  if (top?.double) return []
  const eligible = hand.filter((c) => suit(c) < 4 && rank(c) === g.levels[g.dealer % 2] % 13)
  const out = []
  if (!top)
    for (const card of new Set(eligible.map(face))) out.push({ card, double: false, action: '喊主' })
  for (const [c] of pairs(eligible)) {
    if (g.called.includes(seat) && (seat !== top.seat || face(c) !== face(top.card))) continue
    out.push({ card: face(c), double: true, action: top && seat !== top.seat ? '更主' : '定主' })
  }
  return out
}

export function result(score, first) {
  const change = score >= 80
  const gain = change ? Number(score >= 120) : (score === 0 ? 3 : score < 40 ? 2 : 1) - Number(first)
  return { change, gain }
}

// Shared by the hint button and computer seats. No access to other hands.
export function choices(hand, g, seat) {
  const t = g.trump
  const cost = (c) => power(c, t) + (kind(c, t) === 4 ? 27 : 0)
  const sorted = [...hand].sort((a, b) => cost(a) - cost(b))
  const paired = pairs(sorted)
  if (g.phase === 'bury') {
    const safety = (c) => cost(c) + points([c]) * 4 + (paired.flat().includes(c) ? 15 : 0)
    return [sorted.sort((a, b) => safety(a) - safety(b)).slice(0, 4)]
  }
  const lead = g.plays[0]?.cards
  if (!lead) {
    return [...runs(sorted, t).sort((a, b) => b.length - a.length), ...paired, ...sorted.map((c) => [c])]
  }
  const n = lead.length,
    k = kind(lead[0], t)
  const same = sorted.filter((c) => kind(c, t) === k)
  const best = winning(g.plays, t)
  const partner = seat % 2 === best.seat % 2
  const value = (cards) =>
    cards.reduce((sum, c) => sum + cost(c), 0) + (partner ? -4 : 3) * points(cards)
  const byCost = (a, b) => value(a) - value(b)
  const pool = same.length ? same : sorted
  const exact =
    n === 1
      ? pool.map((c) => [c])
      : n === 2
        ? pairs(pool)
        : runs(pool, t, n / 2).filter((x) => x.length === n)
  const wins = (cards) => winning([best, { seat, cards }], t).seat === seat
  exact.sort((a, b) => (!partner && Number(wins(b)) - Number(wins(a))) || byCost(a, b))
  if (same.length >= n && exact.length) return exact
  const fill = []
  if (same.length < n) fill.push(...same)
  else {
    const longest = runs(same, t, n / 2).sort((a, b) => b.length - a.length || byCost(a, b))[0]
    if (longest) fill.push(...longest)
    fill.push(
      ...pairs(without(same, fill))
        .sort(byCost)
        .flat()
        .slice(0, n - fill.length),
    )
  }
  const rest = without(same.length >= n ? same : sorted, fill).sort((a, b) => byCost([a], [b]))
  fill.push(...rest.slice(0, n - fill.length))
  return !partner && exact.some(wins) ? [...exact, fill] : [fill, ...exact]
}
