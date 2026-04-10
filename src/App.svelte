<script>
  import { gameState } from './lib/stores/socket.js'
  import Lobby from './lib/components/Lobby.svelte'
  import GameTable from './lib/components/GameTable.svelte'

  $: state = $gameState
  $: inGame = state?.phase === 'swap' || state?.phase === 'play' || state?.phase === 'finished'
</script>

{#if inGame}
  <GameTable />
{:else}
  <Lobby />
{/if}

<style>
  :global(*, *::before, *::after) { box-sizing: border-box; margin: 0; padding: 0; }
  :global(html, body) { height: 100%; font-family: 'Nunito', sans-serif; }
</style>
