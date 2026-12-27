<script lang="ts" generics="T">
  import { ago } from './format';
  import { live } from './live.svelte';
  import type { Section } from './types';
  // Why a card has old data or none. Nothing at all when the source is fine.
  let { section, what }: { section: Section<T>; what: string } = $props();
</script>

{#if section.error}
  <p class="small">
    {what} unavailable: {section.error}{#if section.updated}. Last seen {ago(section.updated, live.now)}{/if}
  </p>
{:else if !section.data}
  <p class="small">Reading {what.toLowerCase()}…</p>
{/if}

<style>
  p {
    margin: 0;
    color: var(--muted);
    overflow-wrap: anywhere;
  }
</style>
