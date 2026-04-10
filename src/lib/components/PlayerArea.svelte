<script>
  import Card from './Card.svelte'
  import { canPlay, getTopEffective, isLowerMode } from '../game/helpers.js'
  import { swapCard, playCards, playFacedown } from '../stores/socket.js'

  export let player          // projected player object from server
  export let position        // 'bottom' | 'top' | 'left' | 'right'
  export let isMyTurn = false
  export let gamePhase = 'lobby'   // 'swap' | 'play' | 'finished'
  export let swapReady = false     // has this player confirmed swap
  export let pile = []
  export let isCurrentTurn = false

  // local selection state (only bottom/human player)
  let selectedHandIdx = null
  let selectedFaceupIdx = null
  let selectedPlayCards = []

  const EMOJIS = ['🐻','🦊','🐯','🦁','🐸']
  const POSITIONS = ['bottom','top','left','right','extra']
  $: emoji = EMOJIS[POSITIONS.indexOf(position)] ?? '🃏'

  $: topCard = getTopEffective(pile)
  $: lowerMode = isLowerMode(pile)

  $: isHuman = player.isMe
  $: phase = player.phase  // 'hand' | 'faceup' | 'facedown'

  function cardPlayable(card) {
    return canPlay(card, pile)
  }

  // ── Swap phase ────────────────────────────────────────────────────────────
  function clickSwapHand(i) {
    if (gamePhase !== 'swap' || swapReady || !isHuman) return
    if (selectedHandIdx === i) { selectedHandIdx = null; return }
    selectedHandIdx = i
    if (selectedFaceupIdx !== null) doSwap()
  }

  function clickSwapFaceup(i) {
    if (gamePhase !== 'swap' || swapReady || !isHuman) return
    if (selectedFaceupIdx === i) { selectedFaceupIdx = null; return }
    selectedFaceupIdx = i
    if (selectedHandIdx !== null) doSwap()
  }

  function doSwap() {
    swapCard(selectedHandIdx, selectedFaceupIdx)
    selectedHandIdx = null
    selectedFaceupIdx = null
  }

  // ── Play phase ────────────────────────────────────────────────────────────
  function clickHandCard(i) {
    if (gamePhase !== 'play' || !isHuman || !isMyTurn || phase !== 'hand') return
    const card = player.hand[i]
    if (!card?.r) return
    if (selectedPlayCards.includes(i)) {
      selectedPlayCards = selectedPlayCards.filter(x => x !== i)
    } else {
      if (selectedPlayCards.length > 0) {
        const firstRank = player.hand[selectedPlayCards[0]]?.r
        if (card.r === firstRank) selectedPlayCards = [...selectedPlayCards, i]
        else selectedPlayCards = [i]
      } else {
        selectedPlayCards = [i]
      }
    }
  }

  function clickFaceup(i) {
    if (gamePhase !== 'play' || !isHuman || !isMyTurn || phase !== 'faceup') return
    const card = player.faceup[i]
    if (!card) return
    if (!cardPlayable(card)) return
    playCards([card])
  }

  function clickFacedown(i) {
    if (gamePhase !== 'play' || !isHuman || !isMyTurn || phase !== 'facedown') return
    playFacedown(i)
  }

  export function doPlaySelected() {
    if (selectedPlayCards.length === 0) return
    const cards = selectedPlayCards.map(i => player.hand[i]).filter(Boolean)
    playCards(cards).then(() => { selectedPlayCards = [] }).catch(() => {})
  }

  export function clearSelection() { selectedPlayCards = [] }
  export function hasSelection() { return selectedPlayCards.length > 0 }

  // ── Hand fan layout ───────────────────────────────────────────────────────
  $: handCards = player.hand || []
  $: handFan = computeFan(handCards.length)

  function computeFan(n) {
    if (n === 0) return []
    const maxSpread = Math.min(n * 50, 400)
    const step = n > 1 ? maxSpread / (n - 1) : 0
    const maxRot = Math.min(n * 4, 28)
    return Array.from({ length: n }, (_, i) => {
      const pct = n > 1 ? (i / (n - 1)) * 2 - 1 : 0
      return {
        x: -maxSpread / 2 + step * i,
        rot: pct * maxRot,
        yOff: Math.abs(pct) * 14
      }
    })
  }
</script>

<div class="player-area {position}" class:active={isCurrentTurn}>
  <!-- Avatar + info -->
  <div class="info">
    <div class="avatar" class:turn={isCurrentTurn}>
      <span class="emoji">{emoji}</span>
      {#if player.taunt}
        <div class="bubble">{player.taunt}</div>
      {/if}
    </div>
    <div class="nameblock">
      <span class="pname">{player.name}</span>
      <span class="ptag">{player.tag}{player.isMe ? ' · You' : ''}</span>
    </div>
    {#if player.done}
      <span class="rank-badge">#{player.rank}</span>
    {/if}
  </div>

  <!-- Cards area -->
  <div class="cards-wrap">
    <!-- Face-down row -->
    <div class="row fd-row">
      {#each player.facedown as fd, i}
        {#if fd === null}
          <div class="empty-slot"></div>
        {:else}
          <Card
            facedown={true}
            small={!isHuman}
            onClick={isHuman && isMyTurn && gamePhase === 'play' && phase === 'facedown'
              ? () => clickFacedown(i) : null}
            playable={true}
          />
        {/if}
      {/each}
    </div>

    <!-- Face-up row -->
    <div class="row fu-row">
      {#each (player.faceup || []) as fu, i}
        {#if !fu}
          <div class="empty-slot"></div>
        {:else}
          <Card
            card={fu}
            small={!isHuman}
            selected={isHuman && gamePhase === 'swap' && selectedFaceupIdx === i}
            playable={gamePhase === 'play'
              ? (isMyTurn && phase === 'faceup' && cardPlayable(fu))
              : (gamePhase === 'swap' && isHuman && !swapReady)}
            onClick={isHuman
              ? (gamePhase === 'swap' ? () => clickSwapFaceup(i) : () => clickFaceup(i))
              : null}
          />
        {/if}
      {/each}
    </div>

    <!-- Hand (bottom player = fanned, others = count pill) -->
    {#if isHuman}
      <div class="hand-fan">
        {#each handCards as card, i}
          {#if handFan[i]}
            <div
              class="fan-slot"
              style="
                left: calc(50% + {handFan[i].x}px);
                transform: translateX(-50%) rotate({handFan[i].rot}deg) translateY({
                  selectedPlayCards.includes(i) ? handFan[i].yOff - 24 : handFan[i].yOff
                }px);
              "
            >
              <Card
                {card}
                selected={selectedPlayCards.includes(i)}
                playable={gamePhase === 'swap'
                  ? true
                  : (isMyTurn && phase === 'hand' && cardPlayable(card))}
                onClick={gamePhase === 'swap'
                  ? () => clickSwapHand(i)
                  : () => clickHandCard(i)}
              />
            </div>
          {/if}
        {/each}
      </div>

      {#if gamePhase === 'swap'}
        <div class="swap-hint">
          {swapReady ? '✓ Ready!' : 'Click a hand card, then a face-up card to swap'}
        </div>
      {:else}
        <div class="phase-pill">Playing from: <strong>{phase.toUpperCase()}</strong></div>
      {/if}
    {:else}
      <div class="hand-pill">✋ {player.handCount}</div>
    {/if}
  </div>
</div>

<style>
  .player-area {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 6px;
  }

  .player-area.top { flex-direction: column-reverse; }
  .player-area.left { flex-direction: row; align-items: center; }
  .player-area.right { flex-direction: row-reverse; align-items: center; }

  .info {
    display: flex; flex-direction: column; align-items: center; gap: 3px;
    position: relative;
  }
  .left .info, .right .info { flex-direction: row; }

  .avatar {
    width: 46px; height: 46px;
    border-radius: 50%;
    border: 3px solid rgba(255,255,255,0.25);
    display: flex; align-items: center; justify-content: center;
    position: relative;
    transition: border-color 0.3s, box-shadow 0.3s;
    background: rgba(0,0,0,0.35);
  }
  .avatar.turn {
    border-color: #f4a261;
    box-shadow: 0 0 14px rgba(244,162,97,0.7);
  }
  .emoji { font-size: 22px; }

  .bubble {
    position: absolute;
    background: rgba(255,255,255,0.95);
    color: #333;
    font-size: 11px;
    font-weight: 700;
    padding: 4px 8px;
    border-radius: 10px;
    white-space: nowrap;
    bottom: calc(100% + 8px);
    left: 50%; transform: translateX(-50%);
    z-index: 30;
    pointer-events: none;
    animation: bubblePop 0.2s ease-out;
  }
  .bubble::after {
    content: '';
    position: absolute;
    top: 100%; left: 50%; transform: translateX(-50%);
    border: 6px solid transparent;
    border-top-color: rgba(255,255,255,0.95);
    border-bottom: 0;
  }

  @keyframes bubblePop {
    from { transform: translateX(-50%) scale(0.8); opacity: 0; }
    to   { transform: translateX(-50%) scale(1);   opacity: 1; }
  }

  .nameblock { display: flex; flex-direction: column; align-items: center; gap: 1px; }
  .pname {
    font-size: 12px; font-weight: 700;
    color: rgba(255,255,255,0.9);
    background: rgba(0,0,0,0.5);
    padding: 2px 8px; border-radius: 8px;
    white-space: nowrap; max-width: 100px; overflow: hidden; text-overflow: ellipsis;
  }
  .ptag { font-size: 10px; color: #f4a261; font-weight: 800; }

  .rank-badge {
    background: #f4a261;
    color: #fff;
    font-size: 11px; font-weight: 900;
    padding: 2px 6px; border-radius: 8px;
  }

  .cards-wrap { display: flex; flex-direction: column; align-items: center; gap: 4px; }
  .top .cards-wrap { flex-direction: column-reverse; }

  .row { display: flex; gap: 4px; }

  .empty-slot {
    width: 56px; height: 80px;
    border-radius: 8px;
    border: 2px dashed rgba(255,255,255,0.12);
  }
  .top .empty-slot, .bottom .empty-slot { width: 42px; height: 60px; }

  .hand-fan {
    position: relative;
    width: min(520px, 90vw);
    height: 120px;
  }

  .fan-slot {
    position: absolute;
    bottom: 0;
    transform-origin: bottom center;
    transition: transform 0.15s ease;
  }

  .hand-pill {
    background: rgba(255,255,255,0.12);
    border: 1px solid rgba(255,255,255,0.2);
    border-radius: 14px;
    padding: 2px 12px;
    font-size: 12px; font-weight: 700;
    color: rgba(255,255,255,0.8);
  }

  .swap-hint {
    font-size: 11px; color: rgba(255,255,255,0.65);
    background: rgba(244,162,97,0.12);
    border: 1px solid rgba(244,162,97,0.25);
    border-radius: 8px;
    padding: 3px 10px;
    text-align: center;
  }

  .phase-pill {
    font-size: 11px; color: rgba(255,255,255,0.5);
    font-weight: 600;
  }
  .phase-pill strong { color: rgba(255,255,255,0.8); }
</style>
