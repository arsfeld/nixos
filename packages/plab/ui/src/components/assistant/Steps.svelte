<script lang="ts">
  import { stepLabel, stepResult } from '../../lib/steps';
  import type { Step } from '../../lib/types';
  import Icon from '../shell/Icon.svelte';

  // `live`: the turn is running, so the steps stay open and end in what it is doing now.
  let { steps, live = false }: { steps: Step[]; live?: boolean } = $props();
</script>

{#snippet rows()}
  <ul class="flex flex-col gap-1.5 text-sm">
    {#each steps as s, i (i)}
      {@const result = stepResult(s)}
      <li class="flex items-start gap-2 text-base-content/65">
        {#if !s.done}<span class="loading loading-spinner mt-0.5 size-4 shrink-0 text-primary"></span>
        {:else if s.error !== null}<Icon name="warning" class="mt-0.5 size-4 text-warning" />
        {:else}<Icon name="check" class="mt-0.5 size-4 text-success" />{/if}
        <span class="min-w-0 break-words" title={s.error ?? undefined}>
          {stepLabel(s)}{#if result}<span class="text-base-content/40">{` · ${result}`}</span>{/if}
        </span>
      </li>
    {/each}
    {#if live && steps.every((s) => s.done)}
      <li class="flex items-center gap-2 text-base-content/65">
        <span class="loading loading-dots size-4 shrink-0 text-primary"></span>{steps.length ? 'Working through it…' : 'Thinking…'}
      </li>
    {/if}
  </ul>
{/snippet}

{#if live}
  <div role="status">{@render rows()}</div>
{:else if steps.length}
  <details class="group">
    <summary class="flex w-fit cursor-pointer list-none items-center gap-1 text-xs text-base-content/45 hover:text-base-content/80">
      <Icon name="chevron" class="size-3 transition-transform group-open:rotate-90" />
      Used {steps.length} {steps.length === 1 ? 'tool' : 'tools'}
    </summary>
    <div class="mt-2 border-l border-white/10 pl-3">{@render rows()}</div>
  </details>
{/if}
