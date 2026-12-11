<script lang="ts">
  import { onMount } from 'svelte';
  import {
    ago,
    cutoff,
    lastTrained,
    pct,
    pill,
    runNote,
    scenesWithTag,
    sortTags,
    totals,
    visibleTags,
    type TagKey,
  } from '../lib/autotag';
  import { autotag } from '../lib/autotag.svelte';
  import { clock } from '../lib/clock.svelte';
  import { duration } from '../lib/format';
  import Navbar from './Navbar.svelte';
  import SceneCard from './SceneCard.svelte';

  /** Scene cards shown at first, and added per "Show more". */
  const PAGE = 60;

  let tab = $state<'scenes' | 'tags' | 'runs'>('scenes');
  let sortKey = $state<TagKey>('written');
  let desc = $state(true);
  let tag = $state<string | null>(null);
  let limit = $state(PAGE);
  let query = $state('');
  let allTags = $state(false);

  onMount(() => {
    void autotag.load();
  });

  const data = $derived(autotag.data);
  const last = $derived(data?.runs[0] ?? null);
  const model = $derived(lastTrained(data?.runs ?? []));
  const sum = $derived(totals(data?.scenes ?? []));
  const eligible = $derived((data?.tagStats ?? []).filter((t) => t.eligible).length);
  const listed = $derived(visibleTags(data?.tagStats ?? [], false, '').length);
  const tags = $derived(sortTags(visibleTags(data?.tagStats ?? [], allTags, query), sortKey, desc));
  const shown = $derived(scenesWithTag(data?.scenes ?? [], tag));

  const columns: [TagKey, string, string][] = [
    ['name', 'Tag', ''],
    ['written', 'Written', 'still on their scenes'],
    ['removed', 'Removed', 'taken off by hand in Stash'],
    ['pruned', 'Pruned', 'taken back for falling ineligible'],
    ['cutoff', 'Cutoff', 'written when its probability is at least this'],
    ['precision', 'Precision', 'cross-validated, at its cutoff (at 50% when it has none)'],
    ['recall', 'Recall', 'cross-validated, at its cutoff (at 50% when it has none)'],
    ['support', 'Support', 'training scenes carrying it'],
  ];

  function sortBy(key: TagKey) {
    if (sortKey === key) desc = !desc;
    else {
      sortKey = key;
      desc = key !== 'name';
    }
  }

  /** Show the scenes `name` was written on, or all of them again when it is already chosen. */
  function pick(name: string | null) {
    tag = tag === name ? null : name;
    limit = PAGE;
    tab = 'scenes';
  }

  /** A count, blank when zero so the columns that are mostly zeros read as empty. */
  const n = (x: number) => (x ? String(x) : '');

  const when = (t: number) =>
    new Date(t * 1000).toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
</script>

<Navbar>{sum.scenes} scene{sum.scenes === 1 ? '' : 's'} tagged</Navbar>
{#if autotag.error}<div role="alert" class="alert alert-error mb-4">{autotag.error}</div>{/if}
{#if !data}
  {#if !autotag.error}<span class="loading loading-dots loading-md"></span>{/if}
{:else}
  <section class="flex flex-col gap-4">
    <div class="stats grid-flow-row grid-cols-2 lg:grid-cols-4 bg-base-200 w-full">
      <div class="stat">
        <div class="stat-title">Scenes tagged</div>
        <div class="stat-value text-3xl">{sum.scenes}</div>
        <div class="stat-desc whitespace-normal">{sum.written} tags written</div>
      </div>
      <div class="stat">
        <div class="stat-title">Removed by hand</div>
        <div class="stat-value text-3xl">{sum.share === null ? '–' : pct(sum.share)}</div>
        <div class="stat-desc whitespace-normal">{sum.removed} of {sum.written}{#if sum.pruned}{` · ${sum.pruned} pruned`}{/if}</div>
      </div>
      <div class="stat">
        <div class="stat-title">Model</div>
        <div class="stat-value text-3xl" title="cross-validated precision / recall over the tags it writes">
          {#if model}{pct(model.cvPrecision)}<span class="text-base-content/40 text-xl">{` / ${pct(model.cvRecall)}`}</span>{:else}–{/if}
        </div>
        <div class="stat-desc whitespace-normal">
          {#if model}precision / recall · {eligible} tags from {model.training} scenes{:else}not trained yet{/if}
        </div>
      </div>
      <div class="stat">
        <div class="stat-title">Last run</div>
        <div class="stat-value text-3xl">{last ? ago(last.finishedAt, clock.now) : 'never'}</div>
        <div class="stat-desc whitespace-normal">
          {#if data.enabled}next in {duration(Math.max(0, data.nextRun - clock.now))}{:else}<span class="text-warning">not scheduled</span>{/if}
        </div>
      </div>
    </div>
    {#if last?.stopped}<div role="alert" class="alert alert-warning alert-soft">Last run stopped: {last.stopped}</div>{/if}
    {#if data.error}<div role="alert" class="alert alert-warning">{data.error}</div>{/if}

    <div role="tablist" class="tabs tabs-border">
      <button role="tab" class={['tab', tab === 'scenes' && 'tab-active']} onclick={() => (tab = 'scenes')}>Scenes ({sum.scenes})</button>
      <button role="tab" class={['tab', tab === 'tags' && 'tab-active']} onclick={() => (tab = 'tags')}>Tags ({listed})</button>
      <button role="tab" class={['tab', tab === 'runs' && 'tab-active']} onclick={() => (tab = 'runs')}>Runs ({data.runs.length})</button>
    </div>

    {#if tab === 'scenes'}
      {#if tag}
        <div class="flex items-center gap-2 text-sm">
          {shown.length} scene{shown.length === 1 ? '' : 's'} tagged
          <button type="button" class="badge badge-primary gap-1 cursor-pointer" onclick={() => pick(null)} title="show every scene">{tag} ✕</button>
        </div>
      {/if}
      {#if !shown.length}
        <p class="text-base-content/60">No scene tagged yet.</p>
      {:else}
        <div class="grid gap-3 grid-cols-[repeat(auto-fill,minmax(18rem,1fr))]">
          {#each shown.slice(0, limit) as s (s.sceneId)}
            {#snippet pills()}
              <div class="flex flex-wrap gap-1">
                {#each s.tags as t (t.name)}
                  {@const p = pill(t)}
                  <button
                    type="button"
                    class={['badge badge-sm cursor-pointer gap-1', p.cls, tag === t.name && 'badge-primary']}
                    title={p.title || `show every scene tagged ${t.name}`}
                    onclick={() => pick(t.name)}
                  >
                    {t.name}{#if t.score !== null}<span class="opacity-50">{pct(t.score)}</span>{/if}
                  </button>
                {/each}
              </div>
              <p class="text-xs text-base-content/50">tagged {ago(s.writtenAt, clock.now)}</p>
            {/snippet}
            {#if s.scene}
              <SceneCard scene={s.scene}>{@render pills()}</SceneCard>
            {:else}
              <div class="card bg-base-200 shadow-sm">
                <div class="card-body p-3 gap-1">
                  <h3 class="font-semibold leading-tight">Scene {s.sceneId}</h3>
                  <p class="text-sm text-base-content/70">{data.error ? 'not looked up in Stash' : 'no longer in Stash'}</p>
                  {@render pills()}
                </div>
              </div>
            {/if}
          {/each}
        </div>
        {#if shown.length > limit}
          <button type="button" class="btn btn-sm self-start" onclick={() => (limit += PAGE)}>Show more ({shown.length - limit} left)</button>
        {/if}
      {/if}
    {:else if tab === 'tags'}
      <div class="flex flex-wrap items-center gap-4">
        <input type="search" class="input input-sm w-60" placeholder="Filter tags" bind:value={query} />
        <label class="label text-sm cursor-pointer">
          <input type="checkbox" class="toggle toggle-sm" bind:checked={allTags} />
          Include tags it never writes ({(data.tagStats ?? []).length} in all)
        </label>
      </div>
      {#if !tags.length}
        <p class="text-base-content/60">{query ? 'No tag matches.' : 'No tag trained or written yet.'}</p>
      {:else}
        <div class="overflow-x-auto">
          <table class="table table-sm table-zebra w-auto">
            <thead>
              <tr>
                {#each columns as [key, label, hint] (key)}
                  <th class={[key !== 'name' && 'text-right']} title={hint}>
                    <button type="button" class="cursor-pointer" onclick={() => sortBy(key)}>
                      {label}{#if sortKey === key}{desc ? ' ▾' : ' ▴'}{/if}
                    </button>
                  </th>
                {/each}
              </tr>
            </thead>
            <tbody class="tabular-nums">
              {#each tags as t (t.name)}
                <tr class={[!t.eligible && 'text-base-content/40']} title={t.eligible ? '' : 'not written now: below the precision bar'}>
                  <td class="pr-8">
                    {#if t.written + t.removed + t.pruned}
                      <button type="button" class="link link-hover" onclick={() => pick(t.name)}>{t.name}</button>
                    {:else}{t.name}{/if}
                  </td>
                  <td class="text-right">{n(t.written)}</td>
                  <td class={['text-right', t.removed && 'text-error']}>{n(t.removed)}</td>
                  <td class="text-right">{n(t.pruned)}</td>
                  <td class="text-right">{t.cutoff === null ? '' : cutoff(t.cutoff)}</td>
                  <td class="text-right">{pct(t.precision)}</td>
                  <td class="text-right">{pct(t.recall)}</td>
                  <td class="text-right">{t.support ?? '–'}</td>
                </tr>
              {/each}
            </tbody>
          </table>
        </div>
      {/if}
    {:else if !data.runs.length}
      <p class="text-base-content/60">No run recorded yet.</p>
    {:else}
      <div class="overflow-x-auto">
        <table class="table table-sm table-zebra w-auto">
          <thead>
            <tr>
              <th>Finished</th>
              <th class="text-right" title="scenes whose sprites were embedded this run">Embedded</th>
              <th class="text-right" title="scenes the model was trained on">Training</th>
              <th class="text-right">Precision</th>
              <th class="text-right">Recall</th>
              <th class="text-right">Scenes tagged</th>
              <th class="text-right">Tags written</th>
              <th></th>
            </tr>
          </thead>
          <tbody class="tabular-nums">
            {#each data.runs as r (r.id)}
              {@const note = runNote(r)}
              <tr>
                <td class="whitespace-nowrap">{when(r.finishedAt)}</td>
                <td class="text-right">{n(r.embedded)}</td>
                <td class="text-right">{n(r.training)}</td>
                <td class="text-right">{r.cvPrecision === null ? '' : pct(r.cvPrecision)}</td>
                <td class="text-right">{r.cvRecall === null ? '' : pct(r.cvRecall)}</td>
                <td class="text-right">{n(r.tagged)}</td>
                <td class="text-right">{n(r.tagsWritten)}</td>
                <td class={[note && 'text-warning']}>{note}</td>
              </tr>
            {/each}
          </tbody>
        </table>
      </div>
    {/if}
  </section>
{/if}
