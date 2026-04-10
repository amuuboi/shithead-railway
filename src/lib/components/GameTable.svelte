<script>
  import { onMount } from 'svelte'
  import { gameState, isMyTurn, me, swapReady as confirmSwapReady, drawCard, pickupPile, restartGame, sendTaunt } from '../stores/socket.js'
  import PlayerArea from './PlayerArea.svelte'
  import Pile from './Pile.svelte'
  import { TAUNTS, canPlay, getTopEffective, isLowerMode } from '../game/helpers.js'

  let bottomPlayer   // binding to PlayerArea for doPlaySelected
  let toast = ''
  let toastTimer

  $: state = $gameState
  $: players = state?.players ?? []
  $: pile = state?.pile ?? []
  $: deckCount = state?.deckCount ?? 0
  $: phase = state?.phase
  $: turnIdx = state?.turn ?? 0
  $: myIdx = players.findIndex(p => p.isMe)
  $: humanPlayer = players[myIdx]
  $: myTurn = $isMyTurn
  $: swapDone = state?.swapReady?.includes?.(humanPlayer?.id) ?? false

  // Position map based on player count
  // "bottom" always = human (myIdx), then clockwise
  $: positionMap = buildPositions(players.length, myIdx)

  function buildPositions(n, me) {
    const order = ['bottom', 'top', 'left', 'right']
    const result = {}
    for (let i = 0; i < n; i++) {
      const offset = (i - me + n) % n
      result[i] = order[offset] ?? 'top'
    }
    return result
  }

  function showToast(msg, dur = 1800) {
    toast = msg
    clearTimeout(toastTimer)
    toastTimer = setTimeout(() => toast = '', dur)
  }

  // Watch pile changes for burn animation
  let prevPileLen = 0
  $: {
    if (pile.length === 0 && prevPileLen > 0) showToast('🔥 BURN!')
    prevPileLen = pile.length
  }

  // Watch log for important entries
  $: if (state?.log?.[0]?.important) showToast(state.log[0].msg)

  $: canDrawNow = myTurn && phase === 'play' && deckCount > 0 &&
    humanPlayer?.phase === 'hand' &&
    !humanPlayer?.hand?.some(c => c?.r && canPlay(c, pile))

  $: canPickup = myTurn && phase === 'play' && pile.length > 0

  function handlePlaySelected() {
    bottomPlayer?.doPlaySelected()
  }

  function handleDraw() { drawCard() }
  function handlePickup() { pickupPile() }
  function handleReady() { confirmSwapReady() }
  function handleTaunt(msg) { sendTaunt(msg) }
  function handleRestart() { restartGame() }

  onMount(() => {
    function onKey(e) {
      if (e.target.tagName === 'INPUT') return
      if (e.key === 'Enter' || e.key === ' ') handlePlaySelected()
      if (e.key === 'd' || e.key === 'D') handleDraw()
      if (e.key === 'p' || e.key === 'P') handlePickup()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })
</script>

<div class="table">
  <!-- HUD -->
  <div class="hud">
    <div class="pill">Round <span>{state?.round ?? 1}</span></div>
    <div class="pill">Turn: <span>{players[turnIdx]?.name ?? '—'}</span></div>
    <div class="pill">Deck: <span>{deckCount}</span></div>
    {#if phase === 'swap'}<div class="pill warn">⇄ SWAP PHASE</div>{/if}
    {#if phase === 'finished'}<div class="pill danger">GAME OVER</div>{/if}
  </div>

  <!-- Log -->
  <div class="log">
    {#each (state?.log ?? []).slice(0, 12) as entry}
      <div class="log-entry" class:imp={entry.important}>{entry.msg}</div>
    {/each}
  </div>

  <!-- Players positioned around table -->
  {#each players as player, i}
    <div class="seat seat-{positionMap[i]}">
      {#if player.isMe}
        <PlayerArea
          bind:this={bottomPlayer}
          {player}
          position="bottom"
          isMyTurn={myTurn}
          gamePhase={phase}
          swapReady={swapDone}
          {pile}
          isCurrentTurn={turnIdx === i}
        />
      {:else}
        <PlayerArea
          {player}
          position={positionMap[i]}
          isMyTurn={false}
          gamePhase={phase}
          swapReady={false}
          {pile}
          isCurrentTurn={turnIdx === i}
        />
      {/if}
    </div>
  {/each}

  <!-- Center -->
  <div class="center">
    <Pile {pile} {deckCount} />
  </div>

  <!-- Toast -->
  {#if toast}
    <div class="toast">{toast}</div>
  {/if}

  <!-- Finished overlay -->
  {#if phase === 'finished'}
    <div class="overlay">
      <div class="winner-box">
        <div class="winner-title">
          💩 {players.find(p => p.rank === players.length)?.name ?? '?'} is the SHITHEAD!
        </div>
        <div class="finish-list">
          {#each [...players].sort((a,b) => (a.rank??99)-(b.rank??99)) as p}
            <div class="finish-row">
              <span class="rank-num">#{p.rank}</span>
              <span class="finish-name">{p.name}</span>
              {#if p.rank === players.length}<span class="poop">💩</span>{/if}
            </div>
          {/each}
        </div>
        {#if players[0]?.isMe}
          <button class="btn-gold" on:click={handleRestart}>🔄 Play Again</button>
        {:else}
          <div style="color:rgba(255,255,255,0.5);font-size:14px">Waiting for host to restart...</div>
        {/if}
      </div>
    </div>
  {/if}

  <!-- Action bar -->
  <div class="action-bar">
    {#if phase === 'swap'}
      <button class="abtn green" on:click={handleReady} disabled={swapDone}>
        {swapDone ? '✓ Ready!' : 'Done Swapping ✓'}
      </button>
    {:else if phase === 'play'}
      <button class="abtn green" on:click={handlePlaySelected} disabled={!myTurn}>
        Play Selected
      </button>
      <button class="abtn gold" on:click={handleDraw} disabled={!canDrawNow}>
        Draw Card
      </button>
      <button class="abtn ghost" on:click={handlePickup} disabled={!canPickup}>
        Pick Up Pile
      </button>
    {/if}
    <div class="taunt-row">
      {#each TAUNTS.slice(0,4) as t}
        <button class="taunt-btn" on:click={() => handleTaunt(t)}>{t}</button>
      {/each}
    </div>
  </div>
</div>

<style>
  .table {
    width: 100vw;
    height: 100vh;
    display: grid;
    grid-template-areas:
      "tl   top   tr"
      "left center right"
      "bl   bot   br";
    grid-template-rows: auto 1fr auto;
    grid-template-columns: 1fr auto 1fr;
    background: radial-gradient(ellipse at center, #2d6a4f 0%, #1b4332 60%, #081c15 100%);
    position: relative;
    overflow: hidden;
    padding-bottom: 60px;
  }

  .table::before {
    content: '';
    position: absolute; inset: 0;
    background: repeating-linear-gradient(
      0deg, transparent, transparent 60px,
      rgba(0,0,0,0.025) 60px, rgba(0,0,0,0.025) 61px
    ),
    repeating-linear-gradient(
      90deg, transparent, transparent 60px,
      rgba(0,0,0,0.025) 60px, rgba(0,0,0,0.025) 61px
    );
    pointer-events: none;
  }

  .seat { display: flex; align-items: center; justify-content: center; }
  .seat-bottom { grid-area: bot; }
  .seat-top    { grid-area: top; }
  .seat-left   { grid-area: left; }
  .seat-right  { grid-area: right; }

  .center { grid-area: center; display: flex; align-items: center; justify-content: center; }

  .hud {
    position: absolute;
    top: 12px; left: 50%; transform: translateX(-50%);
    display: flex; gap: 10px; align-items: center;
    z-index: 50; flex-wrap: wrap; justify-content: center;
  }

  .pill {
    background: rgba(0,0,0,0.55);
    border: 1px solid rgba(255,255,255,0.12);
    border-radius: 20px;
    padding: 5px 14px;
    font-size: 12px; font-weight: 700;
    color: rgba(255,255,255,0.8);
    white-space: nowrap;
  }
  .pill span { color: #f4a261; }
  .pill.warn { color: #f4a261; border-color: rgba(244,162,97,0.4); }
  .pill.danger { color: #e63946; border-color: rgba(230,57,70,0.4); }

  .log {
    position: absolute;
    right: 12px; top: 50%; transform: translateY(-50%);
    width: 190px;
    background: rgba(0,0,0,0.55);
    border: 1px solid rgba(255,255,255,0.1);
    border-radius: 12px;
    padding: 10px;
    display: flex; flex-direction: column; gap: 5px;
    z-index: 40;
    max-height: 260px; overflow: hidden;
  }

  .log-entry {
    font-size: 11px; color: rgba(255,255,255,0.6);
    border-bottom: 1px solid rgba(255,255,255,0.05);
    padding-bottom: 4px; line-height: 1.3;
  }
  .log-entry.imp { color: #f4a261; font-weight: 700; }

  .action-bar {
    position: absolute;
    bottom: 0; left: 0; right: 0;
    display: flex; gap: 10px; align-items: center;
    padding: 10px 16px;
    background: rgba(0,0,0,0.5);
    border-top: 1px solid rgba(255,255,255,0.08);
    z-index: 50;
    flex-wrap: wrap; justify-content: center;
  }

  .abtn {
    padding: 9px 20px;
    border-radius: 10px; border: none;
    font-family: 'Nunito', sans-serif;
    font-weight: 800; font-size: 13px;
    cursor: pointer;
    transition: transform 0.1s, opacity 0.15s;
  }
  .abtn:hover:not(:disabled) { transform: translateY(-2px); }
  .abtn:active:not(:disabled) { transform: scale(0.96); }
  .abtn:disabled { opacity: 0.38; cursor: not-allowed; }
  .abtn.green { background: linear-gradient(135deg,#52b788,#40916c); color:#fff; box-shadow:0 3px 12px rgba(64,145,108,.4); }
  .abtn.gold  { background: linear-gradient(135deg,#f4a261,#e76f51); color:#fff; box-shadow:0 3px 12px rgba(231,111,81,.4); }
  .abtn.ghost { background: rgba(255,255,255,0.1); border:1px solid rgba(255,255,255,.2); color:rgba(255,255,255,.8); }

  .taunt-row { display: flex; gap: 6px; flex-wrap: wrap; }
  .taunt-btn {
    padding: 5px 11px;
    border-radius: 20px;
    border: 1px solid rgba(255,255,255,0.18);
    background: rgba(255,255,255,0.07);
    color: rgba(255,255,255,0.65);
    font-size: 11px; font-weight: 700;
    font-family: 'Nunito', sans-serif;
    cursor: pointer;
    transition: background 0.15s;
  }
  .taunt-btn:hover { background: rgba(255,255,255,0.15); }

  .toast {
    position: absolute;
    top: 50%; left: 50%; transform: translate(-50%,-50%);
    background: rgba(0,0,0,0.88);
    color: #fff;
    font-size: 22px; font-weight: 800;
    padding: 16px 36px;
    border-radius: 16px;
    z-index: 200;
    pointer-events: none;
    animation: toastPop 0.3s ease-out;
    text-align: center;
  }

  @keyframes toastPop {
    from { transform: translate(-50%,-50%) scale(0.8); opacity: 0; }
    to   { transform: translate(-50%,-50%) scale(1);   opacity: 1; }
  }

  .overlay {
    position: absolute; inset: 0;
    background: rgba(0,0,0,0.82);
    display: flex; align-items: center; justify-content: center;
    z-index: 100;
  }

  .winner-box {
    background: rgba(27,67,50,0.95);
    border: 1px solid rgba(255,255,255,0.15);
    border-radius: 20px;
    padding: 36px 48px;
    display: flex; flex-direction: column; gap: 20px; align-items: center;
    max-width: 420px; width: 90%;
  }

  .winner-title {
    font-family: 'Permanent Marker', cursive;
    font-size: clamp(22px, 5vw, 36px);
    color: #f4a261;
    text-align: center;
  }

  .finish-list { display: flex; flex-direction: column; gap: 8px; width: 100%; }
  .finish-row {
    display: flex; align-items: center; gap: 12px;
    background: rgba(255,255,255,0.06);
    border-radius: 10px; padding: 8px 14px;
  }
  .rank-num { font-size: 18px; font-weight: 900; color: #f4a261; min-width: 28px; }
  .finish-name { font-size: 16px; font-weight: 700; color: rgba(255,255,255,0.9); }
  .poop { margin-left: auto; font-size: 20px; }

  .btn-gold {
    padding: 12px 28px;
    border-radius: 12px; border: none;
    background: linear-gradient(135deg,#f4a261,#e76f51);
    color: #fff; font-family: 'Nunito', sans-serif;
    font-weight: 800; font-size: 16px;
    cursor: pointer;
    box-shadow: 0 4px 18px rgba(231,111,81,.4);
    transition: transform 0.1s;
  }
  .btn-gold:hover { transform: translateY(-2px); }
</style>
