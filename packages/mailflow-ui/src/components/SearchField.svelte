<script lang="ts">
  import { messages } from '../lib/messages.svelte';
  import { ui } from '../lib/ui.svelte';
  import Icon from './Icon.svelte';

  let value = $state('');
  let input: HTMLInputElement;

  $effect(() => {
    if (ui.searchFocus) input?.focus();
  });

  function keydown(e: KeyboardEvent) {
    if (e.key === 'Enter' && value.trim()) void messages.search(value.trim());
    if (e.key === 'Escape') {
      value = '';
      input.blur();
      if (messages.query) void messages.clearSearch();
    }
  }

  function oninput() {
    if (!value && messages.query) void messages.clearSearch();
  }
</script>

<label class="search">
  <Icon name="search" size={15} />
  <input bind:this={input} bind:value type="search" placeholder="Search" onkeydown={keydown} {oninput} />
</label>

<style>
  .search { display: flex; align-items: center; gap: 6px; margin: 0 12px 8px; padding: 5px 8px; border-radius: 7px; background: var(--bg-hover); color: var(--fg-tertiary); }
  input { flex: 1; min-width: 0; border: 0; outline: 0; background: none; color: var(--fg); font: inherit; }
  input::placeholder { color: var(--fg-tertiary); }
  .search:focus-within { box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 35%, transparent); }
</style>
