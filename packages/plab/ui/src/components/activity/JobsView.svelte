<script lang="ts">
  import { onMount } from 'svelte';
  import { jobs } from '../../lib/jobs.svelte';
  import JobCard from './JobCard.svelte';
  import Notice from '../shell/Notice.svelte';

  onMount(() => {
    void jobs.load();
  });
</script>

{#if jobs.error}<div class="mb-4"><Notice>{jobs.error}</Notice></div>{/if}
<div class="grid items-start gap-4 grid-cols-[repeat(auto-fill,minmax(min(360px,100%),1fr))]">
  {#each jobs.list as job (job.name)}<JobCard {job} />{/each}
</div>
