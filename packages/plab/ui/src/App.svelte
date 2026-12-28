<script lang="ts">
  import { onMount } from 'svelte';
  import { live } from './lib/events.svelte';
  import { daily } from './lib/daily.svelte';
  import { assistant } from './lib/assistant.svelte';
  import { autotag } from './lib/autotag.svelte';
  import { jobs } from './lib/jobs.svelte';
  import { router } from './lib/router.svelte';
  import { topics } from './lib/topics.svelte';
  import { votes } from './lib/votes.svelte';
  import { deleted } from './lib/deleted.svelte';
  import { watchlist } from './lib/watchlist.svelte';
  import { describe } from './lib/route';
  import ActivityView from './components/activity/ActivityView.svelte';
  import AssistantPage from './components/assistant/AssistantPage.svelte';
  import Panel from './components/assistant/Panel.svelte';
  import BrowseView from './components/browse/BrowseView.svelte';
  import DailyView from './components/home/DailyView.svelte';
  import LibraryView from './components/library/LibraryView.svelte';
  import Gallery from './components/media/Gallery.svelte';
  import StashPlayer from './components/media/StashPlayer.svelte';
  import StreamPlayer from './components/media/StreamPlayer.svelte';
  import BottomBar from './components/shell/BottomBar.svelte';
  import TopBar from './components/shell/TopBar.svelte';

  const route = $derived(router.route);
  const at = (tab: string) => router.route.view === 'activity' && router.route.tab === tab;

  onMount(() => {
    live.on((ev) => {
      topics.apply(ev);
      jobs.apply(ev);
      autotag.apply(ev, at('autotag'));
      assistant.apply(ev);
      watchlist.apply(ev);
      votes.apply(ev);
      deleted.apply(ev);
      // A finished generation matters only on For you, which loads again on mount anyway.
      if (ev.type !== 'assistantDaily' || router.route.view === 'daily') daily.apply(ev);
    });
    live.onReconnect(() => {
      topics.resync(router.route.view === 'browse' ? router.route.source : router.route.view);
      void watchlist.load();
      void votes.load();
      void jobs.load();
      void assistant.refresh();
      if (at('autotag')) void autotag.load();
      if (router.route.view === 'daily') void daily.load();
    });
    live.start();
    // The top bar counts the running jobs on every page.
    void jobs.load();
    void watchlist.load();
    void votes.load();
  });
</script>

<svelte:head><title>{describe(route)} · plab</title></svelte:head>

<TopBar />
{#if route.view === 'assistant'}
  <main><AssistantPage /></main>
{:else}
  <div class="flex items-start">
    <main class="min-w-0 flex-1 px-4 pt-5 pb-24 sm:px-6 md:pb-10">
      {#if route.view === 'daily'}
        <DailyView />
      {:else if route.view === 'browse'}
        {#key route.source}<BrowseView kind={route.source} />{/key}
      {:else if route.view === 'search'}
        {#key route.q}<BrowseView kind="search" q={route.q} />{/key}
      {:else if route.view === 'library'}
        <LibraryView tab={route.tab} />
      {:else}
        <ActivityView tab={route.tab} />
      {/if}
    </main>
    {#if assistant.panel}<Panel />{/if}
  </div>
{/if}
<BottomBar />
<Gallery />
<StreamPlayer />
<StashPlayer />
