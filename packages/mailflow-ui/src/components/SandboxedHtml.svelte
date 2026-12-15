<script lang="ts">
  // Read-only HTML (a quote, a signature) in the reader's sandbox: no scripts, no remote images.
  import { prepareBody } from '../lib/body';

  let { html, title = 'Preview' }: { html: string; title?: string } = $props();

  let height = $state(24);
  let frame: HTMLIFrameElement | undefined = $state();
  let ro: ResizeObserver | null = null;
  const dark = typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: dark)').matches;

  const srcdoc = $derived(prepareBody({ html, text: null, attachments: [] }, { remoteImages: false, dark }));

  function fit() {
    const doc = frame?.contentDocument;
    if (!doc?.documentElement) return;
    const measure = () => (height = Math.max(16, doc.documentElement.scrollHeight));
    measure();
    ro?.disconnect();
    ro = new ResizeObserver(measure);
    ro.observe(doc.body);
  }

  $effect(() => () => ro?.disconnect());
</script>

<iframe bind:this={frame} {title} sandbox="allow-same-origin" {srcdoc} style:height="{height}px" onload={fit}></iframe>

<style>
  iframe { display: block; width: 100%; border: 0; background: transparent; }
</style>
