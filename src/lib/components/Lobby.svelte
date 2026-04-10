<script>
  import { connectSocket, createRoom, joinRoom, startGame, gameState, error as sockErr } from '../stores/socket.js'
  import { onMount } from 'svelte'

  let playerName  = ''
  let roomInput   = ''
  let botCount    = 1          // solo: 1 bot by default
  let view        = 'home'     // 'home' | 'create' | 'join' | 'waiting'
  let errMsg      = ''
  let loading     = false

  const BOT_NAMES = ['Sly Bot','RoboKev','Lucky AI','Bluff.exe']
  const STARTER_NAMES = ['CardShark','BluffMaster','PokerFace','DealBreaker','WildCard']

  onMount(() => {
    connectSocket()
    playerName = STARTER_NAMES[Math.floor(Math.random() * STARTER_NAMES.length)]
    sockErr.subscribe(e => { if (e) errMsg = e })
  })

  async function handleCreate () {
    if (!playerName.trim()) { errMsg = 'Enter your name!'; return }
    loading = true; errMsg = ''
    try {
      await createRoom(playerName.trim(), botCount)
      view = 'waiting'
    } catch (e) { errMsg = String(e) }
    loading = false
  }

  async function handleJoin () {
    if (!playerName.trim()) { errMsg = 'Enter your name!'; return }
    if (!roomInput.trim())  { errMsg = 'Enter a room code!'; return }
    loading = true; errMsg = ''
    try {
      await joinRoom(roomInput.trim().toUpperCase(), playerName.trim())
      view = 'waiting'
    } catch (e) { errMsg = String(e) }
    loading = false
  }

  $: state       = $gameState
  $: isHost      = state?.players?.[0]?.isMe
  $: roomCode    = state?.roomId ?? ''
  $: humanCount  = (state?.players ?? []).filter(p => !p.isBot).length
  $: botList     = (state?.players ?? []).filter(p => p.isBot)
  $: totalCount  = state?.players?.length ?? 0
</script>

<div class="lobby">
  <div class="title">💩 SHITHEAD</div>
  <div class="sub">The card game nobody wants to lose</div>

  <!-- HOME -->
  {#if view === 'home'}
    <div class="panel">
      <label class="lbl">Your name</label>
      <input class="inp" bind:value={playerName} maxlength="14" placeholder="Enter name…"
        on:keydown={e => e.key==='Enter' && (view='create')} />
      <div class="btn-group">
        <button class="btn gold" on:click={() => view = 'create'}>🏠 Create Room</button>
        <button class="btn ghost" on:click={() => view = 'join'}>🚪 Join Room</button>
      </div>
    </div>
    <div class="rules-row">
      {#each ['2 = reset','3 = invisible','7 = lower','10 = burn','4-of-a-kind = burn'] as r}
        <span class="rule">{r}</span>
      {/each}
    </div>

  <!-- CREATE -->
  {:else if view === 'create'}
    <div class="panel">
      <button class="back-btn" on:click={() => view = 'home'}>← Back</button>
      <label class="lbl">Your name</label>
      <input class="inp" bind:value={playerName} maxlength="14" placeholder="Name…" />

      <label class="lbl">Bot opponents (for solo play)</label>
      <div class="bot-picker">
        {#each [0,1,2,3,4] as n}
          <button
            class="bot-opt"
            class:active={botCount === n}
            on:click={() => botCount = n}
          >
            {n === 0 ? 'None' : n}
            {#if n > 0}<span class="bot-mini">🤖</span>{/if}
          </button>
        {/each}
      </div>
      {#if botCount > 0}
        <div class="bot-preview">
          Bots: {BOT_NAMES.slice(0, botCount).join(', ')}
        </div>
      {/if}

      <button class="btn gold" on:click={handleCreate} disabled={loading}>
        {loading ? 'Creating…' : `🃏 Create Room${botCount > 0 ? ` (+ ${botCount} bot${botCount>1?'s':''})` : ''}`}
      </button>
    </div>

  <!-- JOIN -->
  {:else if view === 'join'}
    <div class="panel">
      <button class="back-btn" on:click={() => view = 'home'}>← Back</button>
      <label class="lbl">Your name</label>
      <input class="inp" bind:value={playerName} maxlength="14" placeholder="Name…" />
      <label class="lbl">Room code</label>
      <input class="inp code" bind:value={roomInput} maxlength="5" placeholder="e.g. AB3XZ"
        on:input={e => roomInput = e.target.value.toUpperCase()}
        on:keydown={e => e.key==='Enter' && handleJoin()} />
      <button class="btn gold" on:click={handleJoin} disabled={loading}>
        {loading ? 'Joining…' : '🚪 Join Game'}
      </button>
    </div>

  <!-- WAITING ROOM -->
  {:else if view === 'waiting'}
    <div class="panel">
      <div class="room-code-row">
        <span class="room-label">Room</span>
        <strong class="room-val">{roomCode}</strong>
        <button class="copy-btn"
          on:click={() => navigator.clipboard?.writeText(roomCode)}>Copy</button>
      </div>

      <div class="player-list">
        {#if state}
          {#each state.players as p, i}
            <div class="p-row" class:bot={p.isBot}>
              <span class="p-num">P{i+1}</span>
              <span class="p-name">{p.name}</span>
              {#if p.isBot}<span class="p-tag bot-tag">🤖 BOT</span>{/if}
              {#if i === 0 && !p.isBot}<span class="p-tag host-tag">HOST</span>{/if}
            </div>
          {/each}
          {#if totalCount < 2}
            <div class="p-row ghost">
              <span class="p-num">—</span>
              <span class="p-name">Waiting for player…</span>
            </div>
          {/if}
        {:else}
          <div class="wait-msg">Connecting…</div>
        {/if}
      </div>

      {#if isHost}
        <button class="btn gold" on:click={startGame}
          disabled={totalCount < 2}>
          {totalCount < 2 ? 'Need 2+ players / bots' : `▶ Start Game (${totalCount} players)`}
        </button>
        <div class="share-hint">
          Share your room code or local IP with friends on the same network
        </div>
      {:else}
        <div class="wait-msg">Waiting for host to start…</div>
      {/if}
    </div>
  {/if}

  {#if errMsg}
    <div class="err">{errMsg}</div>
  {/if}
</div>

<style>
  .lobby {
    min-height: 100vh;
    background: radial-gradient(ellipse at center, #1b4332 0%, #081c15 100%);
    display: flex; flex-direction: column;
    align-items: center; justify-content: center;
    gap: 20px; padding: 24px;
    font-family: 'Nunito', sans-serif;
    color: #fff;
  }

  .title {
    font-family: 'Permanent Marker', cursive;
    font-size: clamp(44px, 10vw, 84px);
    color: #f4a261;
    text-shadow: 3px 3px 0 #081c15, 0 0 40px rgba(244,162,97,.35);
    letter-spacing: 2px;
  }

  .sub {
    color: rgba(255,255,255,.5);
    font-size: 15px;
    margin-top: -14px;
    text-align: center;
  }

  .panel {
    background: rgba(255,255,255,.06);
    border: 1px solid rgba(255,255,255,.12);
    border-radius: 18px;
    padding: 30px 36px;
    display: flex; flex-direction: column; gap: 14px;
    width: min(400px, 93vw);
  }

  .lbl {
    font-size: 11px; font-weight: 700;
    color: rgba(255,255,255,.5);
    text-transform: uppercase; letter-spacing: .5px;
    margin-bottom: -8px;
  }

  .inp {
    background: rgba(255,255,255,.09);
    border: 1px solid rgba(255,255,255,.18);
    color: #fff; padding: 11px 14px;
    border-radius: 10px;
    font-family: 'Nunito', sans-serif;
    font-size: 15px; font-weight: 700;
    outline: none;
    transition: border-color .2s;
  }
  .inp:focus { border-color: rgba(244,162,97,.65); }
  .inp::placeholder { color: rgba(255,255,255,.3); font-weight: 400; }
  .inp.code { text-transform: uppercase; font-size: 22px; letter-spacing: 4px; text-align: center; }

  .btn-group { display: flex; flex-direction: column; gap: 10px; }

  .btn {
    padding: 12px 24px; border-radius: 12px; border: none;
    font-family: 'Nunito', sans-serif; font-weight: 800; font-size: 15px;
    cursor: pointer; transition: transform .1s, opacity .2s;
  }
  .btn:hover:not(:disabled) { transform: translateY(-2px); }
  .btn:active:not(:disabled) { transform: scale(.97); }
  .btn:disabled { opacity: .42; cursor: not-allowed; }
  .btn.gold { background: linear-gradient(135deg,#f4a261,#e76f51); color:#fff; box-shadow:0 4px 18px rgba(231,111,81,.4); }
  .btn.ghost { background: rgba(255,255,255,.09); border:1px solid rgba(255,255,255,.2); color:rgba(255,255,255,.8); }

  .back-btn {
    background: none; border: none; color: rgba(255,255,255,.5);
    font-size: 13px; cursor: pointer; font-family: 'Nunito', sans-serif;
    padding: 0; text-align: left;
  }
  .back-btn:hover { color: rgba(255,255,255,.85); }

  .bot-picker {
    display: flex; gap: 8px;
  }
  .bot-opt {
    flex: 1; padding: 10px 4px;
    border-radius: 10px; border: 1.5px solid rgba(255,255,255,.15);
    background: rgba(255,255,255,.05);
    color: rgba(255,255,255,.65);
    font-family: 'Nunito', sans-serif; font-weight: 800; font-size: 14px;
    cursor: pointer; transition: all .15s;
    display: flex; flex-direction: column; align-items: center; gap: 2px;
  }
  .bot-opt:hover { background: rgba(255,255,255,.12); }
  .bot-opt.active { background: rgba(244,162,97,.2); border-color: #f4a261; color: #f4a261; }
  .bot-mini { font-size: 14px; }

  .bot-preview {
    font-size: 12px; color: rgba(255,255,255,.45);
    text-align: center;
    margin-top: -6px;
  }

  .room-code-row {
    display: flex; align-items: center; gap: 10px;
    background: rgba(244,162,97,.1);
    border: 1px solid rgba(244,162,97,.3);
    border-radius: 10px; padding: 10px 14px;
  }
  .room-label { font-size: 12px; font-weight: 700; color: rgba(255,255,255,.5); }
  .room-val { font-size: 22px; letter-spacing: 4px; color: #f4a261; }
  .copy-btn {
    margin-left: auto;
    background: rgba(244,162,97,.2); border: none; border-radius: 6px;
    color: #f4a261; font-size: 11px; font-weight: 700;
    padding: 4px 10px; cursor: pointer;
    font-family: 'Nunito', sans-serif;
  }

  .player-list { display: flex; flex-direction: column; gap: 6px; }
  .p-row {
    display: flex; align-items: center; gap: 10px;
    background: rgba(255,255,255,.05); border-radius: 8px;
    padding: 8px 12px;
  }
  .p-row.ghost { opacity: .35; }
  .p-row.bot { background: rgba(100,100,200,.08); }
  .p-num { font-size: 11px; font-weight: 800; color: #f4a261; min-width: 24px; }
  .p-name { font-size: 14px; font-weight: 700; color: rgba(255,255,255,.88); }
  .p-tag {
    margin-left: auto; font-size: 10px; font-weight: 900;
    padding: 2px 8px; border-radius: 6px; letter-spacing: .5px;
  }
  .host-tag { background: rgba(244,162,97,.2); color: #f4a261; }
  .bot-tag  { background: rgba(100,150,255,.2); color: #aac4ff; }

  .wait-msg {
    text-align: center; color: rgba(255,255,255,.45); font-size: 14px;
    animation: pulse 2s ease-in-out infinite;
  }

  .share-hint {
    font-size: 11px; color: rgba(255,255,255,.35);
    text-align: center; line-height: 1.5;
  }

  @keyframes pulse { 0%,100%{opacity:.4} 50%{opacity:.9} }

  .rules-row {
    display: flex; flex-wrap: wrap; gap: 8px; justify-content: center;
  }
  .rule {
    background: rgba(255,255,255,.06); border: 1px solid rgba(255,255,255,.1);
    border-radius: 20px; padding: 4px 12px;
    font-size: 12px; font-weight: 700; color: rgba(255,255,255,.45);
  }

  .err {
    background: rgba(230,57,70,.14); border: 1px solid rgba(230,57,70,.3);
    color: #e63946; padding: 10px 20px; border-radius: 10px;
    font-size: 13px; font-weight: 700;
  }
</style>
