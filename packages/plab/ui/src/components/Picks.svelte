<script lang="ts">
  import { pickNote, type Resolved } from '../lib/assistant';
  import { FilterState } from '../lib/filters.svelte';
  import type { Conversation } from '../lib/types';
  import Card from './Card.svelte';
  import SceneCard from './SceneCard.svelte';

  // `bare` renders the cards alone, for a container that lays them out (a Shelf).
  let {
    c,
    items,
    ongallery,
    onstream,
    bare = false,
  }: {
    c: Conversation;
    items: Resolved[];
    ongallery: (images: string[]) => void;
    onstream: (id: number) => void;
    bare?: boolean;
  } = $props();

  const fs = new FilterState(null);
</script>

{#snippet cards()}
  {#each items as r, i (i)}
    {#if r.kind === 'topic'}
      <div class="flex flex-col gap-1">
        <span class="text-sm italic"><span class="badge badge-sm mr-1">{r.pick.action}</span>{r.pick.reason}</span>
        <Card topic={r.topic} section={r.topic.section} note={pickNote(r.topic)} now={c.now} topicUrl={c.topicUrl} isNew={false} {fs} stream={true} {ongallery} {onstream} />
      </div>
    {:else}
      <SceneCard scene={r.scene} reason={r.pick.reason} />
    {/if}
  {/each}
{/snippet}

{#if bare}
  {@render cards()}
{:else}
  <div class="grid gap-3 grid-cols-[repeat(auto-fill,minmax(18rem,1fr))]">
    {@render cards()}
  </div>
{/if}
