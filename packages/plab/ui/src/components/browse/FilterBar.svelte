<script lang="ts">
  import { mostCommon, valueOf, type Select, type Toggle } from '../../lib/filters';
  import type { FilterState } from '../../lib/filters.svelte';
  import Icon from '../shell/Icon.svelte';
  import type { List, Section } from '../../lib/types';

  let { kind, list, fs, shown }: { kind: Section | 'search'; list: List; fs: FilterState; shown: number } =
    $props();

  const games = $derived(kind === 'games');
  const search = $derived(kind === 'search');
  // A search is all time, and its results are not new or classified by production.
  const toggles = $derived<[Toggle, string][]>(
    search
      ? [['h24', 'Last 24h'], ['hide', 'Hide added']]
      : [
          ['h24', 'Last 24h'],
          ['new', 'New'],
          ['hide', 'Hide added'],
          // Only the Tracker and Indexers classify releases by production.
          ...(kind === 'video' || kind === 'indexers' ? [['hideInd', 'Hide industrial'] as [Toggle, string]] : []),
        ],
  );
  const selects = $derived.by(() => {
    const keys: [Exclude<Select, 'f'>, string][] = [
      ...(search ? [] : [['prod', 'Production'] as [Exclude<Select, 'f'>, string]]),
      ['cat', 'Category'],
      ['studio', 'Studio'],
      ['q', 'Quality'],
    ];
    const out: { key: Select; name: string; options: [string, number][] }[] = keys.map(([key, name]) => ({
      key,
      name,
      options: mostCommon(list.topics.map((t) => valueOf(t, key))),
    }));
    // The curated filters, in file order; at most one is active.
    if (list.curatedFilters.length)
      out.splice(1, 0, {
        key: 'f',
        name: 'Curated',
        options: list.curatedFilters.map((n) => [n, list.topics.filter((t) => t.filters.includes(n)).length]),
      });
    return out;
  });
  const tagCounts = $derived(mostCommon(list.topics.flatMap((t) => t.tags)));
  const known = $derived(new Set(tagCounts.map(([t]) => t)));
  const allTags = $derived([...known].sort());

  let typed = $state('');
  let open = $state(false);
  // The selects that are on, as chips; the tags follow them.
  const chosen = $derived(selects.filter((s) => fs.st[s.key]));
  const count = $derived(chosen.length + fs.st.tags.length);

  function addTyped() {
    const t = typed.trim().toLowerCase();
    typed = '';
    fs.addTag(t);
  }

  // Picking a datalist suggestion adds it at once.
  function onTagInput() {
    const v = typed.trim().toLowerCase();
    if (known.has(v)) {
      typed = '';
      fs.addTag(v);
    }
  }
</script>

<svelte:window onkeydown={(e) => e.key === 'Escape' && (open = false)} />

<!-- Raised while the filters are open: on a phone they are a sheet over the bottom bar. -->
<div class={['sticky top-14 -mx-4 mb-4 border-b border-white/5 bg-base-100 px-4 py-2 sm:-mx-6 sm:px-6', open ? 'z-40' : 'z-20']}>
  <div class="flex items-center gap-2">
    <div class="no-scrollbar flex min-w-0 gap-1.5 overflow-x-auto">
      {#each toggles as [k, name] (k)}
        <button type="button" aria-pressed={fs.st[k]}
          class={['h-8 shrink-0 cursor-pointer rounded-full px-3 text-xs font-medium ring-1 ring-inset transition-colors', fs.st[k] ? 'bg-primary/15 text-primary ring-primary/40' : 'text-base-content/60 ring-white/10 hover:text-base-content']}
          onclick={() => fs.toggle(k)}>{name}</button
        >
      {/each}
    </div>
    {#if !games}
      <div class="relative shrink-0">
        <button type="button" class={['btn btn-sm rounded-full', count ? 'btn-primary' : '']} aria-expanded={open} onclick={() => (open = !open)}>
          <Icon name="filter" class="size-4" />Filters{#if count}<span class="tabular-nums">{count}</span>{/if}
        </button>
        {#if open}
          <button type="button" class="fixed inset-0 z-40 cursor-default bg-black/60 sm:bg-transparent" aria-label="Close filters" onclick={() => (open = false)}></button>
          <div
            role="dialog"
            aria-label="Filters"
            class="fixed inset-x-0 bottom-0 z-50 flex max-h-[80dvh] flex-col gap-4 overflow-y-auto rounded-t-3xl bg-base-200 p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] shadow-2xl ring-1 ring-white/10 sm:absolute sm:inset-auto sm:top-full sm:right-0 sm:mt-2 sm:max-h-[70dvh] sm:w-96 sm:rounded-2xl sm:pb-5"
          >
            <div class="grid grid-cols-2 gap-3">
              {#each selects as s (s.key)}
                <label class="flex min-w-0 flex-col gap-1 text-xs text-base-content/55">
                  {s.name}
                  <select class="select w-full text-sm sm:select-sm" bind:value={fs.st[s.key]}>
                    <option value="">All</option>
                    {#each s.options as [v, n] (v)}<option value={v}>{v} ({n})</option>{/each}
                  </select>
                </label>
              {/each}
            </div>
            <div class="flex flex-col gap-2">
              <label class="flex flex-col gap-1 text-xs text-base-content/55">
                Tags
                <input
                  class="input w-full text-base sm:input-sm"
                  list="taglist"
                  placeholder="Add a tag"
                  autocomplete="off"
                  bind:value={typed}
                  oninput={onTagInput}
                  onkeydown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      addTyped();
                    }
                  }}
                />
              </label>
              <datalist id="taglist">{#each allTags as t (t)}<option value={t}></option>{/each}</datalist>
              <div class="flex flex-wrap gap-1.5">
                {#each tagCounts.slice(0, 20) as [t, n] (t)}
                  <button type="button" class={['btn btn-xs rounded-full', fs.st.tags.includes(t) && 'btn-primary']} onclick={() => fs.toggleTag(t)}>{t}<span class="opacity-50">{n}</span></button>
                {/each}
              </div>
            </div>
            <div class="flex gap-2">
              <button type="button" class="btn btn-ghost btn-sm flex-1" onclick={() => fs.clear()}>Clear</button>
              <button type="button" class="btn btn-primary btn-sm flex-1" onclick={() => (open = false)}>Show {shown}</button>
            </div>
          </div>
        {/if}
      </div>
    {/if}
    <span class="ml-auto hidden shrink-0 text-xs text-base-content/45 tabular-nums sm:inline">{shown} of {list.topics.length}</span>
  </div>
  {#if count}
    <div class="mt-2 flex flex-wrap gap-1.5">
      {#each chosen as s (s.key)}
        <button type="button" class="chip max-w-full cursor-pointer bg-primary/15 text-primary" aria-label={`Clear ${s.name}: ${fs.st[s.key]}`} onclick={() => (fs.st[s.key] = '')}>
          <span class="truncate">{fs.st[s.key]}</span><Icon name="close" class="size-3" />
        </button>
      {/each}
      {#each fs.st.tags as t (t)}
        <button type="button" class="chip max-w-full cursor-pointer bg-primary/15 text-primary" aria-label={`Clear tag ${t}`} onclick={() => fs.toggleTag(t)}>
          <span class="truncate">{t}</span><Icon name="close" class="size-3" />
        </button>
      {/each}
      <button type="button" class="chip cursor-pointer text-base-content/50 hover:text-base-content" onclick={() => fs.clear()}>Clear</button>
    </div>
  {/if}
</div>
