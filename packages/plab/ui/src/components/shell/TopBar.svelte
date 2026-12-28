<script lang="ts">
  import { assistant } from '../../lib/assistant.svelte';
  import { live } from '../../lib/events.svelte';
  import { jobs } from '../../lib/jobs.svelte';
  import { pageOf, searchUrl } from '../../lib/route';
  import { link, router } from '../../lib/router.svelte';
  import Icon from './Icon.svelte';
  import { PAGES } from './nav';

  let q = $state('');
  // Phones show the search box only when asked.
  let searching = $state(false);
  let input = $state<HTMLInputElement>();

  const page = $derived(pageOf(router.route));
  const running = $derived(jobs.list.filter((j) => j.state === 'running').length);
  // The Assistant page goes on with the conversation the panel has open.
  const href = (p: (typeof PAGES)[number]) =>
    p.page === 'assistant' && assistant.current ? `/assistant/${assistant.current.id}` : p.href;

  $effect(() => {
    q = router.route.view === 'search' ? router.route.q : '';
  });

  function submit(e: SubmitEvent) {
    e.preventDefault();
    if (!q.trim()) return;
    searching = false;
    input?.blur();
    router.go(searchUrl(q.trim()));
  }

  function openSearch() {
    searching = true;
    requestAnimationFrame(() => input?.focus());
  }

  function onkeydown(e: KeyboardEvent) {
    if (e.key !== '/' || e.metaKey || e.ctrlKey || e.altKey) return;
    const t = e.target as HTMLElement;
    if (t.closest('input, textarea, select, dialog') || t.isContentEditable) return;
    e.preventDefault();
    openSearch();
  }
</script>

<svelte:window {onkeydown} />

<header class="sticky top-0 z-30 flex h-14 items-center gap-2 border-b border-white/5 bg-base-100/90 px-3 backdrop-blur-lg sm:gap-4 sm:px-5">
  <a href="/" use:link class={['flex items-center gap-2 text-lg font-bold tracking-tight', searching && 'hidden sm:flex']}>
    plab
    <span
      class={['size-1.5 rounded-full', live.connected ? 'bg-success' : 'animate-pulse bg-warning']}
      title={live.connected ? 'Live' : 'Reconnecting'}
    ></span>
  </a>

  <nav class="hidden items-center gap-1 md:flex" aria-label="Pages">
    {#each PAGES as p (p.page)}
      <a
        href={href(p)}
        use:link
        aria-current={page === p.page ? 'page' : undefined}
        class={[
          'flex h-9 items-center gap-2 rounded-full px-3.5 text-sm font-medium transition-colors',
          page === p.page ? 'bg-primary/15 text-primary' : 'text-base-content/65 hover:bg-white/5 hover:text-base-content',
        ]}
      >
        {p.name}
        {#if p.page === 'activity' && running}
          <span class="badge badge-xs badge-success" title={`${running} running`}>{running}</span>
        {/if}
      </a>
    {/each}
  </nav>

  <span class="flex-1" class:hidden={searching}></span>

  <form role="search" class={['relative sm:block', searching ? 'block flex-1 sm:flex-none' : 'hidden']} onsubmit={submit}>
    <Icon name="search" class="pointer-events-none absolute top-1/2 left-3 z-10 size-4 -translate-y-1/2 text-base-content/40" />
    <input
      bind:this={input}
      bind:value={q}
      type="search"
      enterkeyhint="search"
      placeholder="Search the tracker"
      aria-label="Search the tracker"
      class="input h-9 w-full rounded-full border-white/10 bg-base-200 pl-9 text-base sm:w-52 sm:text-sm lg:w-72"
    />
  </form>
  {#if searching}
    <button type="button" class="btn btn-ghost btn-circle btn-sm sm:hidden" aria-label="Close search" onclick={() => (searching = false)}><Icon name="close" /></button>
  {:else}
    <button type="button" class="btn btn-ghost btn-circle sm:hidden" aria-label="Search" onclick={openSearch}><Icon name="search" /></button>
  {/if}
  {#if page !== 'assistant'}
    <button
      type="button"
      class={['btn btn-circle relative border-white/10 md:btn-sm', searching && 'hidden sm:inline-flex', assistant.panel ? 'btn-primary' : 'btn-ghost']}
      aria-label="Assistant"
      aria-expanded={assistant.panel}
      title="Ask the assistant"
      onclick={() => assistant.setPanel(!assistant.panel)}
    >
      <Icon name="assistant" class="size-5 md:size-4" />
      {#if assistant.unseen}<span class="absolute top-0 right-0 size-2.5 rounded-full bg-accent" title="A reply is waiting"></span>
      {:else if assistant.busy && !assistant.panel}<span class="absolute top-0 right-0 size-2.5 animate-pulse rounded-full bg-primary"></span>{/if}
    </button>
  {/if}
</header>
