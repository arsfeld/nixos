<script lang="ts">
  import type { Snippet } from 'svelte';
  import Icon, { type IconName } from './Icon.svelte';

  let { icon, title, children }: { icon: IconName; title: string; children?: Snippet } = $props();
</script>

<div class="mx-auto flex max-w-md flex-col items-center gap-2 py-16 text-center">
  <span class="mb-2 grid size-14 place-items-center rounded-full bg-base-200 text-base-content/40"><Icon name={icon} class="size-6" /></span>
  <h2 class="font-semibold">{title}</h2>
  {#if children}<div class="text-sm text-base-content/60">{@render children()}</div>{/if}
</div>
