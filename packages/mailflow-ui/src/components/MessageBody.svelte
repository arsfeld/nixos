<script lang="ts">
  import { attachmentUrl } from '../lib/api';
  import { loadBody } from '../lib/bodies';
  import { prepareBody } from '../lib/body';
  import type { Body } from '../lib/types';
  import Icon from './Icon.svelte';

  let { id }: { id: string } = $props();

  let body = $state<Body | null>(null);
  let failed = $state(false);
  let remote = $state(false);
  let height = $state(80);
  let frame: HTMLIFrameElement | undefined = $state();
  const dark = typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: dark)').matches;

  $effect(() => {
    const want = remote;
    failed = false;
    loadBody(id, want).then((b) => (body = b), () => (failed = true));
  });

  const srcdoc = $derived(body ? prepareBody(body, { remoteImages: remote, dark }) : '');

  function fit() {
    const doc = frame?.contentDocument;
    if (!doc?.documentElement) return;
    height = Math.max(40, doc.documentElement.scrollHeight);
    const ro = new ResizeObserver(() => (height = Math.max(40, doc.documentElement.scrollHeight)));
    ro.observe(doc.body);
  }

  const size = (n: number) => (n > 1_000_000 ? `${(n / 1_000_000).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1000))} KB`);
</script>

{#if failed}
  <p class="note">This message could not be loaded.</p>
{:else if !body}
  <p class="note">Loading…</p>
{:else}
  {#if body.hasBlockedRemoteImages && !remote}
    <button class="images" onclick={() => (remote = true)}><Icon name="photo" size={15} />Remote images are hidden. <span>Load images</span></button>
  {/if}
  <iframe
    bind:this={frame}
    title="Message"
    sandbox="allow-same-origin allow-popups allow-popups-to-escape-sandbox"
    {srcdoc}
    style:height="{height}px"
    onload={fit}
  ></iframe>
  {#if body.attachments.length}
    <div class="attachments">
      {#each body.attachments as a (a.part)}
        <a class="chip" href={attachmentUrl(id, a.part)} download={a.filename}>
          <Icon name="paperclip" size={14} /><span class="name">{a.filename}</span><span class="size">{size(a.size)}</span>
        </a>
      {/each}
    </div>
  {/if}
{/if}

<style>
  iframe { display: block; width: 100%; border: 0; border-radius: 8px; background: transparent; }
  .note { color: var(--fg-tertiary); padding: 12px 16px; margin: 0; }
  .images { display: flex; align-items: center; gap: 6px; width: 100%; margin: 0 0 8px; padding: 7px 12px; border: 0; border-radius: 8px; background: var(--bg-hover); color: var(--fg-secondary); font: inherit; font-size: 12px; text-align: left; }
  .images span { color: var(--accent); font-weight: 500; }
  .attachments { display: flex; flex-wrap: wrap; gap: 8px; padding: 12px 16px 4px; }
  .chip { display: inline-flex; align-items: center; gap: 6px; max-width: 260px; padding: 6px 10px; border: 1px solid var(--separator); border-radius: 8px; color: var(--fg); text-decoration: none; font-size: 12px; }
  .chip:hover { background: var(--bg-hover); }
  .name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .size { color: var(--fg-tertiary); flex: none; }
</style>
