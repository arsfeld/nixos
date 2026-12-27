<script lang="ts">
  import { bits, memory, span } from './format';
  import Spark from './Spark.svelte';
  import type { Snapshot } from './types';
  import Unread from './Unread.svelte';
  let { s }: { s: Snapshot } = $props();
  const y = $derived(s.system.data);
  const pct = (v: number) => `${v.toFixed(0)}%`;
  const deg = (v: number) => `${v.toFixed(0)} °C`;
</script>

<section id="system">
  <div class="row">
    <h2>System</h2>
    {#if y}<span class="muted small num">Up {span(y.uptime)}, load {y.load.map((l) => l.toFixed(1)).join(' ')} on {y.cores} threads</span>{/if}
  </div>
  <Unread section={s.system} what="System stats" />
  {#if y}
    <div class="cards">
      <article class="card">
        <div class="row"><h3>CPU</h3><span class="muted small num">{pct(y.iowait)} waiting on disks</span></div>
        <p class="big num">{pct(y.cpu)}</p>
        <Spark series={[{ name: 'CPU', data: y.history.cpu }]} format={pct} max={100} />
      </article>
      <article class="card">
        <div class="row"><h3>Memory</h3><span class="muted small num">{memory(y.mem_used)} of {memory(y.mem_total)}</span></div>
        <p class="big num">{pct((100 * y.mem_used) / y.mem_total)}</p>
        <Spark series={[{ name: 'Memory', data: y.history.mem }]} format={pct} max={100} />
      </article>
      <article class="card">
        <div class="row"><h3>Network</h3><span class="muted small num">{bits(y.net_out)} out</span></div>
        <p class="big num">{bits(y.net_in)} <span class="muted in">in</span></p>
        <Spark series={[{ name: 'In', data: y.history.net_in }, { name: 'Out', data: y.history.net_out }]} format={bits} />
      </article>
      {#if y.temp !== null}
        <article class="card">
          <div class="row"><h3>CPU temperature</h3></div>
          <p class="big num">{deg(y.temp)}</p>
          <Spark series={[{ name: 'CPU temperature', data: y.history.temp }]} format={deg} max={100} />
        </article>
      {/if}
    </div>
  {/if}
</section>

<style>
  .cards {
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 260px), 1fr));
  }
  p {
    margin: 6px 0 8px;
  }
  .in {
    font-size: 15px;
    font-weight: 400;
  }
</style>
