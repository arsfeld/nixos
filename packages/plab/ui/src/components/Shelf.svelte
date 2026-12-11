<script lang="ts">
  import type { Snippet } from 'svelte';

  // A titled row of cards that scrolls sideways. `ai` marks a row the assistant chose.
  let { title, ai = false, actions, children }: { title: string; ai?: boolean; actions?: Snippet; children: Snippet } = $props();
</script>

<section class="flex flex-col gap-2 min-w-0">
  <div class="flex flex-wrap items-center gap-2">
    <h3 class="font-semibold">{title}</h3>
    {#if ai}<span class="badge badge-sm badge-secondary" title="Chosen by the assistant">AI</span>{/if}
    <span class="flex-1"></span>
    {@render actions?.()}
  </div>
  <div class="flex gap-3 overflow-x-auto snap-x snap-mandatory pb-2 *:w-72 *:shrink-0 *:snap-start">
    {@render children()}
  </div>
</section>
