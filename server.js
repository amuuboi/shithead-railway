/**
 * server.js — Shithead Multiplayer Card Game Server
 * ─────────────────────────────────────────────────
 * Dev:  npm run dev  → http://localhost:3000
 * Prod: npm run build && npm start
 *
 * Architecture:
 *  - Express serves static files (prod) or proxies Vite (dev)
 *  - Socket.IO on same HTTP server handles all real-time events
 *  - All game state lives here; clients receive projected views
 *  - CPU bots run as timed callbacks inside the process
 */

const express    = require('express')
const http       = require('http')
const { Server } = require('socket.io')
const path       = require('path')

const app        = express()
const httpServer = http.createServer(app)
const io         = new Server(httpServer, { cors: { origin: '*' } })

// ─── Constants ────────────────────────────────────────────────────────────────
const SUITS    = ['♠','♥','♦','♣']
const RANKS    = ['4','5','6','7','8','9','10','J','Q','K','A','2','3']
const RANK_VAL = { '4':4,'5':5,'6':6,'7':7,'8':8,'9':9,'10':10,'J':11,'Q':12,'K':13,'A':14,'2':15,'3':0 }
const MAX_HAND    = 3
const MAX_PLAYERS = 5
const MIN_PLAYERS = 2
const BOT_DELAY_MS = 1100   // how long bots "think"

// ─── Rooms store ──────────────────────────────────────────────────────────────
const rooms = new Map()   // roomId → Room

// ─── Deck helpers ─────────────────────────────────────────────────────────────
function makeDeck () {
  const d = []
  for (const s of SUITS) {
    for (const r of RANKS.slice(0, 11)) d.push({ r, s })  // 4–A
    d.push({ r:'2', s })
    d.push({ r:'3', s })
  }
  return shuffle(d)
}

function shuffle (arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]]
  }
  return arr
}

// ─── Game rule helpers ────────────────────────────────────────────────────────
function getTopEffective (pile) {
  for (let i = pile.length - 1; i >= 0; i--) {
    if (pile[i].r !== '3') return pile[i]
  }
  return null
}

function isLowerMode (pile) {
  for (let i = pile.length - 1; i >= 0; i--) {
    if (pile[i].r === '3') continue
    return pile[i].r === '7'
  }
  return false
}

function canPlay (card, pile) {
  const top   = getTopEffective(pile)
  const lower = isLowerMode(pile)
  const r = card.r
  if (r === '2' || r === '3' || r === '10') return true
  if (!top) return true
  const myV  = RANK_VAL[r]  || 0
  const topV = RANK_VAL[top.r] || 0
  return lower ? myV <= topV : myV >= topV
}

function checkFourOfKind (pile) {
  if (pile.length < 4) return false
  const last4 = pile.slice(-4)
  return last4.every(c => c.r === last4[0].r)
}

function currentPhase (player) {
  if (player.hand.length > 0)             return 'hand'
  if (player.faceup.some(Boolean))        return 'faceup'
  return 'facedown'
}

function isFinished (player) {
  return (
    player.hand.length === 0 &&
    player.faceup.every(c => !c) &&
    player.facedown.every(c => !c)
  )
}

function topUpHand (player, deck) {
  while (player.hand.length < MAX_HAND && deck.length > 0) {
    player.hand.push(deck.pop())
  }
}

// ─── Room helpers ─────────────────────────────────────────────────────────────
function addLog (room, msg, important = false) {
  room.log.unshift({ msg, important, t: Date.now() })
  if (room.log.length > 40) room.log.pop()
}

function dealGame (room) {
  const deck = makeDeck()
  for (const p of room.players) {
    p.facedown = [deck.pop(), deck.pop(), deck.pop()]
    p.faceup   = [deck.pop(), deck.pop(), deck.pop()]
    p.hand     = [deck.pop(), deck.pop(), deck.pop()]
    p.done     = false
    p.rank     = null
    p.taunt    = ''
  }
  room.deck        = deck
  room.pile        = []
  room.turn        = 0
  room.round       = 1
  room.phase       = 'swap'
  room.swapReady   = new Set()
  room.log         = []
  room.finishOrder = []
}

// ─── State projection (hide secret info) ─────────────────────────────────────
function projectState (room, forId) {
  return {
    roomId:      room.id,
    phase:       room.phase,
    turn:        room.turn,
    round:       room.round,
    deckCount:   room.deck.length,
    pile:        room.pile,
    log:         room.log.slice(0, 20),
    finishOrder: room.finishOrder,
    swapReady:   [...room.swapReady],
    players: room.players.map((p, i) => ({
      id:        p.id,
      name:      p.name,
      tag:       `P${i + 1}`,
      isMe:      p.id === forId,
      isBot:     p.isBot || false,
      done:      p.done,
      rank:      p.rank,
      taunt:     p.taunt || '',
      facedown:  p.facedown.map(c => c ? {} : null),           // always hidden
      faceup:    p.faceup,                                      // always visible
      hand:      p.id === forId ? p.hand : p.hand.map(() => ({})), // hidden for others
      handCount: p.hand.length,
      phase:     currentPhase(p)
    }))
  }
}

function broadcast (room) {
  for (const p of room.players) {
    if (!p.isBot) io.to(p.id).emit('state', projectState(room, p.id))
  }
}

// ─── Turn advancement ─────────────────────────────────────────────────────────
function advanceTurn (room, sameTurn = false) {
  if (sameTurn) return
  const n = room.players.length
  let next  = (room.turn + 1) % n
  let loops = 0
  while (room.players[next].done && loops < n) {
    next = (next + 1) % n
    loops++
  }
  room.turn = next
  room.round++
}

// ─── Check win condition ──────────────────────────────────────────────────────
function checkFinished (room) {
  for (const p of room.players) {
    if (!p.done && isFinished(p) && room.deck.length === 0) {
      p.done = true
      p.rank = room.finishOrder.length + 1
      room.finishOrder.push(p.id)
      addLog(room, `🏆 ${p.name} finished in position #${p.rank}!`, true)
    }
  }
  const active = room.players.filter(p => !p.done)
  if (active.length <= 1 && room.players.length >= 2) {
    if (active.length === 1) {
      active[0].done = true
      active[0].rank = room.players.length
      room.finishOrder.push(active[0].id)
      addLog(room, `💩 ${active[0].name} is the SHITHEAD!`, true)
    }
    room.phase = 'finished'
    clearBotTimer(room)
  }
}

// ─── Burn helper ─────────────────────────────────────────────────────────────
function executeBurn (room) {
  addLog(room, '🔥 BURN! Pile cleared!', true)
  room.pile = []
  topUpHand(room.players[room.turn], room.deck)
  // same player goes again — do NOT advance turn
  broadcast(room)
  scheduleBot(room)
}

// ─── Core play action (used by both humans and bots) ─────────────────────────
function executePlay (room, playerIdx, cards) {
  const player = room.players[playerIdx]

  if (!cards.every(c => c.r === cards[0].r))    return { error: 'Cards must share rank' }
  if (!canPlay(cards[0], room.pile))             return { error: 'Cannot play that card' }

  const ph = currentPhase(player)

  if (ph === 'hand') {
    for (const c of cards) {
      const i = player.hand.findIndex(h => h && h.r === c.r && h.s === c.s)
      if (i === -1) return { error: 'Card not in hand' }
      player.hand.splice(i, 1)
    }
  } else if (ph === 'faceup') {
    const c = cards[0]
    const i = player.faceup.findIndex(f => f && f.r === c.r && f.s === c.s)
    if (i === -1) return { error: 'Card not in face-up' }
    player.faceup[i] = null
  } else {
    return { error: 'Use playFacedown for face-down phase' }
  }

  room.pile.push(...cards)
  addLog(room, `${player.name} plays ${cards.map(c => c.r + c.s).join(', ')}`)

  if (cards[0].r === '10' || checkFourOfKind(room.pile)) {
    executeBurn(room)
    return {}
  }

  topUpHand(player, room.deck)
  advanceTurn(room)
  checkFinished(room)
  broadcast(room)
  scheduleBot(room)
  return {}
}

function executeFacedown (room, playerIdx, cardIdx) {
  const player = room.players[playerIdx]
  if (currentPhase(player) !== 'facedown') return { error: 'Not in facedown phase' }

  const card = player.facedown[cardIdx]
  if (!card) return { error: 'No card at that slot' }

  // Reveal it — push to pile first, then check if valid against PREVIOUS top
  const prevPile = room.pile.slice()  // pile before this card
  player.facedown[cardIdx] = null
  room.pile.push(card)

  addLog(room, `${player.name} flips face-down: ${card.r}${card.s}`)

  if (!canPlay(card, prevPile)) {
    // invalid — pick up whole pile
    player.hand.push(...room.pile)
    room.pile = []
    addLog(room, `${player.name} can't play it — picks up the pile! (${player.hand.length} cards)`, true)
    advanceTurn(room)
    broadcast(room)
    scheduleBot(room)
    return {}
  }

  if (card.r === '10' || checkFourOfKind(room.pile)) {
    executeBurn(room)
    return {}
  }

  topUpHand(player, room.deck)
  advanceTurn(room)
  checkFinished(room)
  broadcast(room)
  scheduleBot(room)
  return {}
}

function executePickup (room, playerIdx) {
  const player = room.players[playerIdx]
  player.hand.push(...room.pile)
  room.pile = []
  addLog(room, `${player.name} picks up the pile! (${player.hand.length} cards)`, true)
  advanceTurn(room)
  broadcast(room)
  scheduleBot(room)
  return {}
}

function executeDraw (room, playerIdx) {
  const player = room.players[playerIdx]
  if (room.deck.length === 0) return { error: 'Deck empty' }
  player.hand.push(room.deck.pop())
  addLog(room, `${player.name} draws a card.`)
  advanceTurn(room)
  broadcast(room)
  scheduleBot(room)
  return {}
}

// ─── Bot AI ───────────────────────────────────────────────────────────────────
const BOT_TAUNTS = ['Easy 😏','Git gud!','Too slow!','💩 incoming!','GG EZ','Calculated.']

function clearBotTimer (room) {
  if (room._botTimer) { clearTimeout(room._botTimer); room._botTimer = null }
}

function scheduleBot (room) {
  clearBotTimer(room)
  if (room.phase !== 'play') return
  const player = room.players[room.turn]
  if (!player || !player.isBot || player.done) return

  room._botTimer = setTimeout(() => doBotTurn(room), BOT_DELAY_MS)
}

function doBotTurn (room) {
  if (room.phase !== 'play') return
  const idx    = room.turn
  const player = room.players[idx]
  if (!player || !player.isBot || player.done) return

  const ph     = currentPhase(player)
  const lower  = isLowerMode(room.pile)

  // ── Face-down phase ──
  if (ph === 'facedown') {
    const slots = player.facedown.map((c, i) => ({ c, i })).filter(x => x.c)
    if (!slots.length) { advanceTurn(room); broadcast(room); scheduleBot(room); return }
    const pick = slots[Math.floor(Math.random() * slots.length)]
    executeFacedown(room, idx, pick.i)
    return
  }

  // ── Hand / face-up phase ──
  const src = ph === 'hand' ? player.hand : player.faceup.filter(Boolean)

  const playable = src.filter(c => c && canPlay(c, room.pile))

  if (!playable.length) {
    // can't play — draw or pickup
    if (ph === 'hand' && room.deck.length > 0) {
      executeDraw(room, idx)
    } else {
      executePickup(room, idx)
    }
    return
  }

  // Pick best card: prefer 10 (burn), then 2 (reset), then lowest/highest
  const burns = playable.filter(c => c.r === '10')
  const resets = playable.filter(c => c.r === '2')
  let chosen
  if (burns.length)  chosen = burns[0]
  else if (resets.length) chosen = resets[0]
  else if (lower)    chosen = playable.reduce((a, b) => RANK_VAL[a.r] > RANK_VAL[b.r] ? a : b)
  else               chosen = playable.reduce((a, b) => RANK_VAL[a.r] < RANK_VAL[b.r] ? a : b)

  // Play multiples of same rank if possible
  const multiples = playable.filter(c => c.r === chosen.r)
  const toPlay = multiples.length > 1 && Math.random() < 0.5
    ? multiples.slice(0, Math.min(multiples.length, 2))
    : [chosen]

  // Occasional taunt
  if (Math.random() < 0.18) {
    player.taunt = BOT_TAUNTS[Math.floor(Math.random() * BOT_TAUNTS.length)]
    addLog(room, `${player.name}: "${player.taunt}"`)
    setTimeout(() => { player.taunt = ''; broadcast(room) }, 3000)
  }

  executePlay(room, idx, toPlay)
}

// ─── Bot swap (instant — bots don't swap, they play what they're dealt) ───────
function botDoSwap (room) {
  // Simple heuristic: swap lowest hand cards with highest face-up cards
  for (const player of room.players) {
    if (!player.isBot) continue
    // Find highest faceup card
    let bestFu = -1, bestFuVal = -1
    for (let i = 0; i < player.faceup.length; i++) {
      const v = RANK_VAL[player.faceup[i]?.r] || 0
      if (v > bestFuVal) { bestFuVal = v; bestFu = i }
    }
    // Find lowest hand card that's lower than bestFu
    let worstH = -1, worstHVal = 99
    for (let i = 0; i < player.hand.length; i++) {
      const v = RANK_VAL[player.hand[i]?.r] || 0
      if (v < worstHVal && v < bestFuVal) { worstHVal = v; worstH = i }
    }
    if (worstH !== -1 && bestFu !== -1) {
      const tmp = player.hand[worstH]
      player.hand[worstH] = player.faceup[bestFu]
      player.faceup[bestFu] = tmp
    }
    room.swapReady.add(player.id)
  }
}

// ─── Socket.IO events ─────────────────────────────────────────────────────────
io.on('connection', socket => {
  console.log(`[+] ${socket.id} connected`)

  // ── Create Room ──────────────────────────────────────────────────────────
  socket.on('createRoom', ({ name, bots = 0 }, cb) => {
    const roomId = Math.random().toString(36).slice(2, 7).toUpperCase()
    const room = {
      id:          roomId,
      players:     [],
      deck:        [],
      pile:        [],
      turn:        0,
      round:       1,
      phase:       'lobby',
      swapReady:   new Set(),
      log:         [],
      finishOrder: [],
      _botTimer:   null
    }

    // Human host
    room.players.push({
      id: socket.id, name: name || 'Player 1',
      hand: [], faceup: [], facedown: [],
      done: false, rank: null, taunt: '', isBot: false
    })

    // Add requested bots
    const botNames = ['Sly Bot','RoboKev','Lucky AI','Bluff.exe','CardBot']
    for (let i = 0; i < Math.min(bots, MAX_PLAYERS - 1); i++) {
      room.players.push({
        id:       `bot-${roomId}-${i}`,
        name:     botNames[i] || `Bot ${i+1}`,
        hand: [], faceup: [], facedown: [],
        done: false, rank: null, taunt: '', isBot: true
      })
    }

    rooms.set(roomId, room)
    socket.join(roomId)
    socket.data.roomId = roomId
    addLog(room, `${name} created the room.`)
    broadcast(room)
    cb?.({ roomId })
  })

  // ── Join Room ────────────────────────────────────────────────────────────
  socket.on('joinRoom', ({ roomId, name }, cb) => {
    const room = rooms.get(roomId?.toUpperCase())
    if (!room)                             return cb?.({ error: 'Room not found' })
    if (room.phase !== 'lobby')            return cb?.({ error: 'Game already started' })
    if (room.players.length >= MAX_PLAYERS) return cb?.({ error: 'Room is full (max 5)' })

    room.players.push({
      id: socket.id, name: name || `Player ${room.players.length + 1}`,
      hand: [], faceup: [], facedown: [],
      done: false, rank: null, taunt: '', isBot: false
    })

    socket.join(roomId.toUpperCase())
    socket.data.roomId = roomId.toUpperCase()
    addLog(room, `${name} joined the room.`)
    broadcast(room)
    cb?.({ ok: true })
  })

  // ── Start Game ───────────────────────────────────────────────────────────
  socket.on('startGame', (_, cb) => {
    const room = rooms.get(socket.data.roomId)
    if (!room)                                  return cb?.({ error: 'Not in a room' })
    if (room.players[0].id !== socket.id)       return cb?.({ error: 'Only host can start' })
    if (room.players.length < MIN_PLAYERS)      return cb?.({ error: 'Need at least 2 players' })

    dealGame(room)
    botDoSwap(room)   // bots instantly ready their swaps

    // If ALL players are bots (shouldn't happen but safety net)
    if (room.swapReady.size === room.players.length) {
      room.phase = 'play'
      addLog(room, '▶ Game started!', true)
    } else {
      addLog(room, '🃏 Swap your hand/face-up cards, then click Ready!', true)
    }

    broadcast(room)
    cb?.({ ok: true })
  })

  // ── Swap Cards ───────────────────────────────────────────────────────────
  socket.on('swapCard', ({ handIdx, faceupIdx }) => {
    const room = rooms.get(socket.data.roomId)
    if (!room || room.phase !== 'swap') return
    const player = room.players.find(p => p.id === socket.id)
    if (!player || room.swapReady.has(socket.id)) return

    const h = player.hand[handIdx]
    const f = player.faceup[faceupIdx]
    if (!h || !f) return
    player.hand[handIdx]   = f
    player.faceup[faceupIdx] = h
    broadcast(room)
  })

  // ── Swap Ready ───────────────────────────────────────────────────────────
  socket.on('swapReady', () => {
    const room = rooms.get(socket.data.roomId)
    if (!room || room.phase !== 'swap') return
    const player = room.players.find(p => p.id === socket.id)
    if (!player) return

    room.swapReady.add(socket.id)
    addLog(room, `${player.name} is ready.`)

    const humanCount = room.players.filter(p => !p.isBot).length
    const humanReady = [...room.swapReady].filter(id => !room.players.find(p=>p.id===id)?.isBot).length

    if (humanReady >= humanCount) {
      room.phase = 'play'
      addLog(room, '▶ All players ready — GAME ON!', true)
      broadcast(room)
      scheduleBot(room)
    } else {
      broadcast(room)
    }
  })

  // ── Play Cards ───────────────────────────────────────────────────────────
  socket.on('playCards', ({ cards }, cb) => {
    const room = rooms.get(socket.data.roomId)
    if (!room || room.phase !== 'play') return cb?.({ error: 'Not in play phase' })
    const idx = room.players.findIndex(p => p.id === socket.id)
    if (idx !== room.turn) return cb?.({ error: 'Not your turn' })
    clearBotTimer(room)
    const result = executePlay(room, idx, cards)
    cb?.(result)
  })

  // ── Play Face-Down ───────────────────────────────────────────────────────
  socket.on('playFacedown', ({ cardIdx }, cb) => {
    const room = rooms.get(socket.data.roomId)
    if (!room || room.phase !== 'play') return cb?.({ error: 'Not in play phase' })
    const idx = room.players.findIndex(p => p.id === socket.id)
    if (idx !== room.turn) return cb?.({ error: 'Not your turn' })
    clearBotTimer(room)
    const result = executeFacedown(room, idx, cardIdx)
    cb?.(result)
  })

  // ── Draw Card ────────────────────────────────────────────────────────────
  socket.on('drawCard', (_, cb) => {
    const room = rooms.get(socket.data.roomId)
    if (!room || room.phase !== 'play') return
    const idx = room.players.findIndex(p => p.id === socket.id)
    if (idx !== room.turn) return cb?.({ error: 'Not your turn' })
    clearBotTimer(room)
    const result = executeDraw(room, idx)
    cb?.(result)
  })

  // ── Pick Up Pile ─────────────────────────────────────────────────────────
  socket.on('pickupPile', (_, cb) => {
    const room = rooms.get(socket.data.roomId)
    if (!room || room.phase !== 'play') return
    const idx = room.players.findIndex(p => p.id === socket.id)
    if (idx !== room.turn) return cb?.({ error: 'Not your turn' })
    clearBotTimer(room)
    const result = executePickup(room, idx)
    cb?.(result)
  })

  // ── Taunt ────────────────────────────────────────────────────────────────
  socket.on('taunt', ({ msg }) => {
    const room = rooms.get(socket.data.roomId)
    if (!room) return
    const player = room.players.find(p => p.id === socket.id)
    if (!player) return
    const safe = String(msg).slice(0, 40)
    player.taunt = safe
    addLog(room, `${player.name}: "${safe}"`)
    broadcast(room)
    setTimeout(() => { player.taunt = ''; broadcast(room) }, 3000)
  })

  // ── Restart ──────────────────────────────────────────────────────────────
  socket.on('restartGame', () => {
    const room = rooms.get(socket.data.roomId)
    if (!room) return
    if (room.players[0].id !== socket.id) return   // only host
    clearBotTimer(room)
    dealGame(room)
    botDoSwap(room)
    addLog(room, '🔄 New game! Swap your cards.', true)
    broadcast(room)
  })

  // ── Disconnect ───────────────────────────────────────────────────────────
  socket.on('disconnect', () => {
    console.log(`[-] ${socket.id} disconnected`)
    const roomId = socket.data.roomId
    if (!roomId) return
    const room = rooms.get(roomId)
    if (!room) return
    const player = room.players.find(p => p.id === socket.id)
    if (player) addLog(room, `${player.name} disconnected.`, true)
    room.players = room.players.filter(p => p.id !== socket.id)
    if (room.players.filter(p => !p.isBot).length === 0) {
      clearBotTimer(room)
      rooms.delete(roomId)
      console.log(`[x] Room ${roomId} closed (no human players)`)
    } else {
      broadcast(room)
    }
  })
})

// ─── Static / Dev serving ─────────────────────────────────────────────────────
const PORT = process.env.PORT || 3000

if (process.env.NODE_ENV === 'production') {
  // Serve built Vite output
  app.use(express.static(path.join(__dirname, 'dist')))
  app.get('*', (_, res) => res.sendFile(path.join(__dirname, 'dist/index.html')))
  httpServer.listen(PORT, () => {
    console.log(`🎴  Shithead [PROD] → http://localhost:${PORT}`)
  })
} else {
  // Dev: inline Vite as middleware on same server so WS proxy isn't needed
  const { createServer: createVite } = require('vite')
  createVite({
    server:  { middlewareMode: true },
    appType: 'spa'
  }).then(vite => {
    app.use(vite.middlewares)
    httpServer.listen(PORT, () => {
      console.log(`🎴  Shithead [DEV]  → http://localhost:${PORT}`)
      console.log(`    Socket.IO on same port — no proxy needed`)
      console.log(`    Share http://<your-ip>:${PORT} for LAN multiplayer`)
    })
  }).catch(err => {
    console.error('Vite failed to start:', err)
    process.exit(1)
  })
}
