<script lang="ts">
  import { LIBRARY, type LibraryTab } from '../../lib/route';
  import PageHeader from '../shell/PageHeader.svelte';
  import VotesView from './VotesView.svelte';
  import WatchlistView from './WatchlistView.svelte';

  let { tab }: { tab: LibraryTab } = $props();
</script>

<PageHeader title="Library" tabs={LIBRARY} active={tab} />
{#if tab === 'watchlist'}<WatchlistView />{:else}<VotesView {tab} />{/if}
