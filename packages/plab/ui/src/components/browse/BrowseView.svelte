<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import { isVisible, offered, prune, toHash } from '../../lib/filters';
  import { filters } from '../../lib/filters.svelte';
  import { age, isFresh } from '../../lib/format';
  import { SOURCES, searchUrl } from '../../lib/route';
  import { topics } from '../../lib/topics.svelte';
  import type { Section } from '../../lib/types';
  import ReleaseCard from '../cards/ReleaseCard.svelte';
  import Empty from '../shell/Empty.svelte';
  import Loading from '../shell/Loading.svelte';
  import Notice from '../shell/Notice.svelte';
  import PageHeader from '../shell/PageHeader.svelte';
  import FilterBar from './FilterBar.svelte';
  import NewReleasesPill from './NewReleasesPill.svelte';

  let { kind, q = '' }: { kind: Section | 'search'; q?: string } = $props();
  // kind is fixed for this instance: App keys ListView by view and query.
  const fs = untrack(() => filters[kind]);
  const section: Section = untrack(() => (kind === 'search' ? 'video' : kind));
  // Video and Indexers cards stream; Albums are links only.
  const streams = section === 'video' || section === 'indexers';

  fs.activate();
  onMount(() => {
    if (kind === 'search') void topics.search(q);
    else topics.ensure(kind);
  });

  // A search is one more view beside the sources, while it is open.
  const tabs: [Section | 'search', string, string][] = untrack(() =>
    kind === 'search' ? [...SOURCES, ['search', searchUrl(q), `“${q}”`]] : SOURCES,
  );

  const list = $derived(topics.lists[kind]);
  const newIds = $derived(kind === 'search' ? undefined : topics.newIds[kind]);
  const isNew = (id: number) => !!newIds?.has(String(id));
  const shown = $derived(
    list ? list.topics.filter((t) => isVisible(fs.st, t, isFresh(t.added, list.now), isNew(t.id))) : [],
  );
  const curated = $derived(list ? list.topics.filter((t) => t.filters.length).length : 0);

  // A saved value no longer offered would hide every card.
  $effect(() => {
    if (!list) return;
    const p = prune(fs.st, offered(list));
    if (p !== fs.st) fs.st = p;
  });
  $effect(() => {
    toHash(fs.st);
    untrack(() => fs.save());
  });
</script>

<PageHeader title="Browse" {tabs} active={kind}>
  {#snippet info()}
    {#if list && kind === 'search'}
      {list.topics.length} result{list.topics.length === 1 ? '' : 's'} on the tracker, all time
    {:else if list}
      {kind === 'video' ? 'Last 7 days' : 'Last 32 days'} · updated {age(list.updated, list.now)}
      {#if curated}· {curated} curated{/if}
      {#if list.pending}· {list.pending} queued{/if}
      {#if newIds?.size}· <span class="text-accent">{newIds.size} new</span>{/if}
    {/if}
  {/snippet}
</PageHeader>

{#if topics.errors[kind]}<div class="mb-4"><Notice>{topics.errors[kind]}</Notice></div>{/if}
{#if list?.error}<div class="mb-4"><Notice>{list.error}</Notice></div>{/if}
{#if kind !== 'search' && topics.stale[section]}<NewReleasesPill onreload={() => topics.load(section)} />{/if}

{#if list}
  <FilterBar {kind} {list} {fs} shown={shown.length} />
  {#if shown.length}
    <div class="card-grid">
      {#each shown as t (t.id)}
        <ReleaseCard topic={t} {section} now={list.now} topicUrl={list.topicUrl} isNew={isNew(t.id)} {fs} stream={streams} />
      {/each}
    </div>
  {:else if list.topics.length}
    <Empty icon="filter" title="Every release is filtered out">
      <button type="button" class="link" onclick={() => fs.showAll()}>Show all {list.topics.length}</button>
    </Empty>
  {:else if !list.error}
    <Empty icon="search" title={kind === 'search' ? 'Nothing found' : 'No releases'} />
  {/if}
{:else if !topics.errors[kind]}
  <Loading cards={12} />
{/if}
