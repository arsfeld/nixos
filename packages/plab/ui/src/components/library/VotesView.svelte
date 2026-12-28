<script lang="ts">
  import { fetchPlays, fetchVoted } from '../../lib/api';
  import { Latest } from '../../lib/latest';
  import type { PlayedScene, VotedReply } from '../../lib/types';
  import { byVote, playedFor } from '../../lib/votes';
  import { link } from '../../lib/router.svelte';
  import { votes } from '../../lib/votes.svelte';
  import SceneCard from '../cards/SceneCard.svelte';
  import Empty from '../shell/Empty.svelte';
  import Loading from '../shell/Loading.svelte';
  import Notice from '../shell/Notice.svelte';

  let { tab }: { tab: 'played' | 'liked' | 'disliked' } = $props();

  let data = $state<VotedReply | null>(null);
  let error = $state<string | null>(null);
  // Stash's last plays, to vote on; loaded once, since votes change only their thumbs.
  let plays = $state<PlayedScene[] | null>(null);
  let playsError = $state<string | null>(null);
  fetchPlays().then(
    (s) => (plays = s),
    (e) => (playsError = e instanceof Error ? e.message : String(e)),
  );
  const latest = new Latest<'load'>();

  async function load() {
    const token = latest.next('load');
    try {
      const r = await fetchVoted();
      if (latest.current('load', token)) {
        data = r;
        error = r.error;
      }
    } catch (e) {
      if (latest.current('load', token)) error = e instanceof Error ? e.message : String(e);
    }
  }

  // Every change to the votes (this page, another tab, a reconnect) reloads, so a scene voted
  // elsewhere appears; one changed here moves at once through byVote, before the reload answers.
  $effect(() => {
    void votes.map;
    void load();
  });

  const groups = $derived(byVote(data?.scenes ?? [], votes.map));
  const shown = $derived(tab === 'disliked' ? groups.disliked : groups.liked);
  const playedLine = (s: PlayedScene) =>
    ['played', playedFor(s.playedSecs), s.lastPlayedAt !== null ? day(s.lastPlayedAt) : null].filter(Boolean).join(' · ');
  const day = (t: number) => new Date(t * 1000).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
</script>

{#if tab === 'played'}
  {#if playsError}<Notice>{playsError}</Notice>
  {:else if !plays}<Loading />
  {:else if !plays.length}<Empty icon="library" title="Nothing played yet">Scenes you play in Stash or here show up to be voted on.</Empty>
  {:else}
    <div class="card-grid">
      {#each plays as s (s.id)}<SceneCard scene={s} reason={playedLine(s)} />{/each}
    </div>
  {/if}
{:else if error}<Notice>{error}</Notice>
{:else if !data}<Loading />
{:else if !shown.length}
  <Empty icon="library" title={tab === 'liked' ? 'Nothing liked yet' : 'Nothing disliked yet'}>
    Vote with the thumbs on any card for a scene that's in Stash, or go through <a class="link" href="/library/played" use:link>Recently played</a>.
  </Empty>
{:else}
  <div class="card-grid">
    {#each shown as s (s.id)}<SceneCard scene={s} reason={`${s.vote === 1 ? 'liked' : 'disliked'} ${day(s.votedAt)}`} />{/each}
  </div>
{/if}
