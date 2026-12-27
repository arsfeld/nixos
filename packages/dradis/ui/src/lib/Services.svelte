<script lang="ts">
  import { group } from './format';
  import type { Health, Service, Snapshot } from './types';
  import Unread from './Unread.svelte';
  let { s }: { s: Snapshot } = $props();
  let query = $state('');
  let input: HTMLInputElement;
  let broken = $state<Record<string, true>>({});

  const all = $derived(s.services.data ?? []);
  const groups = $derived(group(all, query));
  const count = (h: Health) => all.filter((x) => x.health === h).length;
  const summary = $derived(
    [`${count('up')} up`, count('down') && `${count('down')} down`, count('offline') && `${count('offline')} offline`, count('unknown') && `${count('unknown')} checking`]
      .filter(Boolean)
      .join(', '),
  );
  const word: Record<Health, string> = { up: 'Up', down: 'Down', offline: 'Offline', unknown: 'Checking' };
  const tip = (x: Service) =>
    [word[x.health], x.detail, x.latency_ms !== null && `${x.latency_ms} ms`].filter(Boolean).join(', ');

  function shortcut(e: KeyboardEvent) {
    if (e.key === '/' && document.activeElement !== input && !e.ctrlKey && !e.metaKey) {
      e.preventDefault();
      input.focus();
    }
  }
  function keys(e: KeyboardEvent) {
    if (e.key === 'Escape') {
      query = '';
      input.blur();
    }
    if (e.key === 'Enter') {
      const first = groups.flatMap(([, l]) => l).find((x) => x.url);
      if (query && first?.url) window.open(first.url, '_blank', 'noopener');
    }
  }
</script>

<svelte:window onkeydown={shortcut} />

{#snippet body(x: Service)}
  <span class="icon">
    {#if x.icon && !broken[x.name]}
      <img src="https://cdn.jsdelivr.net/gh/homarr-labs/dashboard-icons/svg/{x.icon}.svg" alt="" loading="lazy" onerror={() => (broken[x.name] = true)} />
    {:else}{x.title[0].toUpperCase()}{/if}
  </span>
  <span class="clip name">{x.title}</span>
  {#if x.health !== 'up'}<span class="small muted">{word[x.health]}</span>{/if}
  <i class="dot {x.health}" role="img" aria-label={word[x.health]}></i>
{/snippet}

<section id="services">
  <div class="row head">
    <h2>Services <span class="muted small num">{summary}</span></h2>
    <input bind:this={input} bind:value={query} onkeydown={keys} type="search" placeholder="Find a service (press /)" aria-label="Find a service" />
  </div>
  <Unread section={s.services} what="Services" />
  <div class="groups">
    {#each groups as [category, list] (category)}
      <div class="group">
        <h3 class="muted small">{category}</h3>
        <ul>
          {#each list as x (x.name)}
            <li title={tip(x)}>
              {#if x.url}<a class="tile" href={x.url} target="_blank" rel="noopener">{@render body(x)}</a>
              {:else}<span class="tile">{@render body(x)}</span>{/if}
            </li>
          {/each}
        </ul>
      </div>
    {:else}
      {#if query}<p class="muted">No service matches “{query}”.</p>{/if}
    {/each}
  </div>
</section>

<style>
  .head {
    align-items: center;
    flex-wrap: wrap;
  }
  input {
    font: inherit;
    color: inherit;
    background: var(--surface);
    border: 1px solid var(--line);
    border-radius: 8px;
    padding: 8px 12px;
    width: min(100%, 280px);
  }
  .groups {
    display: grid;
    gap: 16px;
  }
  .group {
    display: grid;
    gap: 6px;
  }
  .group h3 {
    font-weight: 500;
  }
  ul {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: 8px;
    grid-template-columns: repeat(auto-fill, minmax(min(100%, 200px), 1fr));
  }
  .tile {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 9px 12px;
    background: var(--surface);
    border: 1px solid var(--line);
    border-radius: 8px;
  }
  a.tile:hover {
    background: var(--hover);
  }
  .name {
    flex: 1;
  }
  .icon {
    flex: none;
    width: 22px;
    height: 22px;
    display: grid;
    place-items: center;
    color: var(--muted);
    font-weight: 600;
  }
  img {
    width: 22px;
    height: 22px;
    object-fit: contain;
  }
  .dot {
    flex: none;
    width: 9px;
    height: 9px;
    border-radius: 50%;
    background: var(--good);
  }
  .dot.down {
    background: var(--critical);
    border-radius: 1px;
  }
  .dot.offline,
  .dot.unknown {
    background: none;
    border: 2px solid var(--muted);
  }
  @media (max-width: 560px) {
    ul {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
    .tile {
      padding: 9px;
      gap: 8px;
    }
  }
</style>
