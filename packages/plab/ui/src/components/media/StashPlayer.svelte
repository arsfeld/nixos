<script lang="ts">
  import { scenePlay } from '../../lib/api';
  import { clock, transcodeAt } from '../../lib/stashplay';
  import { stashPlayer } from '../../lib/stashplay.svelte';
  import SceneControls from '../cards/SceneControls.svelte';

  // The video loads straight from Stash, as the cards' screenshots do. Files the browser
  // cannot play go through Stash's live MP4 transcode, which cannot seek: the seek bar
  // below reloads it from the chosen second, and the position is that second plus the
  // video's own time.
  let dlg = $state<HTMLDialogElement>();
  let video = $state<HTMLVideoElement>();
  let mode = $state<'direct' | 'transcode'>('direct');
  /** Where the transcode starts, in the file's seconds. */
  let offset = $state(0);
  /** The video element's own time. */
  let now = $state(0);
  let error = $state('');
  /** A position to seek to once a direct file has loaded. */
  let pending = 0;
  let played = false;

  const scene = $derived(stashPlayer.scene);
  const src = $derived.by(() => {
    if (!scene) return '';
    if (mode === 'direct') return scene.stream ?? '';
    return scene.transcode ? transcodeAt(scene.transcode, offset) : '';
  });
  const position = $derived(mode === 'transcode' ? offset + now : now);
  const length = $derived(scene?.duration ?? 0);

  $effect(() => {
    if (!scene) return;
    mode = scene.directOk || !scene.transcode ? 'direct' : 'transcode';
    offset = 0;
    now = 0;
    pending = 0;
    played = false;
    error = '';
    if (!dlg?.open) dlg?.showModal();
  });

  function switchTo(m: 'direct' | 'transcode', at: number) {
    if (m === 'transcode') {
      offset = at;
      pending = 0;
    } else {
      pending = at;
    }
    now = 0;
    mode = m;
  }

  function onerror() {
    if (!src) return;
    // A direct file the browser turned out not to play: transcode from where it was.
    if (mode === 'direct' && scene?.transcode) {
      error = '';
      switchTo('transcode', position);
    } else {
      error = 'Stash could not play this scene';
    }
  }

  function onloadedmetadata() {
    if (pending && video) video.currentTime = pending;
    pending = 0;
  }

  function onplaying() {
    if (played || !scene) return;
    played = true;
    scenePlay(scene.id).catch(() => {
      /* the play count is a nicety; playback goes on */
    });
  }

  function seek(e: Event) {
    const at = +(e.currentTarget as HTMLInputElement).value;
    offset = at;
    now = 0;
  }

  function onclose() {
    video?.pause();
    stashPlayer.scene = null;
  }
</script>

<dialog bind:this={dlg} class="modal" {onclose}>
  {#if scene}
    <div class="modal-box w-11/12 max-w-5xl p-3">
      <h3 class="font-semibold mb-2 truncate">{scene.title}</h3>
      {#if error}<p class="text-error text-sm">{error}</p>{/if}
      {#if src}
        <!-- svelte-ignore a11y_media_has_caption -->
        <video bind:this={video} class="w-full max-h-[70vh] bg-black" controls autoplay {src} {onerror}
          {onloadedmetadata} {onplaying} ontimeupdate={() => (now = video?.currentTime ?? 0)}></video>
      {:else}
        <p class="text-sm">Stash has no file for this scene.</p>
      {/if}
      {#if mode === 'transcode' && length > 0}
        <div class="flex items-center gap-2 mt-2">
          <span class="text-xs tabular-nums">{clock(position)}</span>
          <input type="range" class="range range-xs grow" min="0" max={Math.floor(length)} step="1"
            value={Math.floor(position)} onchange={seek} aria-label="Seek" />
          <span class="text-xs tabular-nums">{clock(length)}</span>
        </div>
      {/if}
      <div class="flex flex-wrap items-center gap-2 mt-2">
        <SceneControls {scene} />
        <span class="grow"></span>
        {#if scene.transcode && scene.stream}
          <button type="button" class="btn btn-sm" title="Play the file as it is, or transcoded by Stash"
            onclick={() => switchTo(mode === 'direct' ? 'transcode' : 'direct', position)}
            >{mode === 'direct' ? 'Transcode' : 'Direct'}</button
          >
        {/if}
        {#if scene.link}
          <a class="btn btn-sm" href={scene.link} target="_blank" rel="noopener">Open in Stash</a>
        {/if}
        <button type="button" class="btn btn-sm" onclick={() => dlg?.close()}>Close</button>
      </div>
    </div>
  {/if}
  <form method="dialog" class="modal-backdrop"><button>close</button></form>
</dialog>
