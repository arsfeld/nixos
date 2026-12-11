<script lang="ts">
  import { sceneStats } from '../lib/stashplay.svelte';
  import { clickStar, stars } from '../lib/stashplay';
  import type { SceneCardData } from '../lib/types';

  let { scene, small = false }: { scene: SceneCardData; small?: boolean } = $props();
  const st = $derived(sceneStats.of(scene));
  const lit = $derived(stars(st.rating100));
  let busy = $state(false);
  let error = $state('');

  async function run(f: () => Promise<void>) {
    if (busy) return;
    busy = true;
    error = '';
    try {
      await f();
    } catch (e) {
      error = e instanceof Error ? e.message : String(e);
    } finally {
      busy = false;
    }
  }

  const size = $derived(small ? 'btn-xs' : 'btn-sm');
</script>

<div class="flex items-center gap-0.5" title={error || undefined}>
  {#each [1, 2, 3, 4, 5] as n (n)}
    <button type="button" class="btn btn-ghost px-0.5 {size} {n <= lit ? 'text-warning' : 'opacity-40'}"
      disabled={busy} aria-label={`${n} star${n > 1 ? 's' : ''}`} aria-pressed={n <= lit}
      title={error || (n === lit ? 'Clear rating' : `Rate ${n}`)}
      onclick={() => run(() => sceneStats.rate(scene, clickStar(st.rating100, n)))}>★</button
    >
  {/each}
  <button type="button" class="btn btn-ghost px-1 {size} {error && 'text-error'}" disabled={busy}
    title={error || 'Add an O'} onclick={() => run(() => sceneStats.o(scene, true))}>O {st.oCounter}</button
  >
  {#if st.oCounter > 0}
    <button type="button" class="btn btn-ghost px-0.5 {size} opacity-60" disabled={busy} title="Take the last O away"
      aria-label="Take the last O away" onclick={() => run(() => sceneStats.o(scene, false))}>−</button
    >
  {/if}
</div>
