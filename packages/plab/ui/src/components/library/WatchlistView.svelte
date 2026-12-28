<script lang="ts">
  import { fetchWatchlist } from '../../lib/api';
  import { age } from '../../lib/format';
  import { Latest } from '../../lib/latest';
  import type { WatchlistReply } from '../../lib/types';
  import { watchlist } from '../../lib/watchlist.svelte';
  import SceneCard from '../cards/SceneCard.svelte';
  import Empty from '../shell/Empty.svelte';
  import Loading from '../shell/Loading.svelte';
  import Notice from '../shell/Notice.svelte';

  let data = $state<WatchlistReply | null>(null);
  let error = $state<string | null>(null);
  const latest = new Latest<'load'>();

  async function load() {
    const token = latest.next('load');
    try {
      const r = await fetchWatchlist();
      if (latest.current('load', token)) {
        data = r;
        error = r.error;
      }
    } catch (e) {
      if (latest.current('load', token)) error = e instanceof Error ? e.message : String(e);
    }
  }

  // Every change to the queued set (this page, another tab, a reconnect) reloads; a scene
  // unqueued here leaves at once through the filter below, before the reload answers.
  $effect(() => {
    void watchlist.ids;
    void load();
  });

  const scenes = $derived((data?.scenes ?? []).filter((s) => watchlist.ids.has(s.id)));
</script>

{#if error}<div class="mb-4"><Notice>{error}</Notice></div>{/if}
{#if !data && !error}
  <Loading />
{:else if data && !scenes.length && !error}
  <Empty icon="library" title="Nothing queued">The bookmark on any card for a scene that's in Stash adds it here.</Empty>
{:else}
  <div class="card-grid">
    {#each scenes as s (s.id)}
      <SceneCard scene={s} reason={`added ${age(s.addedAt, data?.now ?? 0)}`} />
    {/each}
  </div>
{/if}
