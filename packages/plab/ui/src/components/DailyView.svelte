<script lang="ts">
  import { onMount } from 'svelte';
  import { fetchDiscover, fetchRecent } from '../lib/api';
  import type { DiscoverRow, SceneCardData } from '../lib/types';
  import { unvotedFirst } from '../lib/votes';
  import { votes } from '../lib/votes.svelte';
  import { GET_MAX, dailyAnswer, groupPicks, show, withoutPicked } from '../lib/daily';
  import { daily } from '../lib/daily.svelte';
  import { live } from '../lib/events.svelte';
  import { link } from '../lib/router.svelte';
  import Gallery from './Gallery.svelte';
  import Navbar from './Navbar.svelte';
  import Picks from './Picks.svelte';
  import Player from './Player.svelte';
  import SceneCard from './SceneCard.svelte';
  import Shelf from './Shelf.svelte';

  let gallery = $state<ReturnType<typeof Gallery>>();
  let player = $state<ReturnType<typeof Player>>();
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
  const ongallery = (images: string[]) => gallery?.open(images);
  const onstream = (id: number) => player?.open(id);
</script>

<Navbar />
<section class="flex flex-col gap-6">
  <div class="flex flex-wrap items-center gap-2">
    <h2 class="text-lg font-semibold">For you</h2>
    {#if d?.generatedOn}<span class="text-sm text-base-content/60">picks for {d.generatedOn}</span>{/if}
    {#if d?.refreshing}
      <span class="flex items-center gap-1 text-sm text-base-content/60"><span class="loading loading-dots loading-sm"></span>refreshing…</span>
    {/if}
    <span class="flex-1"></span>
    {#if c}<a class="btn btn-sm" href={`/assistant/${c.id}`} use:link>Ask about these</a>{/if}
    {#if d?.ready}
      <button class="btn btn-primary btn-sm" disabled={daily.busy || d.refreshing} onclick={() => daily.refresh()}>Refresh</button>
    {/if}
  </div>

  {#if daily.error}<div role="alert" class="alert alert-error">{daily.error}</div>{/if}
  {#if d?.error}
    <div role="alert" class="alert alert-error">
      <span>{d.error}</span>
      {#if d.ready}
        <button class="btn btn-sm" disabled={daily.busy || d.refreshing} onclick={() => daily.refresh()}>Retry</button>
      {/if}
    </div>
  {/if}

  {#if show(d) === 'loading'}
    <span class="loading loading-dots loading-md"></span>
  {:else if show(d) === 'first'}
    <div class="flex items-center gap-2 text-base-content/60"><span class="loading loading-dots loading-sm"></span>Picking for today…</div>
  {:else if show(d) === 'empty' && !d?.error}
    <p class="text-base-content/60">No picks yet.</p>
  {:else if c}
    {#if c.degraded.includes('stash')}
      <div role="alert" class="alert alert-warning text-sm">Stash could not be reached: no watch picks, and the profile has only streams.</div>
    {/if}
    {#if c.scenesUnavailable}
      <div role="alert" class="alert alert-warning text-sm">Stash is not answering; watch picks are hidden.</div>
    {/if}
    {#if answer?.text}
      <button class={['text-left text-sm whitespace-pre-wrap text-base-content/70', !expanded && 'line-clamp-2']} onclick={() => (expanded = !expanded)}>{answer.text}</button>
    {/if}
    {#if groups.watch.length}
      <Shelf title="Picked for you" ai>
        <Picks {c} items={groups.watch} {ongallery} {onstream} bare />
      </Shelf>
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
      <Picks {c} items={groups.get.slice(0, GET_MAX)} {ongallery} {onstream} bare />
    </Shelf>
  {/if}
</section>

<Gallery bind:this={gallery} />
<Player bind:this={player} />
