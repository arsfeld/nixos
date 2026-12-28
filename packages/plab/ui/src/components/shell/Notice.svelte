<script lang="ts">
  import type { Snippet } from 'svelte';
  import Icon from './Icon.svelte';

  let { kind = 'error', action, children }: { kind?: 'error' | 'warning'; action?: Snippet; children: Snippet } = $props();
</script>

<div
  role="alert"
  class={['flex items-center gap-3 rounded-xl px-4 py-2.5 text-sm ring-1', kind === 'error' ? 'bg-error/10 text-error ring-error/25' : 'bg-warning/10 text-warning ring-warning/25']}
>
  <Icon name="warning" class="size-4" />
  <span class="min-w-0 flex-1 break-words">{@render children()}</span>
  {@render action?.()}
</div>
