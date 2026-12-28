<script lang="ts">
  // Placeholder cards while a grid loads.
  let { cards = 8 }: { cards?: number } = $props();
</script>

<div class="card-grid" role="status" aria-label="Loading">
  {#each { length: cards } as _, i (i)}
    <div class="skeleton aspect-[16/12] rounded-2xl bg-base-200"></div>
  {/each}
</div>
