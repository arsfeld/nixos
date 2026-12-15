<script lang="ts">
  import { toasts } from '../lib/toasts.svelte';
</script>

<div class="toasts" aria-live="polite">
  {#each toasts.items as t (t.id)}
    <div class="toast">
      <span>{t.text}</span>
      {#if t.action}
        <button onclick={() => { t.action!.run(); toasts.dismiss(t.id); }}>{t.action.label}</button>
      {/if}
    </div>
  {/each}
</div>

<style>
  .toasts { position: fixed; left: 50%; bottom: max(20px, env(safe-area-inset-bottom)); transform: translateX(-50%); display: flex; flex-direction: column; gap: 8px; z-index: 50; pointer-events: none; }
  .toast { display: flex; align-items: center; gap: 16px; padding: 9px 10px 9px 16px; border-radius: 12px; background: rgb(40 40 42 / 0.94); color: #fff; box-shadow: var(--shadow); backdrop-filter: blur(20px); pointer-events: auto; font-size: 13px; }
  button { border: 0; border-radius: 7px; padding: 4px 10px; background: rgb(255 255 255 / 0.14); color: #fff; font: inherit; font-weight: 600; }
  button:hover { background: rgb(255 255 255 / 0.24); }
</style>
