<script lang="ts">
  import { tick } from 'svelte';
  import { lastFailed, resolvePick } from '../../lib/assistant';
  import { assistant } from '../../lib/assistant.svelte';
  import { host, sourcesOf } from '../../lib/steps';
  import type { Attached } from '../../lib/types';
  import Icon from '../shell/Icon.svelte';
  import Notice from '../shell/Notice.svelte';
  import Composer from './Composer.svelte';
  import Markdown from './Markdown.svelte';
  import Picks from './Picks.svelte';
  import Steps from './Steps.svelte';

  let { page = null }: { page?: { name: string; context: string } | null } = $props();
  let scroller = $state<HTMLElement>();

  const c = $derived(assistant.current);
  // Reads that change nothing here must not move the reader.
  const position = $derived(`${c?.id ?? ''}:${c?.turns.length ?? 0}:${assistant.sending ? 1 : 0}`);

  // Whenever something is asked, answered or opened, bring the last question to the top, so
  // an answer is read from its beginning.
  $effect(() => {
    void position;
    void tick().then(() => {
      const last = [...(scroller?.querySelectorAll<HTMLElement>('[data-question]') ?? [])].at(-1);
      if (scroller) scroller.scrollTop = last ? last.offsetTop - 16 : 0;
    });
  });
</script>

{#snippet question(text: string, attached: Attached[])}
  <div data-question class="flex flex-col items-end gap-1.5">
    {#each attached as a (a.ref)}<span class="chip max-w-[85%] bg-primary/15 text-primary"><span class="truncate">{a.title}</span></span>{/each}
    <div class="max-w-[85%] rounded-2xl rounded-br-md bg-base-300 px-4 py-2.5 text-sm leading-6 break-words whitespace-pre-wrap">{text}</div>
  </div>
{/snippet}

{#snippet again()}
  <button type="button" class="btn btn-sm" disabled={assistant.busy} onclick={() => assistant.retry()}>Retry</button>
{/snippet}

<div class="flex h-full min-h-0 flex-col">
  <div bind:this={scroller} class="relative min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4">
    <div class="mx-auto flex max-w-3xl flex-col gap-5">
      {#if c?.degraded.includes('stash')}
        <Notice kind="warning">Stash could not be reached when this began: no watch picks, and the profile has only streams.</Notice>
      {/if}
      {#if c?.scenesUnavailable}<Notice kind="warning">Stash is not answering; watch picks are hidden.</Notice>{/if}

      {#if c}
        {#each c.turns as turn (turn.seq)}
          {#if turn.role === 'user'}
            {@render question(turn.text, turn.attached)}
          {:else}
            {@const items = turn.picks.map((p) => resolvePick(c, p)).filter((r) => r !== null)}
            {@const sources = sourcesOf(turn.steps)}
            <article class="flex min-w-0 flex-col gap-3">
              <Steps steps={turn.steps} />
              {#if turn.error}
                {#if turn.seq === c.turns.at(-1)?.seq && lastFailed(c)}<Notice action={again}>{turn.error}</Notice>
                {:else}<Notice>{turn.error}</Notice>{/if}
              {:else}
                <Markdown text={turn.text} />
              {/if}
              {#if sources.length}
                <div class="flex flex-wrap gap-1.5" aria-label="Sources">
                  {#each sources as s (s.url)}
                    <a class="chip max-w-56 bg-base-200 text-base-content/60 hover:text-base-content" href={s.url} target="_blank" rel="noopener noreferrer" title={s.title}>
                      <span class="truncate">{host(s.url)}</span><Icon name="external" class="size-3" />
                    </a>
                  {/each}
                </div>
              {/if}
              {#if items.length}
                <div class="-mx-4 flex snap-x scroll-px-4 items-start gap-3 overflow-x-auto px-4 pt-1 pb-3 *:w-64 *:shrink-0 *:snap-start"><Picks {c} {items} /></div>
              {/if}
            </article>
          {/if}
        {/each}
        {#if !assistant.busy && c.turns.at(-1)?.role === 'user'}
          <Notice kind="warning" action={again}>This question never got a reply.</Notice>
        {/if}
      {/if}

      {#if assistant.sending}{@render question(assistant.sending.text, assistant.sending.attached)}{/if}
      {#if assistant.busy}<Steps steps={assistant.sending ? [] : (c?.steps ?? [])} live />{/if}

      {#if assistant.loading}
        <span class="loading loading-dots mx-auto mt-10"></span>
      {:else if !c && !assistant.sending}
        <div class="flex flex-col items-center gap-3 px-4 pt-[12vh] text-center">
          <span class="grid size-14 place-items-center rounded-full bg-primary/15 text-primary"><Icon name="daily" class="size-7" /></span>
          <h2 class="text-lg font-semibold">What are you in the mood for?</h2>
          <p class="max-w-sm text-sm text-base-content/55">
            It knows what you watch and rate, and can search your library, the tracker, the indexers and the web. Use
            <Icon name="assistant" class="inline size-3.5 align-[-2px]" /> on a card to ask about it.
          </p>
        </div>
      {/if}
      <!-- Room for the last question to reach the top. -->
      {#if c || assistant.sending}<div class="h-[30vh] shrink-0" aria-hidden="true"></div>{/if}
    </div>
  </div>

  <div class="mx-auto w-full max-w-3xl px-3 pt-1 pb-3">
    {#if assistant.error}<div class="pb-2"><Notice>{assistant.error}</Notice></div>{/if}
    <Composer {page} />
  </div>
</div>
