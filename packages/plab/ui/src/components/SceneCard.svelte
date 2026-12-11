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
  const meta = $derived([scene.studio, scene.date].filter(Boolean).join(' · '));
  const chip = 'rounded-md bg-black/60 px-1.5 py-0.5 text-[0.7rem] font-medium text-white backdrop-blur-sm';
</script>

{#if !deleted.has([scene.id])}
<article class="group flex flex-col gap-2">
  <!-- The picture is the main action: play in plab when Stash streams it, otherwise open it in Stash. -->
  <svelte:element
    this={scene.stream ? 'button' : scene.link ? 'a' : 'div'}
    type={scene.stream ? 'button' : undefined}
    href={!scene.stream ? (scene.link ?? undefined) : undefined}
    target={!scene.stream && scene.link ? '_blank' : undefined}
    rel={!scene.stream && scene.link ? 'noopener' : undefined}
    title={scene.stream ? 'Play' : scene.link ? 'Open in Stash' : undefined}
    onclick={scene.stream ? () => stashPlayer.open(scene) : undefined}
    onmouseenter={() => (hover = true)}
    onmouseleave={() => (hover = false)}
    onfocus={() => (hover = true)}
    onblur={() => (hover = false)}
    class="relative block aspect-video w-full overflow-hidden rounded-xl bg-base-300 text-left ring-1 ring-white/5 shadow-md transition-shadow group-hover:shadow-xl cursor-pointer"
    role={scene.stream || scene.link ? undefined : 'presentation'}
  >
    {#if scene.screenshot && !failed}
      <img
        class="absolute inset-0 h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
        loading="lazy"
        src={scene.screenshot}
        alt=""
        onerror={() => (failed = true)}
      />
    {:else}
      <div class="absolute inset-0 bg-gradient-to-br from-base-300 to-base-100"></div>
    {/if}
    {#if hover && scene.preview}
      <video class="absolute inset-0 h-full w-full object-cover" src={scene.preview} muted loop autoplay playsinline></video>
    {/if}
    {#if scene.stream}
      <span class="absolute inset-0 grid place-items-center opacity-0 transition-opacity group-hover:opacity-100">
        <span class="grid size-12 place-items-center rounded-full bg-black/55 text-white backdrop-blur-sm">
          <svg viewBox="0 0 24 24" fill="currentColor" class="ml-0.5 size-5" aria-hidden="true"><path d="M8 5.14v13.72a1 1 0 0 0 1.5.86l11-6.86a1 1 0 0 0 0-1.72l-11-6.86A1 1 0 0 0 8 5.14Z" /></svg>
        </span>
      </span>
    {/if}
    {#if scene.duration}<span class={[chip, 'absolute top-2 right-2 font-mono']}>{runtime(scene.duration)}</span>{/if}
    <span class="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/40 to-transparent px-3 pb-2.5 pt-10">
      {#if meta}<span class="block truncate text-[0.65rem] font-semibold uppercase tracking-[0.15em] text-white/70">{meta}</span>{/if}
      <span class="mt-0.5 line-clamp-2 font-semibold leading-snug text-white" title={scene.title}>{scene.title}</span>
    </span>
  </svelte:element>

  <div class="flex flex-1 flex-col gap-1 px-0.5 text-xs text-base-content/60">
    {#if scene.performers.length}
      <p class="truncate text-base-content/80" title={scene.performers.join(', ')}>{scene.performers.join(', ')}</p>
    {/if}
    {#if reason}<p class="italic">{reason}</p>{/if}
    {@render children?.()}
    <div class="mt-auto flex flex-wrap items-center gap-x-1">
      <SceneControls {scene} small />
      <span class="ml-auto flex items-center">
        <WatchButton scenes={[scene.id]} small />
        <VoteButtons scenes={[scene.id]} small />
        <DeleteButton scenes={[scene.id]} small />
        {#if scene.link}
          <a class="btn btn-ghost btn-xs px-1" href={scene.link} target="_blank" rel="noopener" title="Open in Stash"
            aria-label="Open in Stash">↗</a
          >
        {/if}
      </span>
    </div>
  </div>
</article>
{/if}
