<script lang="ts">
  import { streamSummary } from '../lib/api';
  import { bodyText, loadBody } from '../lib/bodies';
  import type { Message } from '../lib/types';
  import Icon from './Icon.svelte';

  let { messages, key }: { messages: Message[]; key: string } = $props();

  let text = $state('');
  let error = $state('');
  let busy = $state(false);
  let ctrl: AbortController | null = null;

  // A new conversation drops the old summary (and stops it streaming).
  $effect(() => {
    void key;
    return () => {
      ctrl?.abort();
      text = '';
      error = '';
      busy = false;
    };
  });

  async function summarize() {
    if (busy) {
      ctrl?.abort();
      return;
    }
    busy = true;
    error = '';
    text = '';
    ctrl = new AbortController();
    try {
      const parts = await Promise.all(messages.map(async (m) => `From: ${m.from_name || m.from_email}\nDate: ${m.date}\n\n${bodyText(await loadBody(m.id))}`));
      await streamSummary(parts.join('\n\n---\n\n'), (t) => (text = t), ctrl.signal);
    } catch (e) {
      if (!(e instanceof DOMException && e.name === 'AbortError')) error = e instanceof Error ? e.message : 'Summary failed';
    } finally {
      busy = false;
    }
  }
</script>

{#if text || error}
  <div class="card">
    <div class="label"><Icon name="sparkles" size={14} />Summary</div>
    {#if error}<p class="error">{error}</p>{:else}<p>{text}{#if busy}<span class="caret"></span>{/if}</p>{/if}
  </div>
{:else}
  <button class="ask" onclick={summarize} disabled={busy}><Icon name="sparkles" size={14} />{busy ? 'Summarizing…' : 'Summarize'}</button>
{/if}

<style>
  .ask { display: inline-flex; align-items: center; gap: 6px; margin: 0 20px 12px; padding: 4px 10px; border: 1px solid var(--separator); border-radius: 999px; background: none; color: var(--fg-secondary); font: inherit; font-size: 12px; }
  .ask:hover { color: var(--accent); border-color: var(--accent); }
  .card { margin: 0 20px 14px; padding: 12px 14px; border-radius: 12px; background: color-mix(in srgb, var(--accent) 8%, var(--bg)); border: 1px solid color-mix(in srgb, var(--accent) 18%, transparent); }
  .label { display: flex; align-items: center; gap: 6px; margin-bottom: 4px; color: var(--accent); font-size: 11px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.03em; }
  p { margin: 0; line-height: 1.5; font-size: 13.5px; white-space: pre-wrap; }
  .error { color: #ff453a; }
  .caret { display: inline-block; width: 6px; height: 14px; margin-left: 2px; vertical-align: text-bottom; background: var(--accent); animation: blink 1s steps(2) infinite; }
  @keyframes blink { 50% { opacity: 0; } }
</style>
