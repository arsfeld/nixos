<script lang="ts">
  import { ago, span, until } from './format';
  import { live } from './live.svelte';
  import State from './State.svelte';
  import type { Snapshot, Timer } from './types';
  import Unread from './Unread.svelte';
  let { s }: { s: Snapshot } = $props();
  const failed = (t: Timer) => t.result !== null && t.result !== 'success';
  const timers = $derived(
    [...(s.units.data?.timers ?? [])].sort((a, b) => Number(failed(b)) - Number(failed(a)) || (a.next ?? Infinity) - (b.next ?? Infinity)),
  );
</script>

<div class="two">
  <section id="backups">
    <h2>Backups</h2>
    <Unread section={s.backups} what="Backups" />
    {#if s.backups.data}
      <div class="card scroll">
        <table>
          <thead><tr><th>Backup</th><th>State</th><th>Last snapshot</th><th>Limit</th></tr></thead>
          <tbody>
            {#each s.backups.data as b (b.name)}
              <tr class="num">
                <td>{b.name} <span class="muted small">{b.kind}</span></td>
                <td><State kind={b.ok ? 'good' : 'critical'} label={b.ok ? 'Current' : 'Out of date'} /></td>
                <td>{b.last_snapshot ? ago(Date.parse(b.last_snapshot) / 1000, live.now) : (b.error ?? 'Never')}</td>
                <td class="muted">{span(b.max_age_hours * 3600)}</td>
              </tr>
            {/each}
          </tbody>
        </table>
      </div>
    {/if}
  </section>

  <section id="jobs">
    <h2>Jobs {#if s.units.data}<span class="muted small num">{s.units.data.running} services running</span>{/if}</h2>
    <Unread section={s.units} what="Units" />
    {#if s.units.data}
      <div class="card">
        {#each s.units.data.failed as u (u.name)}
          <p class="failed"><State kind="critical" label={u.name} /> <span class="muted small">{u.description}</span></p>
        {:else}
          <State kind="good" label="No failed units" />
        {/each}
        <div class="scroll timers" role="region" aria-label="Timers">
          <table>
            <thead><tr><th>Timer</th><th>Last run</th><th>Result</th><th>Next</th></tr></thead>
            <tbody>
              {#each timers as t (t.name)}
                <tr class="num small">
                  <td>{t.name}</td>
                  <td>{t.last ? ago(t.last, live.now) : 'Never'}</td>
                  <td>
                    {#if t.running}Running
                    {:else if failed(t)}<State kind="critical" label={t.result!} />
                    {:else}<span class="muted">{t.result ? 'OK' : ''}</span>{/if}
                  </td>
                  <td class="muted">{t.next ? until(t.next, live.now) : ''}</td>
                </tr>
              {/each}
            </tbody>
          </table>
        </div>
      </div>
    {/if}
  </section>
</div>

<style>
  .two {
    display: grid;
    gap: 32px 12px;
    align-items: start;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 480px), 1fr));
  }
  .failed {
    margin: 0 0 6px;
  }
  .timers {
    margin-top: 12px;
    max-height: 420px;
    overflow-y: auto;
  }
  thead th {
    position: sticky;
    top: 0;
    background: var(--surface);
  }
</style>
