<script lang="ts">
  import { rate } from './format';
  import Meter from './Meter.svelte';
  import State from './State.svelte';
  import type { Section, Snapshot, Stream, Transfer } from './types';
  import Unread from './Unread.svelte';
  let { s }: { s: Snapshot } = $props();
  const kind = (state: string) => (state === 'up' ? 'good' : state === 'off' ? 'off' : state === 'down' ? 'critical' : 'warning');
</script>

{#snippet streams(name: string, x: Section<Stream[]>)}
  <article class="card">
    <h3>{name}</h3>
    <Unread section={x} what="Streams" />
    {#if x.data && !x.error}
      {#each x.data as t, i (i)}
        <div class="stream">
          <div class="clip">{t.title}</div>
          <Meter value={t.progress} label="{t.title} progress" />
          <div class="small muted clip">{t.user} on {t.player}{t.paused ? ', paused' : ''}{t.transcoding ? ', transcoding' : ''}</div>
        </div>
      {:else}<p class="muted">Nothing playing</p>{/each}
    {/if}
  </article>
{/snippet}

{#snippet transfer(name: string, x: Section<Transfer>, note: string)}
  <div>
    <div class="row">
      <span>{name}</span>
      {#if x.data && !x.error}<span class="num">↓ {rate(x.data.down)} &nbsp;↑ {rate(x.data.up)}</span>{/if}
    </div>
    <Unread section={x} what="Speed" />
    {#if x.data && !x.error}<div class="small muted">{x.data.active !== null ? `${x.data.active} of ${x.data.total} torrents active` : note}</div>{/if}
  </div>
{/snippet}

<section id="activity">
  <h2>Activity</h2>
  <div class="cards">
    {@render streams('Plex', s.plex)}
    {@render streams('Jellyfin', s.jellyfin)}
    <article class="card stack">
      <h3>Torrents</h3>
      {@render transfer('Transmission', s.transmission, '')}
      {@render transfer('qBittorrent', s.qbittorrent, 'All traffic on its VPN tunnel, last minute')}
    </article>
    <article class="card stack">
      <h3>PIA exit nodes</h3>
      <Unread section={s.exits} what="Exits" />
      {#each s.exits.data ?? [] as e (e.slot)}
        <div class="row">
          <span class="clip">{e.slot}. {e.option}</span>
          <State kind={kind(e.state)} label={e.state[0].toUpperCase() + e.state.slice(1)} />
        </div>
      {/each}
    </article>
  </div>
</section>

<style>
  .cards {
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 280px), 1fr));
  }
  p {
    margin: 10px 0 0;
  }
  .card {
    align-content: start;
  }
  h3 {
    margin-bottom: 8px;
  }
  .stack {
    display: grid;
    gap: 10px;
  }
  .stack h3 {
    margin: 0;
  }
  .stream {
    display: grid;
    gap: 5px;
    margin-top: 10px;
  }
</style>
