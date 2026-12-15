<script lang="ts">
  // One composer, inline under a conversation or floating in the dock. All state lives in the
  // Composer object (src/lib/composer.svelte.ts); this only renders it and forwards edits.
  import { untrack } from 'svelte';
  import { composers, type Composer } from '../lib/composer.svelte';
  import type { Draft, Identity } from '../lib/compose';
  import { mailboxes } from '../lib/mailboxes.svelte';
  import Editor from './Editor.svelte';
  import Icon from './Icon.svelte';
  import RecipientField from './RecipientField.svelte';
  import SandboxedHtml from './SandboxedHtml.svelte';

  let { c }: { c: Composer } = $props();

  const d = $derived(c.draft);
  let root: HTMLElement;
  let picker: HTMLInputElement;

  // Inline text from the last refused action (a send blocker, a refused close).
  let blocker = $state<string | null>(null);
  let ccAsked = $state(false);
  let bccAsked = $state(false);
  const showCc = $derived(ccAsked || d.cc.length > 0);
  const showBcc = $derived(bccAsked || d.bcc.length > 0);
  let quoteToggled = $state<boolean | null>(null);
  const quoteOpen = $derived(quoteToggled ?? d.kind === 'forward');
  let quoteEditing = $state(false);
  let dragging = $state(false);

  // Where the cursor starts: a reply already has its recipients, so the editor.
  const focusTo = untrack(() => c.draft.to.length === 0 && c.draft.kind !== 'draft');

  // ---- From: every enabled account and its aliases ----
  let identities = $state<Record<string, Identity>>({});
  const requested = new Set<string>();
  $effect(() => {
    const ids = new Set([d.accountId, ...mailboxes.accounts.map((a) => a.id)]);
    for (const id of ids) {
      if (id in identities || requested.has(id)) continue;
      requested.add(id);
      composers.identity(id).then(
        (v) => {
          identities[id] = v;
        },
        () => requested.delete(id),
      );
    }
  });

  const fromAccounts = $derived.by(() => {
    const list = [...mailboxes.accounts];
    const own = identities[d.accountId]?.account;
    if (own && !list.some((a) => a.id === own.id)) list.unshift(own);
    return list;
  });
  const fromValue = $derived(`${d.accountId}|${d.aliasId ?? ''}`);
  const fromOptions = $derived.by(() => {
    const opts = fromAccounts.flatMap((a) => [
      { value: `${a.id}|`, label: `${a.sender_name || a.name} <${a.email_address}>` },
      ...(identities[a.id]?.aliases ?? []).map((al) => ({
        value: `${a.id}|${al.id}`,
        label: al.name ? `${al.name} <${al.email}>` : al.email,
      })),
    ]);
    if (!opts.some((o) => o.value === fromValue)) opts.unshift({ value: fromValue, label: 'Loading…' });
    return opts;
  });

  // The signature the draft will be sent with (null: none); it follows From in the store.
  const signature = $derived(d.merged ? null : d.signature);

  // ---- edits ----
  function set(patch: Partial<Draft>) {
    blocker = null;
    composers.edit(c, patch);
  }

  function setFrom(value: string) {
    const [accountId, aliasId] = value.split('|');
    blocker = null;
    void composers.setFrom(c, accountId, aliasId || null);
  }

  // ---- actions ----
  async function send() {
    if (c.sending) return;
    // Text typed into a recipient field becomes a chip on blur; Cmd+Enter does not commit it.
    const active = document.activeElement;
    if (active instanceof HTMLInputElement && root.contains(active)) active.blur();
    blocker = null;
    const r = await composers.send(c, { confirmEmptySubject: () => confirm('Send without a subject?') });
    if (r === null) return;
    if (r) blocker = r;
    // Still open (refused or declined): put the cursor back where it was.
    if (active instanceof HTMLElement && root.isConnected && root.contains(active) && document.activeElement !== active) active.focus();
  }

  async function close() {
    const r = await composers.close(c);
    if (r) blocker = r;
  }

  async function attach(files: File[]) {
    if (!files.length || c.sending) return;
    blocker = null;
    const r = await composers.addFiles(c, files);
    if (r) blocker = r;
  }

  function keydown(e: KeyboardEvent) {
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
      e.preventDefault();
      e.stopPropagation();
      void send();
    } else if (e.key === 'Escape' && !e.isComposing) {
      e.preventDefault();
      e.stopPropagation();
      void close();
    }
  }

  const hasFiles = (e: DragEvent) => !!e.dataTransfer && [...e.dataTransfer.types].includes('Files');

  function dragover(e: DragEvent) {
    if (!hasFiles(e)) return;
    e.preventDefault();
    dragging = true;
  }
  function dragleave(e: DragEvent) {
    if (!(e.relatedTarget instanceof Node && root.contains(e.relatedTarget))) dragging = false;
  }
  function drop(e: DragEvent) {
    if (!hasFiles(e)) return;
    e.preventDefault();
    dragging = false;
    void attach([...(e.dataTransfer?.files ?? [])]);
  }
  function paste(e: ClipboardEvent) {
    const files = [...(e.clipboardData?.files ?? [])];
    if (!files.length) return;
    e.preventDefault();
    e.stopPropagation();
    void attach(files);
  }
  function picked() {
    const files = [...(picker.files ?? [])];
    picker.value = '';
    void attach(files);
  }

  const size = (n: number) => (n > 1_000_000 ? `${(n / 1_000_000).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1000))} KB`);
  const title = $derived(d.subject.trim() || 'New message');
  const note = $derived(blocker || c.error || c.overLimit || (c.save === 'error' ? c.saveError : null));
</script>

<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<section
  bind:this={root}
  data-composer
  class="composer {c.place}"
  class:dragging
  aria-label={title}
  onkeydown={keydown}
  ondragover={dragover}
  ondragleave={dragleave}
  ondrop={drop}
  onpastecapture={paste}
>
  <header class="sheet-head">
    <button type="button" class="link" disabled={c.sending} onclick={close}>Cancel</button>
    <span class="title">{title}</span>
    <button type="button" class="send small" disabled={c.sending} onclick={send}>{c.sending ? 'Sending…' : 'Send'}</button>
  </header>
  {#if c.place === 'floating'}
    <header class="float-head">
      <span class="title">{title}</span>
      <button type="button" class="icon" aria-label="Minimise" onclick={() => (c.minimized = true)}>&minus;</button>
      <button type="button" class="icon" aria-label="Close" disabled={c.sending} onclick={close}><Icon name="close" size={14} /></button>
    </header>
  {/if}

  {#if c.auth}
    <p class="auth" role="alert">
      {#if c.auth === 'signin'}
        Sign in to MailFlow to keep going — your message is safe here.
        <a href="/login" target="_blank" rel="noopener">Sign in</a>
      {:else}
        MailFlow is locked — unlock it to keep going.
        <a href="/" target="_blank" rel="noopener">Unlock</a>
      {/if}
    </p>
  {/if}

  <div class="fields" inert={c.sending}>
    <label class="row from">
      <span class="label">From</span>
      <select value={fromValue} onchange={(e) => setFrom(e.currentTarget.value)}>
        {#each fromOptions as o (o.value)}<option value={o.value}>{o.label}</option>{/each}
      </select>
    </label>
    <div class="to">
      <RecipientField label="To" values={d.to} onchange={(to) => set({ to })} autofocus={focusTo} />
      {#if !showCc || !showBcc}
        <span class="reveal">
          {#if !showCc}<button type="button" onclick={() => (ccAsked = true)}>Cc</button>{/if}
          {#if !showBcc}<button type="button" onclick={() => (bccAsked = true)}>Bcc</button>{/if}
        </span>
      {/if}
    </div>
    {#if showCc}<RecipientField label="Cc" values={d.cc} onchange={(cc) => set({ cc })} autofocus={ccAsked && !d.cc.length} />{/if}
    {#if showBcc}<RecipientField label="Bcc" values={d.bcc} onchange={(bcc) => set({ bcc })} autofocus={bccAsked && !d.bcc.length} />{/if}
    <label class="row">
      <span class="label">Subject</span>
      <input type="text" aria-label="Subject" value={d.subject} oninput={(e) => set({ subject: e.currentTarget.value })} />
    </label>

    <Editor html={d.html} autofocus={!focusTo} onchange={(html) => set({ html })} />

    {#if !d.merged && d.quoteHtml !== null}
      <div class="quote">
        {#if !quoteOpen}
          <button type="button" class="more" aria-label="Show quoted text" onclick={() => (quoteToggled = true)}>&hellip;</button>
        {:else if quoteEditing}
          <Editor html={d.quoteHtml} toolbar={false} onchange={(quoteHtml) => set({ quoteHtml })} />
        {:else}
          <SandboxedHtml html={d.quoteHtml} title="Quoted text" />
          <div class="quote-actions">
            <button type="button" class="link" onclick={() => (quoteEditing = true)}>Edit quote</button>
            <button type="button" class="link" onclick={() => (quoteToggled = false)}>Hide</button>
          </div>
        {/if}
      </div>
    {/if}

    {#if signature}
      <div class="signature" class:off={!d.signatureOn}>
        <label class="toggle">
          <input type="checkbox" checked={d.signatureOn} onchange={(e) => set({ signatureOn: e.currentTarget.checked })} />
          Signature
        </label>
        {#if d.signatureOn}<SandboxedHtml html={signature} title="Signature" />{/if}
      </div>
    {/if}

    {#if d.attachments.length}
      <ul class="attachments">
        {#each d.attachments as a (a.key)}
          <li class="att" class:failed={a.state === 'failed'}>
            {#if a.state === 'loading'}<span class="spinner" aria-label="Loading"></span>{:else}<Icon name="paperclip" size={14} />{/if}
            <span class="name">{a.filename}</span>
            <span class="size">{size(a.size)}</span>
            {#if a.state === 'failed'}
              <span class="bad">Failed</span>
              <button type="button" class="link" onclick={() => composers.retryAttachment(c, a.key)}>Retry</button>
            {/if}
            <button type="button" class="x" aria-label="Remove {a.filename}" onclick={() => composers.removeAttachment(c, a.key)}>×</button>
          </li>
        {/each}
      </ul>
    {/if}
  </div>

  {#if note}<p class="error" role="alert">{note}</p>{/if}

  <footer>
    <button type="button" class="send" disabled={c.sending} onclick={send}>{c.sending ? 'Sending…' : 'Send'}</button>
    <span class="state">
      {#if c.save === 'error'}
        <button type="button" class="link" onclick={() => composers.saveNow(c)}>Not saved · Retry</button>
      {:else if c.save === 'saving'}
        Saving…
      {:else if c.save === 'saved' && !c.dirty}
        Saved
      {/if}
    </span>
    <span class="spacer"></span>
    <input bind:this={picker} type="file" multiple hidden onchange={picked} />
    <button type="button" class="icon" aria-label="Attach files" title="Attach files" disabled={c.sending} onclick={() => picker.click()}>
      <Icon name="paperclip" />
    </button>
    <button type="button" class="icon" aria-label="Discard" title="Discard" disabled={c.sending} onclick={() => composers.discard(c)}>
      <Icon name="trash" />
    </button>
  </footer>
</section>

<style>
  .composer { display: flex; flex-direction: column; background: var(--bg); color: var(--fg); box-sizing: border-box; }
  .composer.dragging { box-shadow: inset 0 0 0 2px var(--accent); }
  .inline { margin: 8px 20px 24px; padding: 4px 16px 0; border: 1px solid var(--separator); border-radius: 10px; }
  .floating { width: 560px; max-width: calc(100vw - 32px); max-height: 70vh; border: 1px solid var(--separator); border-radius: 12px 12px 0 0; box-shadow: var(--shadow); overflow: hidden; }
  .floating .fields, .floating .error, .floating footer, .floating .auth { margin-left: 16px; margin-right: 16px; }
  .fields { flex: 1; min-height: 0; overflow-y: auto; }

  .sheet-head { display: none; }
  .float-head { display: flex; align-items: center; gap: 4px; padding: 6px 8px 6px 16px; background: var(--bg-sidebar); border-bottom: 1px solid var(--separator); }
  .title { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 600; }

  .row { display: flex; align-items: center; gap: 8px; padding: 4px 0; border-bottom: 1px solid var(--separator); }
  .label { flex: none; width: 48px; color: var(--fg-tertiary); font-size: 13px; }
  .row input, .row select { flex: 1; min-width: 0; height: 24px; border: 0; outline: 0; background: none; color: var(--fg); font: inherit; }
  .row select { appearance: none; cursor: default; }
  .to { position: relative; }
  .reveal { position: absolute; right: 0; top: 6px; display: flex; gap: 6px; }
  .reveal button { border: 0; background: none; color: var(--fg-tertiary); font: inherit; font-size: 12px; cursor: pointer; padding: 0 2px; }
  .reveal button:hover { color: var(--accent); }

  .quote { margin: 4px 0 8px; }
  .more { padding: 0 8px; height: 16px; line-height: 10px; border: 0; border-radius: 8px; background: var(--bg-hover); color: var(--fg-secondary); font: inherit; cursor: pointer; }
  .quote-actions { display: flex; gap: 12px; padding: 4px 0; }
  .signature { margin: 4px 0 8px; }
  .signature.off { opacity: 0.7; }
  .toggle { display: inline-flex; align-items: center; gap: 6px; color: var(--fg-tertiary); font-size: 12px; }

  .attachments { display: flex; flex-wrap: wrap; gap: 6px; margin: 4px 0 8px; padding: 0; list-style: none; }
  .att { display: inline-flex; align-items: center; gap: 6px; max-width: 260px; padding: 4px 6px 4px 10px; border: 1px solid var(--separator); border-radius: 8px; font-size: 12px; }
  .att.failed { border-color: #ff3b30; }
  .att .name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .att .size { flex: none; color: var(--fg-tertiary); }
  .att .bad { color: #ff3b30; }
  .att .x { border: 0; background: none; color: var(--fg-secondary); font: inherit; cursor: pointer; padding: 0 3px; }
  .spinner { flex: none; width: 10px; height: 10px; border: 2px solid var(--separator); border-top-color: var(--accent); border-radius: 50%; animation: spin 0.8s linear infinite; }
  @keyframes spin { to { transform: rotate(360deg); } }

  .auth { margin: 8px 0 0; padding: 8px 10px; border-radius: 8px; background: var(--bg-hover); color: var(--fg); font-size: 12px; }
  .auth a { color: var(--accent); font-weight: 500; }
  .error { margin: 6px 0 0; color: #ff3b30; font-size: 12px; }

  footer { display: flex; align-items: center; gap: 10px; padding: 10px 0 12px; }
  .spacer { flex: 1; }
  .state { color: var(--fg-tertiary); font-size: 12px; }
  .send { height: 28px; padding: 0 14px; border: 0; border-radius: 7px; background: var(--accent); color: var(--on-accent); font: inherit; font-weight: 600; cursor: default; }
  .send:disabled { opacity: 0.6; }
  .send.small { height: 26px; padding: 0 12px; }
  .icon { display: inline-flex; align-items: center; justify-content: center; width: 28px; height: 26px; border: 0; border-radius: 6px; background: none; color: var(--fg-secondary); font: inherit; font-size: 16px; cursor: default; }
  .icon:hover:not(:disabled) { background: var(--bg-hover); color: var(--fg); }
  .icon:disabled { opacity: 0.4; }
  .link { border: 0; background: none; padding: 0; color: var(--accent); font: inherit; font-size: 12px; cursor: pointer; }
  .link:disabled { opacity: 0.5; }

  /* Phone: every composer is a full-screen sheet with Cancel and Send on top. */
  @media (max-width: 899px) {
    .composer, .inline, .floating { position: fixed; inset: 0; z-index: 30; width: auto; max-width: none; max-height: none; margin: 0; padding: 0; border: 0; border-radius: 0; box-shadow: none; }
    .sheet-head { display: flex; align-items: center; gap: 8px; padding: max(10px, env(safe-area-inset-top)) 16px 10px; border-bottom: 1px solid var(--separator); }
    .sheet-head .link { font-size: 15px; }
    .sheet-head .title { text-align: center; }
    .float-head { display: none; }
    .fields, .error, footer, .auth { margin-left: 16px; margin-right: 16px; }
    footer .send { display: none; }
  }
</style>
