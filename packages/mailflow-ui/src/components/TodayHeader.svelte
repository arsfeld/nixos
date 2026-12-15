<script lang="ts">
  // Above Today's rows: the briefing, then what is still being read and what could not be.
  import { today } from '../lib/today.svelte';
  import Icon from './Icon.svelte';
</script>

{#if today.briefing || today.progress || today.failed}
  <div class="card">
    {#if today.briefing}
      <div class="label"><Icon name="sparkles" size={14} />Today</div>
      <p data-today-briefing>{today.briefing}</p>
    {/if}
    {#if today.progress}<p class="status">Reading {today.progress} new conversations…</p>{/if}
    {#if today.failed}
      <p class="status">Couldn't read {today.failed} conversations · <button onclick={() => void today.retry()}>Retry</button></p>
    {/if}
  </div>
{/if}

<style>
  .card { margin: 12px 14px 6px; padding: 12px 14px; border-radius: 12px; background: color-mix(in srgb, var(--accent) 8%, var(--bg)); border: 1px solid color-mix(in srgb, var(--accent) 18%, transparent); }
  .label { display: flex; align-items: center; gap: 6px; margin-bottom: 4px; color: var(--accent); font-size: 11px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.03em; }
  p { margin: 0; line-height: 1.5; font-size: 13.5px; }
  .status { color: var(--fg-secondary); font-size: 12px; }
  .label + p + .status, p + .status { margin-top: 6px; }
  button { border: 0; padding: 0; background: none; color: var(--accent); font: inherit; cursor: default; }
</style>
