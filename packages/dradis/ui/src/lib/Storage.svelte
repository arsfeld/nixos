<script lang="ts">
  import { age, ago, bytes, percentUsed, poolOf } from './format';
  import { live } from './live.svelte';
  import Meter from './Meter.svelte';
  import State from './State.svelte';
  import type { Disk, Pool, Snapshot } from './types';
  import Unread from './Unread.svelte';
  let { s }: { s: Snapshot } = $props();

  // The thresholds of problems.rs.
  const level = (p: Pool) => (percentUsed(p) > 95 ? 'critical' : percentUsed(p) > 85 ? 'warning' : 'normal');
  const broken = (p: Pool) => p.devices.some((d) => d.missing || d.errors > 0) || (p.scrub?.errors ?? 0) > 0;
  const profile = (p: Pool) => p.profile.toUpperCase();
  function verdict(d: Disk): { kind: 'good' | 'warning' | 'critical'; label: string } {
    if (d.failing) return { kind: 'critical', label: 'Failing' };
    if (d.life !== null && d.life <= 20) return { kind: 'warning', label: 'Worn' };
    return d.suspect ? { kind: 'warning', label: 'Watch' } : { kind: 'good', label: 'Healthy' };
  }
</script>

<section id="storage">
  <h2>Storage</h2>
  <Unread section={s.pools} what="Pools" />
  <div class="cards">
    {#each s.pools.data ?? [] as p (p.mount)}
      <article class="card">
        <div class="row">
          <h3>{p.name} <span class="muted small">{p.mount}</span></h3>
          <State kind={broken(p) ? 'critical' : 'good'} label={broken(p) ? 'Errors' : `${profile(p)}, no errors`} />
        </div>
        <p class="row free">
          <span class="big">{bytes(p.avail)} <span class="muted unit">free</span></span>
          <span class="muted num">{bytes(p.used)} of {bytes(p.used + p.avail)}, {percentUsed(p).toFixed(0)}%</span>
        </p>
        <Meter value={percentUsed(p)} label="{p.name} used" level={level(p)} />
        <ul>
          {#each p.devices as d (d.id)}
            <li class="small">
              <span>{d.name ?? `device ${d.id}`}</span>
              {#if d.size && d.allocated !== null}
                <Meter value={(100 * d.allocated) / d.size} label="{d.name} allocated" />
                <span class="muted num">{bytes(d.allocated)} of {bytes(d.size)} allocated</span>
              {:else}<span></span><span></span>{/if}
              <span class={['num', { muted: !d.missing && !d.errors }]}>
                {d.missing ? 'missing' : `${d.errors} errors`}
              </span>
            </li>
          {/each}
        </ul>
        <p class="small muted last">
          {#if !p.scrub}No scrub on record
          {:else if p.scrub.state === 'running'}Scrub running, started {ago(p.scrub.started, live.now)}
          {:else}Scrub {p.scrub.state} {ago(p.scrub.started, live.now)}, {p.scrub.errors} errors{/if}
        </p>
      </article>
    {/each}
  </div>

  <Unread section={s.disks} what="Disk health" />
  {#if s.disks.data}
    <div class="card scroll">
      <table>
        <thead><tr><th>Disk</th><th>Health</th><th>Pool</th><th>Size</th><th>Temp</th><th>Life left</th><th>Powered on</th><th>Flagged</th></tr></thead>
        <tbody>
          {#each s.disks.data as d (d.name)}
            <tr class="num">
              <td>{d.name} <span class="muted small">{d.model}</span></td>
              <td><State {...verdict(d)} /></td>
              <td>{poolOf(d, s.pools.data ?? [])?.name ?? 'None'}</td>
              <td>{bytes(d.capacity)}</td>
              <td>{d.temp} °C</td>
              <td>{d.life === null ? '' : `${d.life}%`}</td>
              <td>{age(d.hours)}</td>
              <td class="small muted why">{d.reasons.join(', ')}</td>
            </tr>
          {/each}
        </tbody>
      </table>
      {#if s.disks.data.length}
        <p class="small muted last">SMART read {ago(Math.min(...s.disks.data.map((d) => d.collected)), live.now)}</p>
      {/if}
    </div>
  {/if}
</section>

<style>
  .cards {
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 420px), 1fr));
  }
  .free {
    margin: 12px 0 8px;
    flex-wrap: wrap;
  }
  .unit {
    font-size: 15px;
    font-weight: 400;
  }
  ul {
    list-style: none;
    margin: 16px 0 0;
    padding: 0;
    display: grid;
    gap: 6px;
    grid-template-columns: auto minmax(40px, 1fr) auto auto;
  }
  li {
    display: grid;
    grid-column: 1 / -1;
    grid-template-columns: subgrid;
    gap: 12px;
    align-items: center;
  }
  .last {
    margin: 12px 0 0;
  }
  .why {
    white-space: normal;
    min-width: 180px;
  }
  @media (max-width: 560px) {
    ul {
      grid-template-columns: auto 1fr auto;
    }
    li :global(.track) {
      display: none;
    }
  }
</style>
