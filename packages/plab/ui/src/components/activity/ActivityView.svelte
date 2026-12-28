<script lang="ts">
  import { ACTIVITY, type ActivityTab } from '../../lib/route';
  import PageHeader from '../shell/PageHeader.svelte';
  import AutotagView from './AutotagView.svelte';
  import GrabsView from './GrabsView.svelte';
  import JobsView from './JobsView.svelte';

  let { tab }: { tab: ActivityTab } = $props();
</script>

<PageHeader title="Activity" tabs={ACTIVITY} active={tab} />
{#if tab === 'jobs'}<JobsView />{:else if tab === 'grabs'}<GrabsView />{:else}<AutotagView />{/if}
