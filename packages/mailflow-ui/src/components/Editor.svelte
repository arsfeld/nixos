<script lang="ts">
  import { onMount } from 'svelte';
  import type { EditorHandle } from '../lib/editor';

  let {
    html,
    placeholder = '',
    autofocus = false,
    toolbar = true,
    onchange,
  }: { html: string; placeholder?: string; autofocus?: boolean; toolbar?: boolean; onchange: (html: string) => void } = $props();

  let host: HTMLDivElement;
  let ed = $state.raw<EditorHandle | null>(null);
  let rev = $state(0); // bumped so the bar's active states re-read the editor
  let linkOpen = $state(false);
  let linkHref = $state('');

  const bump = () => rev++;

  onMount(() => {
    let dead = false;
    let handle: EditorHandle | null = null;
    import('../lib/editor').then(({ createEditor }) => {
      if (dead) return;
      handle = createEditor(host, {
        content: html,
        placeholder,
        onUpdate: (h) => {
          bump();
          onchange(h);
        },
      });
      ed = handle;
      if (autofocus) handle.focus();
    });
    return () => {
      dead = true;
      handle?.destroy();
    };
  });

  // Outside changes (e.g. undo restoring a draft); never echo our own updates back.
  $effect(() => {
    const next = html;
    if (ed && next !== ed.getHTML()) ed.setContent(next);
  });

  const active = (name: string) => rev >= 0 && (ed?.isActive(name) ?? false);

  function run(cmd: Parameters<EditorHandle['run']>[0]) {
    ed?.run(cmd);
    bump();
  }

  function openLink() {
    linkHref = '';
    linkOpen = true;
  }
  function linkKey(e: KeyboardEvent) {
    if (e.key !== 'Escape' && e.key !== 'Enter') return;
    e.preventDefault();
    e.stopPropagation();
    if (e.key === 'Enter') applyLink();
    else {
      linkOpen = false;
      ed?.focus();
    }
  }
  function applyLink() {
    let v = linkHref.trim();
    if (v && !/^[a-z][a-z0-9+.-]*:/i.test(v)) v = 'https://' + v;
    ed?.setLink(v || null);
    linkOpen = false;
    ed?.focus();
    bump();
  }
</script>

<div class="editor">
  {#if toolbar}
    <div class="bar" role="toolbar" aria-label="Formatting">
      <button type="button" aria-label="Bold" class:on={active('bold')} disabled={!ed} onclick={() => run('bold')}><b>B</b></button>
      <button type="button" aria-label="Italic" class:on={active('italic')} disabled={!ed} onclick={() => run('italic')}><i>I</i></button>
      <button type="button" aria-label="Link" class:on={active('link')} disabled={!ed} onclick={openLink}>Link</button>
      <button type="button" aria-label="Bulleted list" class:on={active('bulletList')} disabled={!ed} onclick={() => run('bulletList')}>&bull;</button>
      <button type="button" aria-label="Numbered list" class:on={active('orderedList')} disabled={!ed} onclick={() => run('orderedList')}>1.</button>
      <button type="button" aria-label="Quote" class:on={active('blockquote')} disabled={!ed} onclick={() => run('blockquote')}>&rdquo;</button>
      {#if linkOpen}
        <form
          class="link"
          onsubmit={(e) => {
            e.preventDefault();
            applyLink();
          }}
        >
          <!-- svelte-ignore a11y_autofocus -->
          <input type="text" aria-label="Link address" placeholder="https://" bind:value={linkHref} autofocus onkeydown={linkKey} />
          <button type="submit" aria-label="Apply link">Apply</button>
        </form>
      {/if}
    </div>
  {/if}
  <div class="area" bind:this={host}>
    {#if !ed}<p class="ph">{placeholder}</p>{/if}
  </div>
</div>

<style>
  .editor { display: flex; flex-direction: column; color: var(--fg); }
  .bar { display: flex; align-items: center; gap: 2px; padding: 4px 0; border-bottom: 1px solid var(--separator); flex-wrap: wrap; }
  .bar button { min-width: 28px; height: 26px; padding: 0 6px; border: 0; border-radius: 6px; background: transparent; color: var(--fg); font: inherit; font-size: 13px; cursor: pointer; }
  .bar button:hover:not(:disabled) { background: var(--bg-hover); }
  .bar button.on { color: var(--accent); background: var(--bg-hover); }
  .bar button:disabled { opacity: 0.4; cursor: default; }
  .link { display: flex; gap: 4px; margin-left: 6px; }
  .link input { height: 26px; padding: 0 8px; border: 1px solid var(--separator); border-radius: 6px; background: var(--bg); color: var(--fg); font: inherit; font-size: 13px; }
  .area { min-height: 120px; padding: 8px 0; }
  .ph { margin: 0; color: var(--fg-tertiary); }
  .area :global(.tiptap) { outline: none; min-height: 120px; }
  .area :global(.tiptap p) { margin: 0 0 0.6em; }
  .area :global(.tiptap blockquote) { margin: 0 0 0.6em; padding-left: 12px; border-left: 3px solid var(--separator); color: var(--fg-secondary); }
  .area :global(.tiptap ul), .area :global(.tiptap ol) { margin: 0 0 0.6em; padding-left: 24px; }
  .area :global(.tiptap a) { color: var(--accent); }
  .area :global(.tiptap p.is-editor-empty:first-child::before) { content: attr(data-placeholder); color: var(--fg-tertiary); float: left; height: 0; pointer-events: none; }
</style>
