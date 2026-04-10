/**
 * socket.js — Svelte store wrapping Socket.IO
 * All game actions exported as functions that emit events.
 * gameState store drives all UI reactivity.
 */
import { writable, derived } from 'svelte/store'
import { io } from 'socket.io-client'

// ── Connection ───────────────────────────────────────────────────────────────
export const socket    = io(window.location.origin, { autoConnect: false })
export const connected = writable(false)
export const gameState = writable(null)
export const error     = writable('')
export const roomId    = writable('')
export const myId      = writable('')

socket.on('connect',       () => { connected.set(true);  myId.set(socket.id) })
socket.on('disconnect',    () => { connected.set(false) })
socket.on('state',         s  => { gameState.set(s) })
socket.on('connect_error', e  => { error.set('Connection failed: ' + e.message) })

// ── Derived ──────────────────────────────────────────────────────────────────
export const me = derived(gameState, $s =>
  $s ? $s.players.find(p => p.isMe) ?? null : null
)

export const isMyTurn = derived([gameState, me], ([$s, $me]) => {
  if (!$s || !$me) return false
  return $s.turn === $s.players.findIndex(p => p.isMe)
})

// ── Connect ───────────────────────────────────────────────────────────────────
export function connectSocket () { if (!socket.connected) socket.connect() }

// ── Room ─────────────────────────────────────────────────────────────────────
export function createRoom (name, bots = 0) {
  return new Promise((resolve, reject) => {
    socket.emit('createRoom', { name, bots }, res => {
      if (res?.error) reject(res.error)
      else { roomId.set(res.roomId); resolve(res.roomId) }
    })
  })
}

export function joinRoom (rid, name) {
  return new Promise((resolve, reject) => {
    socket.emit('joinRoom', { roomId: rid, name }, res => {
      if (res?.error) reject(res.error)
      else { roomId.set(rid.toUpperCase()); resolve() }
    })
  })
}

export function startGame () {
  socket.emit('startGame', {}, res => {
    if (res?.error) error.set(res.error)
  })
}

// ── Swap ──────────────────────────────────────────────────────────────────────
export function swapCard (handIdx, faceupIdx) {
  socket.emit('swapCard', { handIdx, faceupIdx })
}

export function swapReady () {
  socket.emit('swapReady')
}

// ── Play ──────────────────────────────────────────────────────────────────────
export function playCards (cards) {
  return new Promise((resolve, reject) => {
    socket.emit('playCards', { cards }, res => {
      if (res?.error) reject(res.error)
      else resolve()
    })
  })
}

export function playFacedown (cardIdx) {
  return new Promise((resolve, reject) => {
    socket.emit('playFacedown', { cardIdx }, res => {
      if (res?.error) reject(res.error)
      else resolve()
    })
  })
}

export function drawCard () { socket.emit('drawCard', {}) }
export function pickupPile () { socket.emit('pickupPile', {}) }
export function sendTaunt (msg) { socket.emit('taunt', { msg }) }
export function restartGame () { socket.emit('restartGame') }
