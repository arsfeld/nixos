<script lang="ts">
  // A handful of 20px stroke icons (SF Symbols-like), drawn inline.
  type Name = 'archive' | 'trash' | 'star' | 'starFill' | 'unread' | 'folder' | 'clock' | 'reply' | 'forward' | 'sparkles' | 'inbox' | 'search' | 'back' | 'paperclip' | 'tray' | 'close' | 'photo' | 'compose' | 'replyAll' | 'check';
  let { name, size = 18 }: { name: Name; size?: number } = $props();
  const paths: Record<Name, string> = {
    archive: 'M3 5h14v3H3zM4.5 8v8.5h11V8M8 11h4',
    trash: 'M4 6h12M8 6V4h4v2M5.5 6l.8 10.5h7.4L14.5 6M8.5 9v5M11.5 9v5',
    star: 'M10 2.8l2.2 4.6 5 .7-3.6 3.5.9 5-4.5-2.4-4.5 2.4.9-5L2.8 8.1l5-.7z',
    starFill: 'M10 2.8l2.2 4.6 5 .7-3.6 3.5.9 5-4.5-2.4-4.5 2.4.9-5L2.8 8.1l5-.7z',
    unread: 'M3 5.5h14v9H3zM3 6l7 5 7-5',
    folder: 'M2.5 5.5h5l1.5 1.5h8.5v8.5h-15z',
    clock: 'M10 3a7 7 0 100 14 7 7 0 000-14zM10 6.5V10l2.5 1.5',
    reply: 'M8 5L3.5 9.5 8 14M3.5 9.5H12a4.5 4.5 0 014.5 4.5v1',
    forward: 'M12 5l4.5 4.5L12 14M16.5 9.5H8a4.5 4.5 0 00-4.5 4.5v1',
    sparkles: 'M9 3l1.4 3.6L14 8l-3.6 1.4L9 13l-1.4-3.6L4 8l3.6-1.4zM15 12l.7 1.8 1.8.7-1.8.7L15 17l-.7-1.8-1.8-.7 1.8-.7z',
    check: 'M4 10.5l4 4 8-9',
    inbox: 'M3 11l2-6h10l2 6v5H3zM3 11h4l1 2h4l1-2h4',
    search: 'M8.5 3.5a5 5 0 110 10 5 5 0 010-10zM12.2 12.2L16.5 16.5',
    back: 'M12.5 4l-6 6 6 6',
    paperclip: 'M14.5 9.5l-5.3 5.3a3 3 0 01-4.2-4.2l6-6a2 2 0 012.8 2.8l-6 6a1 1 0 01-1.4-1.4l5.3-5.3',
    tray: 'M3 12h4l1 2h4l1-2h4v4H3zM3 12V5h14v7',
    close: 'M5 5l10 10M15 5L5 15',
    photo: 'M3 4.5h14v11H3zM3 13l4-4 3 3 2-2 5 5M13 7.5a1 1 0 100 .1',
    compose: 'M9 4H4v12h12v-5M14 3l3 3-7.5 7.5-3.5 1 1-3.5z',
    replyAll: 'M10 5L5.5 9.5 10 14M6 5L1.5 9.5 6 14M5.5 9.5H13a4.5 4.5 0 014.5 4.5v1',
  };
</script>

<svg width={size} height={size} viewBox="0 0 20 20" fill={name === 'starFill' ? 'currentColor' : 'none'} stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
  <path d={paths[name]} />
</svg>
