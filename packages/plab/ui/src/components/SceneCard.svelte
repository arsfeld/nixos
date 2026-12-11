<script lang="ts">
  import type { Snippet } from 'svelte';
  import type { SceneCardData } from '../lib/types';
  import { runtime } from '../lib/grablog';
  import { deleted } from '../lib/deleted.svelte';
  import { stashPlayer } from '../lib/stashplay.svelte';
  import DeleteButton from './DeleteButton.svelte';
  import SceneControls from './SceneControls.svelte';
  import VoteButtons from './VoteButtons.svelte';
  import WatchButton from './WatchButton.svelte';

  let { scene, reason, children }: { scene: SceneCardData; reason?: string; children?: Snippet } = $props();
  let failed = $state(false);
  let hover = $state(false);
  // The preview clip is on screen: everything laid over the picture steps aside for it.
  let playing = $state(false);
  const previewing = $derived(hover && playing);
  const aside = $derived(previewing ? 'opacity-0' : 'opacity-100');
  const meta = $derived([scene.studio, scene.date].filter(Boolean).join(' · '));
  const chip = 'rounded-full bg-black/55 px-2 py-0.5 text-[0.68rem] font-medium text-white ring-1 ring-white/10 backdrop-blur-md';
</script>

{#if !deleted.has([scene.id])}
<article
  class="scene-card group flex flex-col overflow-hidden rounded-2xl bg-base-200 shadow-lg shadow-black/30 ring-1 ring-white/5 transition duration-300 hover:-translate-y-0.5 hover:shadow-2xl hover:ring-primary/30 focus-within:ring-primary/30"
>
  <div
    class="relative aspect-video w-full overflow-hidden bg-base-300"
    role="presentation"
    onmouseenter={() => (hover = true)}
    onmouseleave={() => ((hover = false), (playing = false))}
  >
    {#if scene.screenshot && !failed}
      <img
        class="absolute inset-0 h-full w-full object-cover transition-transform duration-700 ease-out group-hover:scale-105"
        loading="lazy"
        src={scene.screenshot}
        alt=""
        onerror={() => (failed = true)}
      />
    {:else}
      <div class="absolute inset-0 bg-gradient-to-br from-base-300 via-base-200 to-base-100"></div>
    {/if}
    {#if hover && scene.preview}
      <video class="absolute inset-0 h-full w-full object-cover" src={scene.preview} muted loop autoplay playsinline
        onplaying={() => (playing = true)}></video>
    {/if}
    <div class={['pointer-events-none absolute inset-0 bg-gradient-to-t from-black/90 via-black/25 to-black/10 transition-opacity duration-300', aside]}></div>

    <!-- The picture is the main action: play in plab when Stash streams it, otherwise open it in Stash. -->
    {#if scene.stream}
      <button type="button" class="peer absolute inset-0 grid cursor-pointer place-items-center" title="Play"
        aria-label={`Play ${scene.title}`} onclick={() => stashPlayer.open(scene)}
        onfocus={() => (hover = true)} onblur={() => ((hover = false), (playing = false))}
      >
        <span
          class={[
            'grid place-items-center rounded-full text-white opacity-0 shadow-xl ring-1 ring-white/30 backdrop-blur-md transition-all duration-300 group-hover:opacity-100 hover:bg-primary hover:text-primary-content',
            previewing ? 'm-2.5 size-9 self-end justify-self-end bg-black/50' : 'size-14 scale-90 bg-white/15 group-hover:scale-100',
          ]}
        >
          <svg viewBox="0 0 24 24" fill="currentColor" class={['ml-0.5', previewing ? 'size-4' : 'size-6']} aria-hidden="true"><path d="M8 5.14v13.72a1 1 0 0 0 1.5.86l11-6.86a1 1 0 0 0 0-1.72l-11-6.86A1 1 0 0 0 8 5.14Z" /></svg>
        </span>
      </button>
    {:else if scene.link}
      <a class="absolute inset-0" href={scene.link} target="_blank" rel="noopener" title="Open in Stash"
        aria-label={`Open ${scene.title} in Stash`}></a>
    {/if}

    <!-- While the clip plays the actions turn invisible, and come back when the pointer is over one of them. -->
    <div class={['scene-actions pointer-events-none absolute inset-x-0 top-0 flex items-start gap-1.5 p-2 [&>*]:pointer-events-auto', previewing && 'previewing']}>
      <WatchButton scenes={[scene.id]} glass />
      <VoteButtons scenes={[scene.id]} glass />
      <DeleteButton scenes={[scene.id]} glass />
    </div>
    {#if scene.duration}<span class={[chip, 'pointer-events-none absolute top-2.5 right-2.5 font-mono tabular-nums transition-opacity duration-300', aside]}>{runtime(scene.duration)}</span>{/if}

    <div class={['pointer-events-none absolute inset-x-0 bottom-0 px-3.5 pb-3 transition duration-300', previewing && 'translate-y-2', aside]}>
      {#if meta}<p class="truncate text-[0.62rem] font-semibold uppercase tracking-[0.18em] text-primary/90">{meta}</p>{/if}
      <h3 class="mt-0.5 line-clamp-2 text-[0.95rem] font-semibold leading-snug text-white drop-shadow" title={scene.title}>{scene.title}</h3>
      {#if scene.performers.length}
        <p class="mt-0.5 truncate text-xs text-white/70" title={scene.performers.join(', ')}>{scene.performers.join(', ')}</p>
      {/if}
    </div>
  </div>

  <div class="flex flex-1 flex-col gap-1.5 px-3 pt-2 pb-2.5 text-xs text-base-content/60">
    {#if reason}<p class="line-clamp-2 italic">{reason}</p>{/if}
    {@render children?.()}
    <div class="mt-auto flex items-center justify-between gap-2">
      <SceneControls {scene} small />
      {#if scene.link}
        <a class="btn btn-ghost btn-xs btn-circle text-base-content/50 hover:text-base-content" href={scene.link}
          target="_blank" rel="noopener" title="Open in Stash" aria-label="Open in Stash"
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="size-3.5" aria-hidden="true"><path d="M7 17 17 7M8 7h9v9" /></svg>
        </a>
      {/if}
    </div>
  </div>
</article>
{/if}
