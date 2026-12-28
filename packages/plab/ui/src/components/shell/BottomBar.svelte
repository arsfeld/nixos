<script lang="ts">
  import { assistant } from '../../lib/assistant.svelte';
  import { jobs } from '../../lib/jobs.svelte';
  import { pageOf } from '../../lib/route';
  import { link, router } from '../../lib/router.svelte';
  import Icon from './Icon.svelte';
  import { PAGES } from './nav';

  const page = $derived(pageOf(router.route));
  const running = $derived(jobs.list.some((j) => j.state === 'running'));
</script>

<nav class="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-white/5 bg-base-100/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-lg md:hidden" aria-label="Pages">
  {#each PAGES as p (p.page)}
    <a
      href={p.page === 'assistant' && assistant.current ? `/assistant/${assistant.current.id}` : p.href}
      use:link
      aria-current={page === p.page ? 'page' : undefined}
      class={['relative flex h-14 flex-col items-center justify-center gap-1 text-[0.68rem] font-medium', page === p.page ? 'text-primary' : 'text-base-content/55']}
    >
      <Icon name={p.icon} />
      {p.name}
      {#if p.page === 'activity' && running}<span class="absolute top-2 left-1/2 ml-2.5 size-2 rounded-full bg-success"></span>{/if}
    </a>
  {/each}
</nav>
