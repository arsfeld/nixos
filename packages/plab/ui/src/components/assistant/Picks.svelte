<script lang="ts">
  import { pickNote, type Resolved } from '../../lib/assistant';
  import { FilterState } from '../../lib/filters.svelte';
  import type { Conversation } from '../../lib/types';
  import ReleaseCard from '../cards/ReleaseCard.svelte';
  import SceneCard from '../cards/SceneCard.svelte';

  // The cards alone: the row or grid around them lays them out.
  let { c, items }: { c: Conversation; items: Resolved[] } = $props();
  const fs = new FilterState(null);
</script>

{#each items as r, i (i)}
  {#if r.kind === 'topic'}
    <ReleaseCard topic={r.topic} section={r.topic.section} reason={r.pick.reason} note={pickNote(r.topic)} now={c.now} topicUrl={c.topicUrl} {fs} stream />
  {:else}
    <SceneCard scene={r.scene} reason={r.pick.reason} />
  {/if}
{/each}
