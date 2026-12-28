<script lang="ts">
  import { imgUrl } from '../../lib/api';
  import { media } from '../../lib/media.svelte';

  let dlg = $state<HTMLDialogElement>();
  const images = $derived(media.images);
  $effect(() => {
    if (images.length && !dlg?.open) dlg?.showModal();
  });
</script>

<dialog bind:this={dlg} class="modal" onclose={() => (media.images = [])}>
  <button type="button" class="modal-box w-11/12 max-w-5xl p-2 cursor-zoom-out" onclick={() => dlg?.close()}>
    {#each images as img (img)}<img class="block mx-auto mb-3 max-w-full" loading="lazy" src={imgUrl(img)} alt="" />{/each}
  </button>
  <form method="dialog" class="modal-backdrop"><button>close</button></form>
</dialog>
