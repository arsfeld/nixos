<script lang="ts" generics="K extends string">
  import type { Snippet } from 'svelte';
  import { link } from '../../lib/router.svelte';

  // A page's title, what it holds, and the views inside it.
  let {
    title,
    tabs = [],
    active,
    info,
    actions,
  }: { title: string; tabs?: [K, string, string][]; active?: K; info?: Snippet; actions?: Snippet } = $props();

  // On a phone the tabs scroll sideways: keep the open one in sight.
  const shown = (node: HTMLElement, on: boolean) => {
    const show = (is: boolean) => {
      const row = node.parentElement;
      if (is && row) row.scrollLeft = node.offsetLeft - row.offsetLeft - 16;
    };
    show(on);
    return { update: show };
  };
</script>

<header class="mb-4 flex flex-col gap-3">
  <div class="flex min-h-8 flex-wrap items-center gap-x-3 gap-y-1">
    <h1 class="text-2xl font-bold tracking-tight">{title}</h1>
    {#if info}<p class="text-sm text-base-content/55">{@render info()}</p>{/if}
    {#if actions}<div class="ml-auto flex items-center gap-2">{@render actions()}</div>{/if}
  </div>
  {#if tabs.length}
    <nav class="no-scrollbar -mx-4 flex gap-1 overflow-x-auto px-4 sm:mx-0 sm:px-0" aria-label={title}>
      {#each tabs as [key, href, name] (key)}
        <a
          {href}
          use:link
          use:shown={key === active}
          aria-current={key === active ? 'page' : undefined}
          class={[
            'flex h-9 shrink-0 items-center rounded-full px-4 text-sm font-medium ring-1 transition-colors',
            key === active
              ? 'bg-base-content text-base-100 ring-transparent'
              : 'bg-base-200 text-base-content/70 ring-white/5 hover:text-base-content',
          ]}>{name}</a
        >
      {/each}
    </nav>
  {/if}
</header>
