<script>
  import Card from './Card.svelte'

  export let pile = []
  export let deckCount = 0

  $: topCards = pile.slice(-5)
  $: pileCount = pile.length

  let burning = false

  export function triggerBurn() {
    burning = true
    setTimeout(() => { burning = false }, 500)
  }
</script>

<div class="center-area">
  <!-- Draw deck -->
  <div class="zone">
    <div class="stack" class:empty={deckCount === 0}>
      {#each Array(Math.min(deckCount, 4)) as _, i}
        <div class="stacked" style="top:{i*2}px; left:{i}px; z-index:{i}">
          <Card back={true} />
        </div>
      {/each}
      {#if deckCount === 0}
        <div class="empty-pile">🂠</div>
      {/if}
    </div>
    <div class="label">Draw deck</div>
    <div class="count">{deckCount} cards</div>
  </div>

  <!-- Main pile -->
  <div class="zone" class:glow={pileCount > 0}>
    <div class="stack" class:burning class:empty={pileCount === 0}>
      {#each topCards as card, i}
        <div
          class="stacked played"
          style="
            top:{i*2}px;
            left:{(i-2)*3}px;
            z-index:{i};
            transform: rotate({(i * 7 + Math.sin(i) * 5).toFixed(1)}deg);
          "
        >
          <Card {card} />
        </div>
      {/each}
      {#if pileCount === 0}
        <div class="empty-pile">Play here</div>
      {/if}
      {#if pileCount > 0}
        <div class="pile-badge">{pileCount}</div>
      {/if}
    </div>
    <div class="label">Pile</div>
  </div>
</div>

<style>
  .center-area {
    display: flex;
    gap: 40px;
    align-items: center;
    justify-content: center;
    padding: 20px;
  }

  .zone {
    display: flex; flex-direction: column; align-items: center; gap: 8px;
    position: relative;
  }

  .stack {
    position: relative;
    width: 60px; height: 84px;
    flex-shrink: 0;
  }

  .stacked {
    position: absolute;
  }

  .played {
    transform-origin: center center;
  }

  .played:last-child {
    animation: cardLand 0.25s ease-out;
  }

  @keyframes cardLand {
    from { transform: scale(1.2) rotate(0deg); opacity: 0.7; }
    to   { transform: inherit; opacity: 1; }
  }

  .empty-pile {
    width: 56px; height: 80px;
    border-radius: 8px;
    border: 2px dashed rgba(255,255,255,0.15);
    display: flex; align-items: center; justify-content: center;
    font-size: 11px; color: rgba(255,255,255,0.3);
    text-align: center;
  }

  .pile-badge {
    position: absolute;
    top: -8px; right: -8px;
    width: 22px; height: 22px;
    border-radius: 50%;
    background: #f4a261;
    color: #fff;
    font-size: 11px; font-weight: 900;
    display: flex; align-items: center; justify-content: center;
    z-index: 20;
  }

  .glow::before {
    content: '';
    position: absolute;
    inset: -10px;
    border-radius: 14px;
    border: 2px solid rgba(244,162,97,0.5);
    box-shadow: 0 0 20px rgba(244,162,97,0.3);
    animation: glow 1.5s ease-in-out infinite;
    pointer-events: none;
  }

  @keyframes glow {
    0%,100% { opacity: 0.5; }
    50% { opacity: 1; }
  }

  .burning {
    animation: burnOut 0.45s ease-out forwards;
  }

  @keyframes burnOut {
    0% { transform: scale(1); opacity: 1; }
    50% { transform: scale(1.3) rotate(8deg); opacity: 0.6; filter: brightness(2); }
    100% { transform: scale(0); opacity: 0; }
  }

  .label {
    font-size: 11px; font-weight: 700;
    color: rgba(255,255,255,0.45);
    text-transform: uppercase; letter-spacing: 0.5px;
  }

  .count {
    font-size: 11px;
    color: rgba(255,255,255,0.6);
    font-weight: 600;
  }
</style>
