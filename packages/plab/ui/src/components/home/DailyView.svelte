<script lang="ts">
  import { onMount } from 'svelte';
  import { fetchDiscover, fetchRecent } from '../../lib/api';
  import type { DiscoverRow, SceneCardData } from '../../lib/types';
  import { unvotedFirst } from '../../lib/votes';
  import { votes } from '../../lib/votes.svelte';
  import { GET_MAX, dailyAnswer, groupPicks, show, withoutPicked } from '../../lib/daily';
  import { daily } from '../../lib/daily.svelte';
  import { live } from '../../lib/events.svelte';
  import { assistant } from '../../lib/assistant.svelte';
  import Picks from '../assistant/Picks.svelte';
  import SceneCard from '../cards/SceneCard.svelte';
  import Shelf from '../cards/Shelf.svelte';
  import Empty from '../shell/Empty.svelte';
  import Icon from '../shell/Icon.svelte';
  import Loading from '../shell/Loading.svelte';
  import Notice from '../shell/Notice.svelte';
  import PageHeader from '../shell/PageHeader.svelte';

  let expanded = $state(false);

  // Scenes watched lately, to vote on. A failure hides the row: it is a convenience.
  let recent = $state<SceneCardData[]>([]);
  const recentShown = $derived(unvotedFirst(recent, votes.map));

  // The library's shelves, none of them the assistant's. A failure hides them, as above.
  let discover = $state<DiscoverRow[]>([]);

  onMount(() => {
    void daily.load();
    fetchRecent().then(
      (s) => (recent = s),
      () => {},
    );
    fetchDiscover().then(
      (r) => (discover = r),
      () => {},
    );
  });

  // The first load can be answered before the event stream subscribes, so a generation that
  // ends in between publishes an event nobody hears. Once both are in, load again if needed.
  let synced = false;
  $effect(() => {
    if (synced || !live.connected || !daily.data) return;
    synced = true;
    if (daily.data.refreshing) void daily.load();
  });

  const d = $derived(daily.data);
  const c = $derived(d?.conversation ?? null);
  const answer = $derived(c ? dailyAnswer(c) : null);
  const groups = $derived(c && answer ? groupPicks(c, answer) : { watch: [], get: [] });
  const shelves = $derived(withoutPicked(discover, groups.watch));

  function ask(id: number) {
    void assistant.open(id);
    assistant.setPanel(true);
  }
</script>

<PageHeader title="For you">
  {#snippet info()}
    {#if d?.refreshing}<span class="flex items-center gap-1.5"><span class="loading loading-dots loading-xs"></span>picking…</span>
    {:else if d?.generatedOn}picks for {d.generatedOn}{/if}
  {/snippet}
  {#snippet actions()}
    {#if c}<button type="button" class="btn btn-sm rounded-full" onclick={() => ask(c.id)}><Icon name="assistant" class="size-4" />Ask about these</button>{/if}
    {#if d?.ready}
      <button type="button" class="btn btn-ghost btn-sm rounded-full" disabled={daily.busy || d.refreshing} onclick={() => daily.refresh()}>Refresh</button>
    {/if}
  {/snippet}
</PageHeader>

{#snippet retry()}
  <button type="button" class="btn btn-sm" disabled={daily.busy || d?.refreshing} onclick={() => daily.refresh()}>Retry</button>
{/snippet}

<section class="flex flex-col gap-7">
  {#if daily.error}<Notice>{daily.error}</Notice>{/if}
  {#if d?.error}<Notice action={d.ready ? retry : undefined}>{d.error}</Notice>{/if}

  {#if show(d) === 'loading'}
    {#if !daily.error}<Loading cards={4} />{/if}
  {:else if show(d) === 'first'}
    <Empty icon="daily" title="Picking for today">The first picks take a minute or so.</Empty>
  {:else if show(d) === 'empty' && !d?.error}
    <Empty icon="daily" title="No picks yet" />
  {:else if c}
    {#if c.degraded.includes('stash')}<Notice kind="warning">Stash could not be reached: no watch picks, and the profile has only streams.</Notice>{/if}
    {#if c.scenesUnavailable}<Notice kind="warning">Stash is not answering; watch picks are hidden.</Notice>{/if}
    {#if answer?.text}
      <button type="button" class={['max-w-prose cursor-pointer text-left text-sm leading-6 whitespace-pre-wrap text-base-content/65', !expanded && 'line-clamp-2']} onclick={() => (expanded = !expanded)}>{answer.text}</button>
    {/if}
    {#if groups.watch.length}
      <Shelf title="Picked for you" ai><Picks {c} items={groups.watch} /></Shelf>
    {/if}
  {/if}

  {#each shelves as row (row.key)}
    <Shelf title={row.title}>
      {#each row.scenes as scene (scene.id)}
        <SceneCard {scene} />
      {/each}
    </Shelf>
  {/each}

  {#if recentShown.length}
    <Shelf title="Recently watched">
      {#each recentShown as scene (scene.id)}
        <SceneCard {scene} />
      {/each}
    </Shelf>
  {/if}

  {#if c && groups.get.length}
    <Shelf title="Worth grabbing" ai>
      <Picks {c} items={groups.get.slice(0, GET_MAX)} />
    </Shelf>
  {/if}
</section>
