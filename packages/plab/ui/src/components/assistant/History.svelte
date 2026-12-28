<script lang="ts">
  import { assistant } from '../../lib/assistant.svelte';
  import { byDate } from '../../lib/history';
  import { link } from '../../lib/router.svelte';
  import Icon from '../shell/Icon.svelte';

  let { onpick }: { onpick?: () => void } = $props();
  const groups = $derived(byDate(assistant.list, new Date()));
</script>

<div class="flex h-full flex-col gap-3 p-3">
  <a class="btn btn-sm h-9 justify-start gap-2 rounded-xl" href="/assistant" use:link onclick={onpick}><Icon name="plus" class="size-4" />New chat</a>
  <div class="min-h-0 flex-1 overflow-y-auto">
    {#each groups as [label, list] (label)}
      <h2 class="px-2 pt-3 pb-1 text-xs font-medium text-base-content/40">{label}</h2>
      <ul>
        {#each list as c (c.id)}
          {@const on = assistant.current?.id === c.id}
          <li class={['group flex items-center rounded-lg pr-1', on ? 'bg-primary/15 text-primary' : 'text-base-content/70 hover:bg-white/5']}>
            <a class="min-w-0 flex-1 truncate px-2 py-2 text-sm" href={`/assistant/${c.id}`} use:link onclick={onpick} title={c.title} aria-current={on ? 'page' : undefined}>{c.title}</a>
            <button
              type="button"
              class="grid size-8 shrink-0 cursor-pointer place-items-center rounded-md text-base-content/40 hover:text-error focus-visible:opacity-100 pointer-fine:opacity-0 pointer-fine:group-hover:opacity-100"
              aria-label={`Delete ${c.title}`}
              title="Delete"
              onclick={() => assistant.remove(c.id)}><Icon name="trash" class="size-4" /></button
            >
          </li>
        {/each}
      </ul>
    {:else}
      <p class="px-2 py-3 text-sm text-base-content/45">No conversations yet.</p>
    {/each}
  </div>
</div>
