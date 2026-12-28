<script lang="ts">
  import { fetchGrabLog } from '../../lib/api';
  import { deleted } from '../../lib/deleted.svelte';
  import { Latest } from '../../lib/latest';
  import { studios } from '../../lib/grablog';
  import type { GrabLogReply } from '../../lib/types';
  import GrabPoster from './GrabPoster.svelte';
  import Empty from '../shell/Empty.svelte';
  import Loading from '../shell/Loading.svelte';
  import Notice from '../shell/Notice.svelte';

  let data = $state<GrabLogReply | null>(null);
  let error = $state('');
  let studio = $state('');

  const latest = new Latest<'load'>();

  async function load() {
    const token = latest.next('load');
    try {
      const r = await fetchGrabLog();
      if (latest.current('load', token)) {
        data = r;
        error = '';
      }
    } catch {
      if (latest.current('load', token)) error = 'plab not responding';
    }
  }

  // Every delete (here, another page or tab) reloads, so a poster turns Deleted from the
  // server's record too; one deleted here turns at once from the store, before the reply.
  $effect(() => {
    void deleted.ids;
    void load();
  });

  const grabs = $derived(data?.grabs ?? []);
  const shown = $derived(studio ? grabs.filter((g) => g.studio === studio) : grabs);
</script>

<div class="mb-4 flex flex-wrap items-center gap-3">
  <p class="max-w-prose text-sm text-base-content/60">
    The grab job takes one 1080p copy of every new scene, published in the last 30 days, from each followed studio.
  </p>
  {#if grabs.length}
    <select class="select select-sm ml-auto w-auto rounded-full" bind:value={studio} aria-label="Studio">
      <option value="">All studios</option>
      {#each studios(grabs) as [name, n] (name)}<option value={name}>{name} ({n})</option>{/each}
    </select>
  {/if}
</div>
{#if error}<div class="mb-4"><Notice>{error}</Notice></div>{/if}
{#if data?.error}<div class="mb-4"><Notice kind="warning">No posters: {data.error}</Notice></div>{/if}
{#if !data && !error}
  <Loading />
{:else if data && !grabs.length}
  <Empty icon="activity" title="No grabs yet" />
{:else}
  <div class="card-grid">
    {#each shown as g, i (`${g.studio}\u0000${g.title}\u0000${g.at ?? i}`)}
      <GrabPoster grab={g} now={data?.now ?? 0} />
    {/each}
  </div>
{/if}
