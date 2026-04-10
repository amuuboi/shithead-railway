export const RANK_VAL = { 4:4,5:5,6:6,7:7,8:8,9:9,10:10,J:11,Q:12,K:13,A:14,2:15,3:0 }
export const RED_SUITS = new Set(['♥','♦'])

export const SPECIAL = {
  2: { label: 'R',  cls: 'badge-reset', title: 'Reset — any card can play next' },
  3: { label: '👻', cls: 'badge-invis', title: 'Invisible — skip & pass value through' },
  7: { label: '↓',  cls: 'badge-lower', title: 'Lower — next player must play ≤7' },
  10:{ label: '🔥', cls: 'badge-burn',  title: 'Burn — pile is cleared!' }
}

export const TAUNTS = [
  'U mad bro? 😏',
  'Git gud! 🎮',
  '💩 is coming for you!',
  'Skill issue lmao',
  'Too easy 😴',
  'GG EZ 🏆',
  'You had ONE job',
  'Is that all you got?',
]

export function getTopEffective(pile) {
  for (let i = pile.length - 1; i >= 0; i--) {
    if (pile[i].r !== '3') return pile[i]
  }
  return null
}

export function isLowerMode(pile) {
  for (let i = pile.length - 1; i >= 0; i--) {
    if (pile[i].r === '3') continue
    return pile[i].r === '7'
  }
  return false
}

export function canPlay(card, pile) {
  const top = getTopEffective(pile)
  const lower = isLowerMode(pile)
  const r = card.r
  if (r === '2' || r === '3' || r === '10') return true
  if (!top) return true
  const myVal = RANK_VAL[r] || 0
  const topVal = RANK_VAL[top.r] || 0
  return lower ? myVal <= topVal : myVal >= topVal
}

export function randomTaunt() {
  return TAUNTS[Math.floor(Math.random() * TAUNTS.length)]
}
