<script lang="ts" module>
  /** Stroked 24x24 icons, by what they stand for. */
  const PATHS = {
    daily: 'M12 3l2.2 5.6L20 11l-5.8 2.4L12 19l-2.2-5.6L4 11l5.8-2.4L12 3Z',
    browse: 'M4 5h7v6H4zM13 5h7v6h-7zM4 13h7v6H4zM13 13h7v6h-7z',
    library: 'M6 3.5h12a1 1 0 0 1 1 1V21l-7-4.5L5 21V4.5a1 1 0 0 1 1-1Z',
    activity: 'M3 12h4l3-8 4 16 3-8h4',
    assistant: 'M5 4h14a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-7l-5 4v-4H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z',
    search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14ZM16 16l5 5',
    close: 'M6 6l12 12M18 6 6 18',
    send: 'M12 20V5M5.5 11.5 12 5l6.5 6.5',
    plus: 'M12 5v14M5 12h14',
    expand: 'M14 4h6v6M20 4l-7 7M10 20H4v-6M4 20l7-7',
    history: 'M4 12a8 8 0 1 0 2.6-5.9L4 8.5M4 4v4.5h4.5M12 8v4.5l3 1.8',
    filter: 'M4 6h16M7 12h10M10 18h4',
    check: 'M5 12.5 10 17.5 19 7',
    warning: 'M12 4 2.8 20h18.4L12 4ZM12 10v4.5M12 17.2v.1',
    trash: 'M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3',
    chevron: 'M9 6l6 6-6 6',
    page: 'M7 3h7l5 5v13H7zM14 3v5h5',
    external: 'M7 17 17 7M8 7h9v9',
  } as const;
  export type IconName = keyof typeof PATHS;
</script>

<script lang="ts">
  let { name, class: cls = 'size-5' }: { name: IconName; class?: string } = $props();
</script>

<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" class={['shrink-0', cls]} aria-hidden="true"><path d={PATHS[name]} /></svg>
