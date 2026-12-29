import {
  targets,
  ranks,
  suits,
  rank,
  suit,
  face,
  kind,
  label,
  level,
  points,
  pattern,
  invalid,
  choices,
  bids,
  winning,
} from './rules.js'
import { icon, flourish } from './icons.js'
import { connect } from './connection.js'
import { help } from './help.js'

const $ = (q) => document.querySelector(q)
const root = $('#app'),
  modal = $('#modal')
const esc = (s) =>
  String(s)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
const get = (key, fallback) => JSON.parse(localStorage.getItem('sjol.' + key) || 'null') ?? fallback
const save = (key, val) => localStorage.setItem('sjol.' + key, JSON.stringify(val))
let name = get('name', '闲云客'),
  sound = get('sound', true),
  fast = get('fast', false),
  target = get('target', 12)
let state,
  transmit,
  offset = 0,
  selected = [],
  hint = 0,
  toastTimer,
  context,
  pending
let session = JSON.parse(sessionStorage.getItem('sjol') || 'null')
const me = () => state.players[state.seat]
const player = (i) => esc(state.players[i]?.name || '空位')
const goal = (o) => (o.minutes ? o.minutes + ' 分钟' : '先到 ' + level(o.target) + ' 级')
const targetOptions = () =>
  targets
    .map((n) => `<option value="${n}" ${target === n ? 'selected' : ''}>先到 ${level(n)} 级</option>`)
    .join('')
const artButton = (key, title, svg = '', cls = '') =>
  `<button class="art ${cls}" data-do="${key}"><span>${svg ? icon(svg) : ''}${title}</span></button>`
const button = (key, title, svg = '', cls = '') =>
  `<button class="btn ${cls}" data-do="${key}">${svg ? icon(svg) : ''}${title}</button>`
const circle = (key, title, svg = key) =>
  `<button class="circle" title="${title}" aria-label="${title}" data-do="${key}">${icon(svg)}</button>`
const heading = (text) => `<div class="heading">${flourish}<strong>${text}</strong>${flourish}</div>`
const soundBtn = () => circle('sound', sound ? '关闭音效' : '开启音效', sound ? 'sound' : 'mute')
const bidText = (b) => label(b.card) + (b.double ? ' ×2' : '')
const seats = [0, 1, 2, 3]
const rel = (s) => (s - state.seat + 4) % 4
const abs = (i) => (state.seat + i) % 4
const who = (s) => (s === state.seat ? '你' : player(s))
const team = (s) => (rel(s) % 2 ? '对方' : '我方')
const position = ['我', '右家', '对家', '左家']
const timer = (until) => (until ? `<b class="timer" data-until="${until}"></b>` : '')
const now = () => Date.now() + offset
function toast(msg) {
  const box = $('#toast')
  ;(modal.open ? modal : document.body).append(box)
  box.textContent = msg
  $('#toast').classList.add('show')
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => $('#toast').classList.remove('show'), 2500)
}
function tone(frequency = 480, duration = 0.08) {
  if (!sound || !context) return
  const osc = context.createOscillator(),
    gain = context.createGain(),
    t = context.currentTime
  osc.frequency.value = frequency
  osc.frequency.exponentialRampToValueAtTime(frequency * 0.78, t + duration)
  gain.gain.setValueAtTime(0.055, t)
  gain.gain.exponentialRampToValueAtTime(0.0001, t + duration)
  osc.connect(gain).connect(context.destination)
  osc.start()
  osc.stop(t + duration)
}
function home() {
  root.className = 'home'
  root.innerHTML = `<header>
    <button class="profile" data-do="profile"><img src="/art/player.webp" alt=""><span>${esc(name)}</span>${icon('edit')}</button>
    <nav>${soundBtn()}${circle('settings', '设置', 'gear')}</nav>
    </header>
    <section class="hero">
      <img class="title" src="/art/title.webp" alt="升级">
      ${heading('双副牌 · 四人对战')}
      <img src="/art/fan.webp" alt="" class="fan" draggable="false">
      <div class="actions">
        ${artButton('quick', '快速开始', 'play', 'red primary')}
        ${artButton('create', '创建房间', 'add')}
        ${artButton('join', '加入房间', 'join')}
      </div>
      <footer>${button('rules', '玩法规则', 'book')}<i></i>${button('records', '我的战绩', 'trophy')}</footer>
    </section>`
}
function show(title, body, key = '') {
  document.body.append($('#toast'))
  modal.dataset.key = key
  modal.innerHTML = circle('close', '关闭') + heading(title) + '<div class="content">' + body + '</div>'
  if (!modal.open) modal.showModal()
  modal.scrollTop = 0
  modal.querySelector('input:not([type=checkbox])')?.focus()
}
function confirmAction(title, text, action, ok) {
  show(
    title,
    `<p>${text}</p><div class="row">${button('close', '取消')}${button(action, ok, '', 'red')}</div>`,
  )
}
modal.addEventListener('close', () => document.body.append($('#toast')))
function settings() {
  const g = state?.game
  show(
    '设置',
    `<label>游戏音效<input id="sound" type="checkbox" ${sound ? 'checked' : ''}></label>
    ${
      !state
        ? `<label>快速开始目标<select id="target">${targetOptions()}</select></label>
      <label>加快发牌与电脑出牌<input id="fast" type="checkbox" ${fast ? 'checked' : ''}></label>`
        : ''
    }
    ${
      g
        ? `<p>本场 · ${goal(g)} · ${g.fast ? '快速' : '标准'}节奏</p>${button('rules', '玩法规则', 'book')}
    ${['bury', 'play', 'trick'].includes(g.phase) ? button('foul', '我方犯规认罚') : ''}
    ${button('exit', '离开牌桌', 'back')}`
        : artButton('close', '完成')
    }`,
  )
}
function createRoom() {
  show(
    '创建房间',
    `<label>胜负条件<select id="condition">${targetOptions()}${[10, 20, 30, 60].map((n) => `<option value="-${n}">限时 ${n} 分钟</option>`).join('')}</select></label>
    <label>加快发牌与电脑出牌<input id="speed" type="checkbox" ${fast ? 'checked' : ''}></label>
    <p>分享房间号邀请好友，面对面为队友。开局时，电脑会补齐空位。</p>${artButton('make', '创建房间', 'add', 'red')}`,
  )
}
function join(code = '') {
  show(
    '加入房间',
    `<form data-submit="enter"><label>六位房间号</label><input id="code" aria-label="房间号" inputmode="numeric" required pattern="[0-9]{6}" maxlength="6" placeholder="请输入房间号" value="${esc(code)}">${artButton('enter', '加入房间', 'join', 'red')}</form>`,
  )
}
function lobby() {
  const host = state.seat === state.host
  root.className = 'home waiting'
  root.innerHTML = `<header>${circle('exit', '离开房间', 'back')}<nav>${soundBtn()}${circle('rules', '玩法规则', 'book')}</nav></header>
    <section class="paper">${heading('好友房')}
    <button class="roomcode" data-do="copy">房间号 <b>${state.code}</b>${icon('copy')}</button>
    <p>${goal(state.options)} · ${state.options.fast ? '快速' : '标准'}节奏 · 对面是队友</p>
    <div class="seats">${seats
      .map((i) => {
        const s = abs(i),
          p = state.players[s]
        return `<button data-do="move:${s}" class="lobbyseat p${i}" ${p ? 'disabled' : ''}>${p ? portrait(s) : icon('add')}<b>${p ? player(s) : '坐这里'}</b><small>${position[i]}${s === state.host ? ' · 房主' : ''}${p && !p.online ? ' · 离线' : ''}</small></button>`
      })
      .join('')}<span>逆时针 ↺</span></div>
    <label>首局洗牌<select id="shuffler" ${host ? '' : 'disabled'}>${seats.map((s) => `<option value="${s}" ${state.options.shuffler === s ? 'selected' : ''}>${position[rel(s)]} · ${state.players[s] ? player(s) : '空位'}</option>`).join('')}</select></label>
    ${host ? artButton('start', '开始对局', 'play', 'red') : '<p>等待房主开始…</p>'}
    <small>空位由电脑补齐</small></section>`
}
function portrait(s) {
  const pic = rel(s)
  return `<img class="avatar" src="/art/${pic ? 'seat' + pic : 'player'}.webp" alt="">`
}
function records() {
  const rows = get('records', [])
  show(
    '我的战绩',
    rows.length
      ? `<p>最近 ${rows.length} 局 · 本机记录</p>${rows.map((r) => `<div class="record"><div>${esc(r.mode)} · ${esc(r.side)}<small>${esc(r.date)}</small></div><div>逮 ${r.score} 分<b>${esc(r.text)}</b></div></div>`).join('')}`
      : '<div class="empty">' +
          icon('trophy') +
          '<h3>还没有对局记录</h3><p>完成一局后，你的战绩会保存在这里。</p></div>',
  )
}
function record(g) {
  const id = state.code + ':' + g.since,
    rows = get('records', [])
  if (rows.some((r) => r.id === id)) return
  const o = g.outcome
  rows.unshift({
    id,
    mode: g.solo ? '人机' : '好友',
    side: rel(g.dealer) % 2 ? '逮分' : '跑分',
    score: o.score,
    date: new Date().toLocaleString('zh-CN', {
      month: 'numeric',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }),
    text: team(o.nextDealer) + (o.change ? '换庄' : '守庄') + (o.gain ? ' +' + o.gain + ' 级' : ''),
  })
  save('records', rows.slice(0, 50))
}
function smallCard(c, t, id = false) {
  const f = face(c),
    s = suit(c),
    joker = s === 4,
    red = s % 2 === 1 || f === 53
  const mark = joker ? '♛' : suits[s]
  const v = joker ? (red ? '大' : '小') : ranks[rank(c)]
  const pts = points([c])
  return `<${id ? 'button' : 'span'} class="card ${joker ? 'joker' : ''} ${red ? 'ruby' : ''} ${kind(c, t) === 4 ? 'trump' : ''} ${selected.includes(c) && id ? 'selected' : ''}" ${id ? 'data-card="' + c + '" aria-pressed="' + selected.includes(c) + '"' : ''} aria-label="${label(c)}">
    <span class="index"><b>${v}</b>${joker ? '王' : mark}</span><i>${mark}</i>${pts ? '<small>' + pts + '</small>' : ''}
    </${id ? 'button' : 'span'}>`
}
function spread(cards, t) {
  if (cards.length > 4 && (cards.length > 8 || window.innerWidth < 880)) {
    return `<div class="compact">${cards.map((c) => `<span class="${suit(c) % 2 === 1 || face(c) === 53 ? 'ruby' : ''}">${label(c)}</span>`).join('')}</div>`
  }
  return `<div class="spread" style="--count:${cards.length}">${cards.map((c) => smallCard(c, t)).join('')}</div>`
}
function tracker(g) {
  const current =
    g.phase === 'play' && g.plays.length
      ? '<h3>本轮已出</h3>' +
        g.plays.map((p) => `<p>${who(p.seat)}　${p.cards.map(label).join(' ')}</p>`).join('')
      : ''
  show(
    '出牌记录',
    `${current}<p>逮分方 · ${g.score} 分</p>
    <div class="tags">${g.captures.map((c) => '<span>' + label(c) + '</span>').join('') || '尚未逮分'}</div>
    ${g.bottom.length ? '<h3>底牌 · ' + points(g.bottom) + ' 分</h3>' + spread(g.bottom, g.trump) : ''}
    ${
      g.history.length
        ? [...g.history]
            .reverse()
            .map(
              (h, i) =>
                `<details ${i === 0 ? 'open' : ''}><summary>第 ${g.history.length - i} 轮 · ${who(h.winner)}${h.captured ? ' 逮' : ' 跑'} ${h.sum} 分</summary>${h.plays.map((p) => `<p>${who(p.seat)}　${p.cards.map(label).join(' ')}</p>`).join('')}</details>`,
            )
            .join('')
        : '<p>每轮结束后可查看四家的出牌。</p>'
    }`,
    'tracker',
  )
}
function resultView(g) {
  const o = g.outcome,
    h = g.history.at(-1)
  const title = o.finished
    ? o.winner < 0
      ? '平局'
      : team(o.winner) + '获胜'
    : '第 ' + g.round + ' 局结算'
  return `<section class="paper result">${heading(title)}
  <p>${o.foul !== null ? who(o.foul) + '认罚 · 判' : ''}逮分方得分</p>
  <strong class="score">${o.score}</strong>
  <h3>${team(o.nextDealer)}${o.change ? '换庄' : '守庄'}${o.gain ? ' · 升 ' + o.gain + ' 级' : ''}</h3>
  <p>我方 ${level(g.levels[state.seat % 2])}　·　对方 ${level(g.levels[abs(1) % 2])}</p>
  ${g.bottom.length ? `<small>底牌 ${points(g.bottom)} 分　${h?.multiplier ? '扣底 × ' + h.multiplier + '（' + (h.captured ? '逮' : '跑') + h.bonus + ' 分）' : '未扣底'}</small>${spread(g.bottom, g.trump)}` : ''}
  ${o.finished ? '' : `<p>下局由 ${who(o.nextDealer)} 坐庄</p>`}
  ${g.ready.includes(state.seat) ? '<p>等待其他玩家准备…</p>' : artButton('ready', o.finished ? '再来一场' : '下一局', 'play', 'red')}
  <div class="row">${button('exit', '回大厅', 'back')}${button('tracker', '回顾', 'history')}</div></section>`
}
function seatView(g, s) {
  const p = state.players[s],
    i = rel(s)
  const active = g.turn === s && ['bury', 'play', 'trick'].includes(g.phase)
  const before = g.round === 1 && ['cut', 'deal', 'bid'].includes(g.phase)
  return `<div class="seat p${i} ${active ? 'active' : ''}">
    <div class="head">${portrait(s)}${s === g.dealer ? '<b>' + (before ? '洗' : '庄') + '</b>' : ''}</div>
    <div><strong>${player(s)}</strong>
      <small>${p.bot ? '电脑' : p.online ? (p.auto ? '托管' : position[i]) : '离线'} · ${g.counts[s]} 张</small></div>
    </div>`
}
function field(g) {
  if (g.phase === 'cut') {
    return `<div class="middle"><div class="deck"></div><h2>${who(g.dealer)}洗牌 · 幺牌 ${timer(g.until)}</h2>
      ${
        g.canCut
          ? `<label>移动上方 <b id="amount">54</b> 张</label><input id="cut" type="range" min="1" max="107" value="54">
      <div class="row">${button('skip', '不切')}${button('cut', '切牌', '', 'red')}</div>`
          : '<p>等待其他玩家切牌</p>'
      }</div>`
  }
  if (g.phase === 'bury' && state.seat === g.dealer) {
    return `<div class="middle pickup">${spread(g.pickup, g.trump)}
      <h2>已取底 · 请扣 4 张</h2>
      <p>${g.bid ? who(g.bid.seat) + ' · ' + g.bid.action + ' ' + bidText(g.bid) : '暂无主花色'}</p></div>`
  }
  if (['deal', 'bid', 'bury'].includes(g.phase)) {
    const title =
      g.phase === 'deal'
        ? '正在发牌 · ' + g.hand.length + ' / 26'
        : g.phase === 'bid'
          ? (g.round === 1 ? '首局抢庄' : '喊主') + ' ' + timer(g.until)
          : who(g.dealer) + '正在扣底 ' + timer(g.until)
    return `<div class="middle">
      ${g.bid ? `<div class="bidcard">${smallCard(g.bid.card, g.trump)}${g.bid.double ? smallCard(g.bid.card, g.trump) : ''}</div>` : '<div class="deck"></div>'}
      <h2>${title}</h2>
      <p>${g.bid ? who(g.bid.seat) + ' · ' + g.bid.action + ' ' + bidText(g.bid) : g.phase === 'bury' ? '暂无主花色' : g.round === 1 ? '亮一对抢庄，K 最大' : '亮 ' + level(g.levels[g.dealer % 2]) + ' 喊主'}</p>
    </div>`
  }
  const winner = g.plays.length ? winning(g.plays, g.trump).seat : -1
  return (
    g.plays
      .map(
        (p) =>
          `<div class="played p${rel(p.seat)} ${winner === p.seat ? 'high' : ''}">${spread(p.cards, g.trump)}</div>`,
      )
      .join('') +
    `<div class="centertext">${g.phase === 'trick' ? who(g.turn) + (g.history.at(-1).captured ? ' 逮 ' : ' 跑 ') + g.history.at(-1).sum + ' 分' : g.plays.length ? pattern(g.plays[0].cards, g.trump).name + ' · ' + points(g.plays.flatMap((p) => p.cards)) + ' 分' : who(g.turn) + '领出'}</div>`
  )
}
function controls(g) {
  const mine = g.turn === state.seat
  if (me().auto && g.phase !== 'cut') return button('auto', '取消托管', 'auto', 'red')
  if (g.phase === 'cut') return '<p>从' + (g.round === 1 ? '洗牌者' : '庄家') + '起，逆时针依次摸牌</p>'
  if ((g.phase === 'bury' && mine) || (g.phase === 'play' && mine)) {
    const bury = g.phase === 'bury'
    const err = bury
      ? selected.length !== 4
        ? '请选择 4 张底牌'
        : ''
      : invalid(g.hand, selected, g.plays[0]?.cards, g.trump)
    const prompt = bury
      ? '扣底 ' + selected.length + ' / 4'
      : !selected.length
        ? g.plays.length
          ? '请跟 ' +
            (kind(g.plays[0].cards[0], g.trump) === 4 ? '主牌' : suits[suit(g.plays[0].cards[0])]) +
            ' ' +
            g.plays[0].cards.length +
            ' 张'
          : '请领出'
        : err || pattern(selected, g.trump)?.name || '贴牌'
    return `<div class="prompt">${prompt} ${timer(g.until)}</div><div class="row">
      ${button('undo', '重选', 'undo')}${button('hint', '提示', 'hint')}
      <button data-do="submit" class="btn red" ${err ? 'disabled' : ''}>${bury ? '扣底' : '出牌'}</button></div>`
  }
  if (g.phase === 'bid' && g.passed.includes(state.seat)) return '<p>本次不喊，等待其他玩家</p>'
  if (['deal', 'bid', 'bury'].includes(g.phase)) {
    const options = bids(g.hand, g, state.seat).sort((a, b) => rank(b.card) - rank(a.card))
    const pass = g.phase === 'bid' && options.length && !g.passed.includes(state.seat)
    return `<div class="bidbuttons">${options.map((b) => button('call:' + b.card + ':' + Number(b.double), b.action + ' ' + bidText(b), '', 'red')).join('')}
      ${pass ? button('pass', '不喊') : ''}</div>${!options.length ? '<p>' + (g.phase === 'bury' ? '等待庄家扣底' : g.called.includes(state.seat) ? '已亮牌' : g.phase === 'deal' ? '有可亮的牌时可直接喊牌' : '暂无可亮的牌') + '</p>' : ''}`
  }
  return g.phase === 'play' ? `<p>等待 ${who(g.turn)} 出牌 ${timer(g.until)}</p>` : ''
}
function handView(g) {
  const rows =
    matchMedia('(max-width:870px) and (orientation: portrait)').matches && g.hand.length > 12 ? 2 : 1
  const limit = Math.ceil(g.hand.length / rows)
  return Array.from({ length: rows }, (_, i) => {
    const cards = g.hand.slice(i * limit, (i + 1) * limit)
    return `<div class="handrow" style="--count:${Math.max(1, cards.length)}">${cards.map((c) => smallCard(c, g.trump, true)).join('')}</div>`
  }).join('')
}
function table() {
  const g = state.game
  root.className = 'table'
  if (g.phase === 'end') {
    root.innerHTML = '<div class="shade">' + resultView(g) + '</div>'
    return
  }
  const t = g.trump
  const round = g.history.length + (g.phase === 'trick' ? 0 : 1)
  const waiting = g.round === 1 && ['cut', 'deal', 'bid'].includes(g.phase)
  root.innerHTML = `<header>
    ${circle('exit', '离开牌桌', 'back')}
    <div class="match">第 ${g.round} 局${['play', 'trick'].includes(g.phase) ? ' · 第 ' + round + ' 轮' : ''}
    <small>${g.solo ? '人机对战' : '房间 ' + state.code} · ${g.end ? timer(g.end) : goal(g)}</small></div>
    <nav>${circle('tracker', '出牌记录', 'history')}${circle('rules', '玩法规则', 'book')}${soundBtn()}${circle('settings', '设置', 'gear')}</nav>
    </header>
    <div class="stats">
    <div>主 <b class="${t === 1 || t === 3 ? 'redtext' : ''}">${t < 0 ? (['play', 'trick'].includes(g.phase) || (g.round === 1 && g.phase === 'bury') ? '无' : '待定') : suits[t]}</b></div>
    <div>我方 <b>${level(g.levels[state.seat % 2])}</b></div>
    <div>对方 <b>${level(g.levels[abs(1) % 2])}</b></div>
    <button data-do="tracker">逮分 <b>${g.score}</b></button></div>
    <section class="felt stage-${g.phase}">
      ${seats.map((i) => seatView(g, i)).join('')}
      ${field(g)}
    </section>
    <section class="rail">
      <div class="tools"><b>${waiting ? '首局' : state.seat === g.dealer ? '庄家' : rel(g.dealer) % 2 ? '逮分方' : '跑分方'}</b>
      <button data-do="auto" class="${me().auto ? 'on' : ''}">${icon('auto')}${me().auto ? '接手' : '托管'}</button></div>
      <div id="controls">${controls(g)}</div>
      <div id="hand">${handView(g)}</div>
    </section>`
  updateTimers()
}
function updateTimers() {
  for (const e of root.querySelectorAll('[data-until]')) {
    const n = Math.max(0, Math.ceil((Number(e.dataset.until) - now()) / 1000))
    e.textContent = n > 60 ? Math.floor(n / 60) + ':' + String(n % 60).padStart(2, '0') : n + 's'
  }
}
setInterval(updateTimers, 250)
function sync(next) {
  const g = next.game,
    prev = state?.game
  const changed = prev?.phase !== g?.phase || prev?.turn !== g?.turn || prev?.round !== g?.round
  if (!state || (!prev && g) || (g?.phase === 'end' && changed) || (prev?.phase === 'end' && changed))
    modal.close()
  if (changed) {
    const keepSelection = prev?.phase === 'play' && g?.phase === 'play' && prev.turn !== next.seat
    selected = keepSelection ? selected.filter((c) => g.hand.includes(c)) : []
    hint = 0
    if (g?.phase === 'play' && g.turn === next.seat) tone(760, 0.19)
    else if (g?.phase === 'end') tone(860, 0.35)
    else tone(220)
  }
  if (g?.phase === 'deal') tone(180, 0.04)
  if (g?.phase === 'deal' && prev?.phase === 'cut' && g.cut)
    toast(g.cut.n ? next.players[g.cut.seat].name + ' 切了 ' + g.cut.n + ' 张' : '不切牌，开始发牌')
  state = next
  offset = state.now - Date.now()
  session = { type: 'resume', code: next.code, token: next.token }
  sessionStorage.setItem('sjol', JSON.stringify(session))
  if (g?.phase === 'end') record(g)
  if (g) {
    table()
    if (g.phase === 'play' && g.plays.length && changed)
      root.querySelectorAll('.played')[g.plays.length - 1]?.classList.add('fresh')
  } else lobby()
}
function reset() {
  selected = []
  hint = 0
  state = session = pending = null
  sessionStorage.removeItem('sjol')
  modal.close()
  home()
}
function send(type, more = {}) {
  if (!transmit) {
    if (['create', 'join'].includes(type)) pending = { type, ...more }
    else toast('连接恢复后请重试')
    return
  }
  transmit({ type, ...more })
}
function ready(sender) {
  transmit = sender
  document.body.classList.remove('offline')
  if (session) send('resume', session)
  else if (pending) {
    send(pending.type, pending)
    pending = null
  }
}
function receive(msg) {
  if (msg.type === 'state') sync(msg)
  else if (msg.type === 'error') toast(msg.message)
  else {
    reset()
    if (msg.type === 'expired') toast('原房间已关闭')
  }
}
function redrawHand() {
  const g = state.game
  for (const el of root.querySelectorAll('[data-card]')) {
    const on = selected.includes(Number(el.dataset.card))
    el.classList.toggle('selected', on)
    el.setAttribute('aria-pressed', on)
  }
  $('#controls').innerHTML = controls(g)
  updateTimers()
}
let drag = null
function toggle(c, add) {
  selected = selected.filter((x) => x !== c)
  if (add) selected.push(c)
  hint = 0
  tone(410)
  redrawHand()
}
document.addEventListener('pointerdown', (e) => {
  const quickAction = e.target.closest('[data-do^="call:"], [data-do="pass"]')
  if (quickAction && e.button === 0) {
    action(quickAction.dataset.do)
    return
  }
  const el = e.target.closest('[data-card]')
  if (!el || e.button !== 0) return
  const c = Number(el.dataset.card)
  drag = { add: !selected.includes(c), seen: new Set([c]), id: e.pointerId }
  toggle(c, drag.add)
})
document.addEventListener('pointermove', (e) => {
  if (drag?.id !== e.pointerId) return
  const el = document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-card]')
  if (!el) return
  const c = Number(el.dataset.card)
  if (!drag.seen.has(c)) {
    drag.seen.add(c)
    toggle(c, drag.add)
  }
})
for (const key of ['pointerup', 'pointercancel']) document.addEventListener(key, () => (drag = null))
document.addEventListener('submit', (e) => {
  e.preventDefault()
  action(e.target.dataset.submit)
})
document.addEventListener('click', (e) => {
  const el = e.target.closest('button')
  if (!el || el.form) return
  if (e.detail === 0 && el.hasAttribute('data-card')) {
    const c = Number(el.dataset.card)
    toggle(c, !selected.includes(c))
  }
  if (!el.dataset.do || (e.detail > 0 && el.matches('[data-do^="call:"], [data-do="pass"]'))) return
  if (!context && window.AudioContext) context = new AudioContext()
  if (context?.state === 'suspended') context.resume()
  tone()
  action(el.dataset.do)
})
document.addEventListener('input', (e) => {
  if (e.target.id === 'cut') $('#amount').textContent = e.target.value
})
document.addEventListener('change', (e) => {
  const el = e.target
  if (el.id === 'target') save('target', (target = Number(el.value)))
  if (el.id === 'sound') {
    save('sound', (sound = el.checked))
    const btn = $('[data-do=sound]')
    if (btn) btn.outerHTML = soundBtn()
  }
  if (el.id === 'fast') save('fast', (fast = el.checked))
  if (el.id === 'shuffler') send('shuffle', { seat: Number(el.value) })
})
function action(key) {
  const [a, b, c] = key.split(':')
  const g = state?.game
  switch (a) {
    case 'profile':
      show(
        '我的昵称',
        `<form data-submit="save"><input id="name" required aria-label="昵称" maxlength="10" value="${esc(name)}" placeholder="输入昵称">${artButton('save', '保存')}</form>`,
      )
      break
    case 'save':
      if (!$('#name').value.trim()) return toast('请输入昵称')
      save('name', (name = $('#name').value.trim()))
      modal.close()
      home()
      break
    case 'close':
      modal.close()
      break
    case 'quick':
      send('create', { name, solo: true, fast, target })
      break
    case 'create':
      createRoom()
      break
    case 'make': {
      const n = Number($('#condition').value)
      send('create', { name, target: n, minutes: -n, fast: $('#speed').checked })
      break
    }
    case 'join':
      join()
      break
    case 'enter':
      send('join', { code: $('#code').value, name })
      break
    case 'copy':
      navigator.clipboard?.writeText(state.code).then(
        () => toast('房间号已复制'),
        () => toast('房间号 ' + state.code),
      ) ?? toast('房间号 ' + state.code)
      break
    case 'move':
      send(a, { seat: Number(b) })
      break
    case 'exit':
      if (g?.phase === 'end' || (!g && state.players.filter(Boolean).length === 1)) send('quit')
      else
        confirmAction(
          '离开牌桌',
          state.options.solo ? '离开后本场进度将丢失。' : '离开后座位将让出，对局中由电脑接替。',
          'quit',
          '确认离开',
        )
      break
    case 'sound':
      save('sound', (sound = !sound))
      $('[data-do=sound]').outerHTML = soundBtn()
      if (sound) tone()
      break
    case 'settings':
      settings()
      break
    case 'rules':
      show('玩法规则', help)
      break
    case 'records':
      records()
      break
    case 'tracker':
      tracker(g)
      break
    case 'auto':
      send(a, { on: !me().auto })
      break
    case 'cut':
    case 'skip':
      send('cut', { n: a === 'cut' ? Number($('#cut').value) : 0 })
      break
    case 'call':
      send(a, { card: Number(b), double: c === '1' })
      break
    case 'undo':
      selected = []
      hint = 0
      redrawHand()
      break
    case 'hint': {
      const options = choices(g.hand, g, state.seat)
      selected = [...options[hint++ % options.length]]
      redrawHand()
      break
    }
    case 'submit':
      send(g.phase, { cards: selected })
      break
    case 'foul':
      confirmAction(
        '确认我方犯规',
        '仅在我方确实违规时使用。本局将立即结束，按我方犯规结算。',
        'accept',
        '认罚',
      )
      break
    case 'accept':
      modal.close()
      send('foul')
      break
    case 'start':
    case 'ready':
    case 'quit':
    case 'pass':
      send(a)
      break
  }
}
window.addEventListener('resize', () => {
  if (state?.game && state.game.phase !== 'end') table()
})
home()
connect({
  ready,
  receive,
  offline() {
    transmit = null
    document.body.classList.add('offline')
  },
})
