<script lang="ts">
  import { assistant } from '../../lib/assistant.svelte';
  import Icon from '../shell/Icon.svelte';

  // `page`: where the user is, offered as context; null on the Assistant page itself.
  let { page }: { page: { name: string; context: string } | null } = $props();
  let box = $state<HTMLTextAreaElement>();

  // Asked for before this box existed too: asking about a card is what opens the panel.
  $effect(() => {
    if (!assistant.focus) return;
    box?.focus();
    assistant.focus = false;
  });

  function send() {
    void assistant.send(page && assistant.sharePage ? page.context : null);
  }

  // Enter sends and Shift+Enter breaks the line; on a touch keyboard Enter breaks it too.
  function onkeydown(e: KeyboardEvent) {
    if (e.key !== 'Enter' || e.shiftKey || e.isComposing || matchMedia('(pointer: coarse)').matches) return;
    e.preventDefault();
    send();
  }
</script>

<form
  class="rounded-2xl bg-base-200 p-2 ring-1 ring-white/10 transition focus-within:ring-primary/50"
  onsubmit={(e) => {
    e.preventDefault();
    send();
  }}
>
  {#if assistant.attached.length || page}
    <div class="flex flex-wrap gap-1.5 px-1 pb-1.5">
      {#each assistant.attached as a (a.ref)}
        <span class="chip max-w-full bg-primary/15 text-primary">
          <span class="truncate">{a.title}</span>
          <button type="button" class="chip-x" aria-label={`Remove ${a.title}`} onclick={() => assistant.detach(a.ref)}><Icon name="close" class="size-3" /></button>
        </span>
      {/each}
      {#if page && assistant.sharePage}
        <span class="chip bg-base-300 text-base-content/60" title={`The assistant is told: ${page.context}`}>
          <Icon name="page" class="size-3" /><span class="truncate">{page.name}</span>
          <button type="button" class="chip-x" aria-label="Do not share this page" onclick={() => (assistant.sharePage = false)}><Icon name="close" class="size-3" /></button>
        </span>
      {:else if page}
        <button type="button" class="chip cursor-pointer text-base-content/45 ring-1 ring-white/10 ring-inset" onclick={() => (assistant.sharePage = true)}><Icon name="plus" class="size-3" />Share this page</button>
      {/if}
    </div>
  {/if}
  <div class="flex items-end gap-2">
    <textarea
      bind:this={box}
      bind:value={assistant.draft}
      {onkeydown}
      rows="1"
      maxlength="4000"
      aria-label="Message"
      placeholder={assistant.attached.length ? 'Ask about this…' : 'Ask the assistant…'}
      class="field-sizing-content max-h-40 min-h-9 flex-1 resize-none bg-transparent px-2 py-1.5 text-base leading-6 outline-none placeholder:text-base-content/40 md:text-sm"
    ></textarea>
    <button class="btn btn-primary btn-circle btn-sm size-9" aria-label="Send" disabled={assistant.busy || !assistant.draft.trim()}>
      <Icon name="send" class="size-4" />
    </button>
  </div>
</form>
