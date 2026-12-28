<script lang="ts">
  import { pageContext } from '../../lib/assistant';
  import { assistant } from '../../lib/assistant.svelte';
  import { filters } from '../../lib/filters.svelte';
  import { describe } from '../../lib/route';
  import { router } from '../../lib/router.svelte';
  import Icon from '../shell/Icon.svelte';
  import Thread from './Thread.svelte';

  const page = $derived.by(() => {
    const r = router.route;
    const name = describe(r);
    const fs = r.view === 'browse' ? filters[r.source].st : r.view === 'search' ? filters.search.st : null;
    return { name, context: pageContext(name, fs) };
  });

  function onkeydown(e: KeyboardEvent) {
    // A dialog over the panel (the player, the gallery) takes Escape for itself.
    if (e.key === 'Escape' && !document.querySelector('dialog[open]')) assistant.setPanel(false);
  }
</script>

<svelte:window {onkeydown} />

<!-- Beside the page when there is room, over it otherwise, and all of a phone. -->
<aside
  aria-label="Assistant"
  class="fixed inset-0 z-40 flex flex-col bg-base-100 sm:left-auto sm:w-[26rem] sm:border-l sm:border-white/10 sm:shadow-2xl xl:sticky xl:top-14 xl:z-10 xl:h-[calc(100dvh-3.5rem)] xl:shrink-0 xl:shadow-none"
>
  <header class="flex h-14 shrink-0 items-center gap-1 border-b border-white/5 px-3 xl:h-12">
    <h2 class="min-w-0 flex-1 truncate px-1 text-sm font-semibold">{assistant.current?.title ?? 'Assistant'}</h2>
    <button type="button" class="btn btn-ghost btn-circle btn-sm" aria-label="New chat" title="New chat" onclick={() => { void assistant.open(null); assistant.focus = true; }}><Icon name="plus" /></button>
    <button type="button" class="btn btn-ghost btn-circle btn-sm" aria-label="Open the Assistant page" title="Open the Assistant page"
      onclick={() => router.go(assistant.current ? `/assistant/${assistant.current.id}` : '/assistant')}><Icon name="expand" class="size-4" /></button>
    <button type="button" class="btn btn-ghost btn-circle btn-sm" aria-label="Close" title="Close" onclick={() => assistant.setPanel(false)}><Icon name="close" /></button>
  </header>
  <div class="min-h-0 flex-1"><Thread {page} /></div>
</aside>
