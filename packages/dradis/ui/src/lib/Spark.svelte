<script lang="ts">
  import type { Series } from './types';
  // The last hour of one or two series on one axis from zero, with a crosshair readout.
  let { series, format, max }: { series: { name: string; data: Series }[]; format: (v: number) => string; max?: number } = $props();

  const H = 56;
  let width = $state(240);
  let hover = $state<number | null>(null);
  const colors = ['var(--series-1)', 'var(--series-2)'];

  const points = $derived(series[0].data.length);
  const top = $derived(max ?? Math.max(1e-9, ...series.flatMap((s) => s.data.map(([, v]) => v))) * 1.1);
  const x = $derived((i: number) => (i / Math.max(1, points - 1)) * (width - 8) + 4);
  const y = $derived((v: number) => H - 3 - (Math.min(v, top) / top) * (H - 8));
  const line = (data: Series) => data.map(([, v], i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join('');
  const clock = (t: number) => new Date(t * 1000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

  function move(e: PointerEvent) {
    const box = (e.currentTarget as Element).getBoundingClientRect();
    const i = Math.round(((e.clientX - box.left - 4) / (width - 8)) * (points - 1));
    hover = Math.max(0, Math.min(points - 1, i));
  }
</script>

{#if points > 1}
  <div class="plot" bind:clientWidth={width}>
    <svg {width} height={H} role="img" aria-label="{series.map((s) => s.name).join(' and ')}, last hour" onpointermove={move} onpointerleave={() => (hover = null)}>
      <line x1="0" x2={width} y1={H - 2.5} y2={H - 2.5} class="base" />
      {#each series as s, n (s.name)}
        {#if series.length === 1}
          <path d="{line(s.data)}L{x(points - 1)} {H - 3}L{x(0)} {H - 3}Z" fill={colors[n]} opacity="0.12" />
        {/if}
        <path d={line(s.data)} fill="none" stroke={colors[n]} stroke-width="2" stroke-linejoin="round" />
      {/each}
      {#if hover !== null}
        <line x1={x(hover)} x2={x(hover)} y1="0" y2={H - 3} class="cross" />
        {#each series as s, n (s.name)}
          {#if s.data[hover]}
            <circle cx={x(hover)} cy={y(s.data[hover][1])} r="4" fill={colors[n]} stroke="var(--surface)" stroke-width="2" />
          {/if}
        {/each}
      {/if}
    </svg>
    <div class="small muted num foot">
      {#if hover !== null}
        <span>{clock(series[0].data[hover][0])}</span>
        <span>{series.map((s) => (series.length > 1 ? `${s.name} ` : '') + format(s.data[hover!]?.[1] ?? 0)).join(' · ')}</span>
      {:else if series.length > 1}
        {#each series as s, n (s.name)}<span class="key"><i style:background={colors[n]}></i>{s.name}</span>{/each}
        <span class="end">last hour</span>
      {:else}
        <span class="end">last hour, peak {format(Math.max(...series[0].data.map(([, v]) => v)))}</span>
      {/if}
    </div>
  </div>
{/if}

<style>
  svg {
    display: block;
    touch-action: pan-y;
  }
  .base {
    stroke: var(--line);
  }
  .cross {
    stroke: var(--muted);
  }
  .foot {
    display: flex;
    gap: 12px;
    height: 20px;
    white-space: nowrap;
    overflow: hidden;
  }
  .key {
    display: inline-flex;
    align-items: center;
    gap: 5px;
  }
  i {
    width: 10px;
    height: 3px;
    border-radius: 2px;
  }
  .end {
    margin-left: auto;
  }
</style>
