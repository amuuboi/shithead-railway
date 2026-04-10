<script>
  import { SPECIAL, RED_SUITS } from '../game/helpers.js'

  export let card = null       // { r, s } or null
  export let facedown = false  // blue facedown card
  export let back = false      // red deck back
  export let selected = false
  export let playable = true
  export let small = false
  export let onClick = null

  $: isRed = card && RED_SUITS.has(card.s)
  $: special = card && SPECIAL[card.r]
  $: cls = [
    'card',
    back     ? 'back'     : '',
    facedown ? 'facedown' : '',
    selected ? 'selected' : '',
    !back && !facedown && onClick && playable  ? 'playable'     : '',
    !back && !facedown && onClick && !playable ? 'not-playable' : '',
    small    ? 'small'    : '',
  ].filter(Boolean).join(' ')
</script>

<!-- svelte-ignore a11y-click-events-have-key-events -->
<!-- svelte-ignore a11y-no-static-element-interactions -->
<div
  class={cls}
  on:click={() => onClick && playable && onClick()}
  title={special ? special.title : ''}
>
  {#if !back && !facedown && card}
    <div class="card-inner" class:red={isRed}>
      {#if special}
        <div class="badge {special.cls}" title={special.title}>{special.label}</div>
      {/if}
      <span class="rank top">{card.r}</span>
      <span class="suit">{card.s}</span>
      <span class="rank bot">{card.r}</span>
    </div>
  {/if}
</div>

<style>
  .card {
    width: var(--cw, 56px);
    height: var(--ch, 80px);
    border-radius: 8px;
    border: 1.5px solid rgba(0,0,0,0.25);
    background: #fdfcfb;
    position: relative;
    flex-shrink: 0;
    box-shadow: 1px 2px 8px rgba(0,0,0,0.35);
    transition: transform 0.15s ease, box-shadow 0.15s ease;
    cursor: default;
    user-select: none;
  }

  .card.small {
    --cw: 42px;
    --ch: 60px;
  }

  .card.back {
    background: linear-gradient(135deg, #c1121f, #780000);
    border-color: rgba(0,0,0,0.5);
  }
  .card.back::after {
    content: '';
    position: absolute; inset: 4px;
    border: 1.5px solid rgba(255,255,255,0.15);
    border-radius: 5px;
    background: repeating-linear-gradient(
      45deg, transparent, transparent 4px,
      rgba(255,255,255,0.05) 4px, rgba(255,255,255,0.05) 8px
    );
  }

  .card.facedown {
    background: linear-gradient(135deg, #023e8a, #03045e);
    border-color: rgba(0,0,0,0.5);
    cursor: pointer;
  }
  .card.facedown::after {
    content: '';
    position: absolute; inset: 4px;
    border: 1.5px solid rgba(255,255,255,0.12);
    border-radius: 5px;
  }

  .card.playable { cursor: pointer; }
  .card.playable:hover {
    transform: translateY(-8px) scale(1.05);
    box-shadow: 2px 10px 24px rgba(0,0,0,0.5);
    z-index: 10;
  }

  .card.not-playable { opacity: 0.55; cursor: not-allowed; }

  .card.selected {
    transform: translateY(-18px) scale(1.08) !important;
    box-shadow: 0 0 0 3px #f4a261, 2px 10px 24px rgba(0,0,0,0.5) !important;
    z-index: 20;
  }

  .card-inner {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: space-between;
    padding: 4px 6px;
    height: 100%;
    color: #1a1a2e;
    font-family: 'Nunito', sans-serif;
    font-weight: 900;
  }
  .card-inner.red { color: #c1121f; }

  .rank { font-size: 16px; line-height: 1; align-self: flex-start; }
  .rank.bot { align-self: flex-end; transform: rotate(180deg); }
  .suit { font-size: 24px; line-height: 1; }

  .badge {
    position: absolute;
    top: 2px; right: 2px;
    width: 15px; height: 15px;
    border-radius: 50%;
    font-size: 8px;
    display: flex; align-items: center; justify-content: center;
    font-weight: 900;
    z-index: 5;
  }

  .badge-reset { background: #e9c46a; color: #fff; }
  .badge-invis { background: #a8dadc; color: #fff; }
  .badge-lower { background: #457b9d; color: #fff; }
  .badge-burn  { background: #e63946; color: #fff; }
</style>
