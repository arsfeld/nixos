<script lang="ts">
  import { onMount } from 'svelte';
  import { ago, cutoff, pct, pill, scenesWithTag, sortTags, totals, yesNo, type TagKey } from '../lib/autotag';
  import { autotag } from '../lib/autotag.svelte';
  import { clock } from '../lib/clock.svelte';
  import { duration } from '../lib/format';
  import Navbar from './Navbar.svelte';
  import SceneCard from './SceneCard.svelte';

  /** Scene cards shown at first, and added per "Show more". */
  const PAGE = 60;

  let sortKey = $state<TagKey>('written');
  let desc = $state(true);
  let tag = $state<string | null>(null);
  let limit = $state(PAGE);

  onMount(() => {
    void autotag.load();
  });

  const data = $derived(autotag.data);
  const last = $derived(data?.runs[0] ?? null);
  const sum = $derived(totals(data?.scenes ?? []));
  const tags = $derived(sortTags(data?.tagStats ?? [], sortKey, desc));
  const shown = $derived(scenesWithTag(data?.scenes ?? [], tag));

  const columns: [TagKey, string][] = [
    ['name', 'Tag'],
    ['eligible', 'Eligible'],
    ['cutoff', 'Cutoff'],
    ['written', 'Written'],
    ['removed', 'Removed by hand'],
    ['pruned', 'Pruned'],
    ['precision', 'CV precision'],
    ['recall', 'CV recall'],
    ['support', 'Support'],
  ];

  function sortBy(key: TagKey) {
    if (sortKey === key) desc = !desc;
    else {
      sortKey = key;
      desc = key !== 'name';
    }
  }

  function pick(name: string) {
    tag = tag === name ? null : name;
    limit = PAGE;
  }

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
  <section class="flex flex-col gap-6">
    <div class="flex flex-wrap items-baseline gap-x-4 gap-y-1 text-sm">
      {#if data.enabled}
        <span class="badge badge-success badge-sm">scheduled</span>
      {:else}
        <span class="badge badge-warning badge-sm">not scheduled</span>
      {/if}
      <span>
        Last run:
        {#if last}
          {ago(last.finishedAt, clock.now)}{#if last.stopped}<span class="text-warning"> — {last.stopped}</span>{/if}
        {:else}never{/if}
      </span>
      {#if data.enabled}<span>Next run in {duration(Math.max(0, data.nextRun - clock.now))}</span>{/if}
      <span>
        {sum.scenes} scenes tagged · {sum.written} tags written · {sum.removed} removed by hand
        {#if sum.share !== null}({pct(sum.share)}){/if}
        {#if sum.pruned}· {sum.pruned} pruned{/if}
      </span>
    </div>
    {#if data.error}<div role="alert" class="alert alert-warning">{data.error}</div>{/if}

    <div>
      <h2 class="text-lg font-semibold mb-2">Runs</h2>
      {#if !data.runs.length}
        <p class="text-base-content/60">No run recorded yet.</p>
      {:else}
        <div class="overflow-x-auto">
          <table class="table table-xs">
            <thead>
              <tr>
                <th>When</th><th>Embedded / failed</th><th>Training</th><th>CV precision</th><th>CV recall</th>
                <th>Tagged</th><th>Tags written</th><th>Failures</th><th>Stopped</th>
              </tr>
            </thead>
            <tbody>
              {#each data.runs as r (r.id)}
                <tr>
                  <td class="whitespace-nowrap">{when(r.finishedAt)}</td>
                  <td>{r.embedded} / {r.embedFailed}</td>
                  <td>{r.training}</td>
                  <td>{pct(r.cvPrecision)}</td>
                  <td>{pct(r.cvRecall)}</td>
                  <td>{r.tagged}</td>
                  <td>{r.tagsWritten}</td>
                  <td title="Stash writes failed / written but not recorded">{r.writeFailed} / {r.recordFailed}</td>
                  <td class="text-warning">{r.stopped ?? ''}</td>
                </tr>
              {/each}
            </tbody>
          </table>
        </div>
      {/if}
    </div>

    <div>
      <h2 class="text-lg font-semibold mb-2">Tags</h2>
      {#if !tags.length}
        <p class="text-base-content/60">No tag trained or written yet.</p>
      {:else}
        <div class="overflow-x-auto">
          <table class="table table-xs">
            <thead>
              <tr>
                {#each columns as [key, label] (key)}
                  <th>
                    <button type="button" class="cursor-pointer" onclick={() => sortBy(key)}>
                      {label}{#if sortKey === key}{desc ? ' ▼' : ' ▲'}{/if}
                    </button>
                  </th>
                {/each}
              </tr>
            </thead>
            <tbody>
              {#each tags as t (t.name)}
                <tr class={[tag === t.name && 'bg-base-300']}>
                  <td>
                    <button type="button" class="link link-hover" onclick={() => pick(t.name)}>{t.name}</button>
                  </td>
                  <td class={[t.eligible === false && 'text-base-content/50']} title="written by the job: at some cutoff its own CV precision is at least 70%, predicted at least 5 times">{yesNo(t.eligible)}</td>
                  <td title="written when its probability is at least this">{cutoff(t.cutoff)}</td>
                  <td>{t.written}</td>
                  <td>{t.removed}</td>
                  <td>{t.pruned}</td>
                  <td title={t.cutoff !== null ? 'at its cutoff' : t.eligible === false ? 'at 50% (no cutoff of its own)' : ''}>{pct(t.precision)}</td>
                  <td>{pct(t.recall)}</td>
                  <td>{t.support ?? '–'}</td>
                </tr>
              {/each}
            </tbody>
          </table>
        </div>
      {/if}
    </div>

    <div>
      <h2 class="text-lg font-semibold mb-2 flex items-center gap-2">
        Scenes
        {#if tag}
          <button type="button" class="badge badge-primary gap-1 cursor-pointer" onclick={() => pick(tag!)}>{tag} ✕</button>
        {/if}
      </h2>
      {#if !shown.length}
        <p class="text-base-content/60">No scene tagged yet.</p>
      {:else}
        <div class="grid gap-3 grid-cols-[repeat(auto-fill,minmax(18rem,1fr))]">
          {#each shown.slice(0, limit) as s (s.sceneId)}
            {#snippet pills()}
              <div class="flex flex-wrap gap-1">
                {#each s.tags as t (t.name)}
                  {@const p = pill(t)}
                  <span class={['badge badge-sm', p.cls]} title={p.title}>
                    {t.name} {pct(t.score)}{#if t.pruned}&nbsp;pruned{/if}
                  </span>
                {/each}
              </div>
              <p class="text-xs text-base-content/60">tagged {ago(s.writtenAt, clock.now)}</p>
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
          <button type="button" class="btn btn-sm mt-3" onclick={() => (limit += PAGE)}>Show more ({shown.length - limit} left)</button>
        {/if}
      {/if}
    </div>
  </section>
{/if}
