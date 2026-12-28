<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import { assistant } from '../../lib/assistant.svelte';
  import { link, router } from '../../lib/router.svelte';
  import Icon from '../shell/Icon.svelte';
  import History from './History.svelte';
  import Thread from './Thread.svelte';

  // The history is a column on a wide screen, and a drawer on a narrow one.
  let drawer = $state(false);

  onMount(() => {
    void assistant.load();
    assistant.unseen = false;
  });
  $effect(() => {
    const r = router.route;
    if (r.view === 'assistant') untrack(() => void assistant.open(r.id));
  });
</script>

<svelte:window onkeydown={(e) => e.key === 'Escape' && (drawer = false)} />

<div class="flex h-[calc(100dvh-3.5rem-3.5rem-env(safe-area-inset-bottom))] md:h-[calc(100dvh-3.5rem)]">
  <aside class="hidden w-72 shrink-0 border-r border-white/5 lg:block"><History /></aside>
  {#if drawer}
    <button type="button" class="fixed inset-0 z-40 bg-black/60 lg:hidden" aria-label="Close history" onclick={() => (drawer = false)}></button>
    <aside class="fixed inset-y-0 left-0 z-50 w-80 max-w-[85vw] bg-base-100 shadow-2xl lg:hidden"><History onpick={() => (drawer = false)} /></aside>
  {/if}

  <section class="flex min-w-0 flex-1 flex-col">
    <header class="flex h-12 shrink-0 items-center gap-1 px-3 lg:px-5">
      <button type="button" class="btn btn-ghost btn-circle btn-sm lg:hidden" aria-label="History" onclick={() => (drawer = true)}><Icon name="history" /></button>
      <h1 class="min-w-0 flex-1 truncate text-sm font-medium text-base-content/70">{assistant.current?.title ?? 'New chat'}</h1>
      <a class="btn btn-ghost btn-circle btn-sm lg:hidden" aria-label="New chat" href="/assistant" use:link><Icon name="plus" /></a>
    </header>
    <div class="min-h-0 flex-1"><Thread /></div>
  </section>
</div>
