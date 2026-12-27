<script lang="ts">
  import { onMount } from 'svelte';
  import Activity from './lib/Activity.svelte';
  import Jobs from './lib/Jobs.svelte';
  import { live } from './lib/live.svelte';
  import Services from './lib/Services.svelte';
  import State from './lib/State.svelte';
  import Storage from './lib/Storage.svelte';
  import System from './lib/System.svelte';

  onMount(() => live.start());
  const s = $derived(live.snapshot);
  // Clear means every source the rules need has reported, not merely that none complained yet.
  const settled = $derived(s && [s.pools, s.disks, s.services, s.units, s.backups].every((x) => x.updated || x.error));
</script>

<svelte:head>
  <title>{s?.problems.length ? `(${s.problems.length}) ` : ''}{s?.host ?? 'galactica'}</title>
</svelte:head>

<main>
  <header>
    <div class="row">
      <h1>{s?.host ?? 'galactica'}</h1>
      {#if s && !live.connected}<State kind="warning" label="Reconnecting, showing old data" />{/if}
    </div>
    {#if !s}
      <p class="muted">Connecting…</p>
    {:else if s.problems.length}
      <ul>
        {#each s.problems as p (p.title)}
          <li>
            <a class="card {p.severity}" href="#{p.target}">
              <State kind={p.severity} label={p.title} />
              <span class="muted small">{p.detail}</span>
            </a>
          </li>
        {/each}
      </ul>
    {:else if settled}
      <div class="card"><State kind="good" label="All clear" /></div>
    {:else}
      <div class="card muted">Checking…</div>
    {/if}
  </header>
  {#if s}
    <Storage {s} />
    <System {s} />
    <Services {s} />
    <Activity {s} />
    <Jobs {s} />
  {/if}
</main>

<style>
  header {
    display: grid;
    gap: 12px;
  }
  ul {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: 8px;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 340px), 1fr));
  }
  a.card {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 2px 12px;
    padding: 10px 14px;
    height: 100%;
  }
  a.card:hover {
    background: var(--hover);
  }
  a.critical {
    border-color: var(--critical);
  }
  header .card {
    padding: 10px 14px;
  }
  p {
    margin: 0;
  }
</style>
