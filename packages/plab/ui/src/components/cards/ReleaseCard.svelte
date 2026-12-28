<script lang="ts">
  import { fetchImages, imgUrl, thumbUrl } from '../../lib/api';
  import type { FilterState } from '../../lib/filters.svelte';
  import { sceneTaken } from '../../lib/status';
  import { age, alsoLabel, day, filesLabel, freshShort, isFresh, mediaLabel, size } from '../../lib/format';
  import type { Section, Topic } from '../../lib/types';
  import { media } from '../../lib/media.svelte';
  import AddButton from './AddButton.svelte';
  import AskButton from './AskButton.svelte';
  import StatusBadge from './StatusBadge.svelte';
  import DeleteButton from './DeleteButton.svelte';
  import VoteButtons from './VoteButtons.svelte';
  import WatchButton from './WatchButton.svelte';
  import { statusScenes } from '../../lib/watchlist';
  import TagPill from './TagPill.svelte';

  let {
    topic,
    section,
    now,
    topicUrl,
    isNew = false,
    fs,
    stream,
    note = null,
    reason,
  }: {
    topic: Topic;
    section: Section;
    now: number;
    topicUrl: string;
    isNew?: boolean;
    fs: FilterState;
    stream: boolean;
    /** Shown in place of the actions when set. */
    note?: string | null;
    /** Why the assistant picked it. */
    reason?: string;
  } = $props();

  const PRODUCTION = { amateur: 'text-success', artistic: 'text-info', industrial: 'text-white/60' } as const;
  const scenes = $derived(statusScenes(topic.status));
  // The assistant advises on releases it could stream or download.
  const askable = $derived(!note && topic.kind !== 'album' && section !== 'games');
  const album = $derived(topic.kind === 'album');
  const fresh = $derived(isFresh(topic.added, now));
  // One scene, one download: once any release is queued or added, the others say "Have it".
  const taken = $derived(sceneTaken(topic));
  let thumbFailed = $state(false);

  async function openTopicGallery() {
    try {
      const j = await fetchImages(topic.id);
      if (j.images.length) media.gallery(j.images);
    } catch {
      /* the card keeps its thumbnail */
    }
  }
</script>

<article
  class={[
    'scene-card flex flex-col overflow-hidden rounded-2xl bg-base-200 shadow-lg shadow-black/30 ring-1 transition duration-300 hover:-translate-y-0.5 hover:shadow-2xl',
    isNew ? 'is-new ring-accent/60' : 'ring-white/5 hover:ring-primary/30',
  ]}
>
  <figure class="relative aspect-[16/10] bg-base-300">
    {#if topic.images === null && !thumbFailed}
      <button type="button" class="block w-full h-full cursor-zoom-in" onclick={openTopicGallery}>
        <img class="w-full h-full object-cover" loading="lazy" src={thumbUrl(topic.id)} alt="" onerror={() => (thumbFailed = true)} />
      </button>
    {:else if topic.images?.length}
      <button type="button" class="block w-full h-full cursor-zoom-in" onclick={() => media.gallery(topic.images ?? [])}>
        <img class="w-full h-full object-cover" loading="lazy" src={imgUrl(topic.images[0])} alt="" />
      </button>
    {:else}
      <div class="w-full h-full"></div>
    {/if}
    <div class="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-black/60 to-transparent"></div>
    {#if !note}
      <div class="pointer-events-none absolute inset-x-0 top-0 flex gap-1.5 p-2 [&>*]:pointer-events-auto">
        <WatchButton {scenes} />
        <VoteButtons {scenes} />
        {#if askable}<AskButton ref={`t:${topic.id}`} title={topic.name} />{/if}
        <DeleteButton {scenes} />
      </div>
    {/if}
    <div class="pointer-events-none absolute inset-x-2 bottom-2 flex items-center gap-1.5">
      {#if isNew}<span class="pic-chip bg-accent! font-bold text-accent-content!">New</span>{/if}
      {#if fresh && !album}<span class="pic-chip text-warning!">{freshShort(topic.added, now)}</span>{/if}
      {#if topic.production}<span class={['pic-chip ml-auto', `${PRODUCTION[topic.production]}!`]}>{topic.production}</span>{/if}
    </div>
  </figure>
  <div class="flex flex-1 flex-col gap-2 p-3.5">
    {#if reason}<p class="line-clamp-3 text-xs text-base-content/70 italic">{reason}</p>{/if}
    {#if topic.studio || topic.quality || topic.source}
      <div class="flex flex-wrap items-center gap-2 text-xs">
        {#if topic.studio}<span class="font-semibold uppercase tracking-wide text-primary">{topic.studio}</span>{/if}
        {#if topic.quality}<span class="badge badge-xs badge-outline">{topic.quality}</span>{/if}
        {#if topic.source}<span class="badge badge-xs badge-secondary">{topic.source}</span>{/if}
      </div>
    {/if}
    {#if topic.link || !topic.source}
      <a
        class="link link-hover line-clamp-2 font-semibold leading-snug break-words"
        href={topic.link ?? topicUrl + topic.id}
        target="_blank"
        rel="noreferrer"
        title={topic.title}>{topic.name}</a
      >
    {:else}
      <span class="font-semibold break-words" title={topic.title}>{topic.name}</span>
    {/if}
    {#if topic.tags.length}
      <div class="flex flex-wrap gap-1">
        {#each topic.tags as tag (tag)}<TagPill {tag} {fs} />{/each}
      </div>
    {/if}
    <div class="text-xs text-base-content/60">
      {#if album}
        {topic.videoCount != null ? mediaLabel(topic.videoCount, topic.imageCount) : filesLabel(topic.files ?? 0)} · first seen {day(topic.added)}
      {:else}
        {size(topic.size)} · ▲ {topic.seeders} ▼ {topic.leechers} ·
        {#if fresh}<span class="text-warning font-bold">uploaded {age(topic.added, now)}</span>{:else}{day(topic.added)}{/if}
      {/if}
    </div>
    {#if topic.also?.length && !album}
      <ul class="text-xs flex flex-col gap-1">
        {#each topic.also as a (a.id)}
          <li class="flex items-center gap-1.5">
            <span class="text-base-content/60">also:</span>
            {#if a.link || !a.source}
              <a class="link link-hover min-w-0 grow truncate" title={alsoLabel(a)} href={a.link ?? topicUrl + a.id} target="_blank" rel="noreferrer">{alsoLabel(a)}</a>
            {:else}
              <span class="min-w-0 grow truncate" title={alsoLabel(a)}>{alsoLabel(a)}</span>
            {/if}
            {#if !note}
              <AddButton id={a.id} addState={a.state} owned={taken} {section} small />
              {#if stream}
                <button type="button" class="btn btn-xs btn-ghost" onclick={() => media.play(a.id)}>Stream</button>
              {/if}
            {/if}
          </li>
        {/each}
      </ul>
    {/if}
    <div class="mt-auto flex flex-wrap items-center gap-2 pt-1">
      {#if note}
        <span class="text-xs italic text-base-content/60">{note}</span>
      {:else if album}
        {#if topic.link}
          <a class="btn btn-sm btn-primary" href={topic.link} target="_blank" rel="noreferrer">Open ↗</a>
        {/if}
      {:else}
        <AddButton id={topic.id} addState={topic.state} owned={taken} {section} />
        {#if stream}
          <button type="button" class="btn btn-sm btn-ghost" onclick={() => media.play(topic.id)}>Stream</button>
        {/if}
        {#if topic.status}<StatusBadge status={topic.status} />{/if}
      {/if}
    </div>
  </div>
</article>
