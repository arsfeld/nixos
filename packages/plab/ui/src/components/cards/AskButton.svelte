<script lang="ts">
  import { assistant } from '../../lib/assistant.svelte';
  import Icon from '../shell/Icon.svelte';

  // Attaches a card to the next message to the assistant.
  let { ref, title }: { ref: string; title: string } = $props();
  const on = $derived(assistant.attached.some((a) => a.ref === ref));
</script>

<button type="button" class={['glass-btn', on && 'on text-primary']} title="Ask the assistant about this" aria-label={`Ask the assistant about ${title}`} aria-pressed={on}
  onclick={() => (on ? assistant.detach(ref) : assistant.ask({ ref, title }))}><Icon name="assistant" class="size-4" /></button
>
