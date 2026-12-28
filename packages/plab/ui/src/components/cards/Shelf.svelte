<script lang="ts">
  import type { Snippet } from 'svelte';
  import Icon from '../shell/Icon.svelte';

  // A titled row of cards that scrolls sideways. `ai` marks a row the assistant chose.
  let { title, ai = false, actions, children }: { title: string; ai?: boolean; actions?: Snippet; children: Snippet } = $props();
</script>

<section class="flex min-w-0 flex-col gap-3">
  <div class="flex flex-wrap items-center gap-2">
    <h2 class="text-lg font-semibold tracking-tight">{title}</h2>
    {#if ai}<span class="text-primary" title="Chosen by the assistant"><Icon name="daily" class="size-4" /></span>{/if}
    <span class="flex-1"></span>
    {@render actions?.()}
  </div>
  <div class="no-scrollbar -mx-4 flex snap-x scroll-px-4 gap-4 overflow-x-auto px-4 pt-1 pb-4 *:w-72 *:shrink-0 *:snap-start">
    {@render children()}
  </div>
</section>
