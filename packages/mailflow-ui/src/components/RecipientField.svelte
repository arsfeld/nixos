<script lang="ts">
  import { api } from '../lib/api';
  import type { Contact } from '../lib/types';
  import { emailOf, formatAddress, isValidAddress, parseAddressInput } from '../lib/compose';

  let { label, values, onchange, autofocus = false }: {
    label: string;
    values: string[];
    onchange: (values: string[]) => void;
    autofocus?: boolean;
  } = $props();

  const uid = $props.id();
  const listId = `${uid}-list`;
  let text = $state('');
  let suggestions = $state<Contact[]>([]);
  let open = $state(false);
  let active = $state(-1);
  let input: HTMLInputElement;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let seq = 0;

  $effect(() => {
    if (autofocus) input?.focus();
  });
  $effect(() => () => clearTimeout(timer));

  function chipLabel(v: string): string {
    const m = v.match(/^\s*(.*?)\s*<[^<>]*>\s*$/);
    const name = m ? m[1].replace(/^"(.*)"$/, '$1').replace(/\\(.)/g, '$1').trim() : '';
    return name || v;
  }

  function add(items: string[]) {
    const next = [...values];
    const seen = new Set(next.map(emailOf));
    for (const v of items) {
      const k = emailOf(v);
      if (seen.has(k)) continue;
      seen.add(k);
      next.push(v);
    }
    if (next.length !== values.length) onchange(next);
  }

  function reset() {
    text = '';
    seq++;
    clearTimeout(timer);
    suggestions = [];
    open = false;
    active = -1;
  }

  function commitText(): boolean {
    const parts = parseAddressInput(text);
    if (!parts.length) return false;
    add(parts);
    reset();
    return true;
  }

  // A value given twice renders once (the {#each} is keyed by value); removing it drops both.
  const shown = $derived(values.filter((v, i) => values.indexOf(v) === i));

  function remove(v: string) {
    onchange(values.filter((x) => x !== v));
  }

  function pick(c: Contact) {
    add([formatAddress(c)]);
    reset();
    input?.focus();
  }

  function search(q: string) {
    const mine = ++seq;
    clearTimeout(timer);
    if (q.trim().length < 2) {
      suggestions = [];
      open = false;
      active = -1;
      return;
    }
    timer = setTimeout(async () => {
      let found: Contact[] = [];
      try {
        found = await api.contacts(q.trim());
      } catch {
        found = [];
      }
      if (mine !== seq) return;
      const have = new Set(values.map(emailOf));
      suggestions = found.filter((c) => {
        const k = c.email.toLowerCase();
        if (have.has(k)) return false;
        have.add(k);
        return true;
      });
      open = suggestions.length > 0;
      active = -1;
    }, 150);
  }

  function oninput() {
    // A separator inside an open quoted name is part of the name; keep typing.
    const openQuote = (text.replace(/\\./g, '').match(/"/g) ?? []).length % 2 === 1;
    if (!openQuote && /[,;\n\r]/.test(text)) {
      const parts = parseAddressInput(text);
      if (/[,;\n\r]\s*$/.test(text)) {
        add(parts);
        reset();
        return;
      }
      if (parts.length > 1) {
        add(parts.slice(0, -1));
        text = parts[parts.length - 1];
      }
    }
    search(text);
  }

  function onpaste(e: ClipboardEvent) {
    const pasted = e.clipboardData?.getData('text') ?? '';
    if (!/[,;\n\r]/.test(pasted)) return;
    e.preventDefault();
    const parts = parseAddressInput(text + pasted);
    add(parts);
    reset();
  }

  function onblur() {
    open = false;
    commitText();
  }

  function keydown(e: KeyboardEvent) {
    if (e.metaKey || e.ctrlKey || e.isComposing) return;
    const consume = () => {
      e.preventDefault();
      e.stopPropagation();
    };
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      if (!suggestions.length) return;
      open = true;
      const n = suggestions.length;
      active = e.key === 'ArrowDown' ? (active + 1) % n : (active - 1 + n) % n;
      consume();
    } else if (e.key === 'Enter') {
      if (open && active >= 0) {
        pick(suggestions[active]);
        consume();
      } else if (commitText()) consume();
    } else if (e.key === 'Tab') {
      // Only a highlighted suggestion is picked; otherwise the typed text is kept and focus moves.
      if (!e.shiftKey && open && active >= 0) {
        pick(suggestions[active]);
        consume();
      } else commitText();
    } else if (e.key === 'Escape') {
      if (open) {
        open = false;
        active = -1;
        consume();
      }
    } else if (e.key === 'Backspace') {
      if (!text && shown.length) {
        remove(shown[shown.length - 1]);
        consume();
      }
    }
  }
</script>

<div class="field">
  <span class="label" id="{uid}-label">{label}</span>
  <div class="chips">
    {#each shown as v (v)}
      <span class="chip" class:invalid={!isValidAddress(v)} title={v}>
        <span class="chip-label">{chipLabel(v)}</span>
        <button type="button" tabindex="-1" aria-label="Remove {chipLabel(v)}" onclick={() => remove(v)}>×</button>
      </span>
    {/each}
    <input
      bind:this={input}
      bind:value={text}
      role="combobox"
      aria-labelledby="{uid}-label"
      aria-autocomplete="list"
      aria-expanded={open}
      aria-controls={listId}
      aria-activedescendant={open && active >= 0 ? `${uid}-opt-${active}` : undefined}
      autocomplete="off"
      spellcheck="false"
      {oninput}
      {onpaste}
      {onblur}
      onkeydown={keydown}
    />
  </div>
  {#if open}
    <ul id={listId} role="listbox" aria-label="{label} suggestions">
      {#each suggestions as c, i (c.email)}
        <li
          id="{uid}-opt-{i}"
          role="option"
          aria-selected={i === active}
          class:active={i === active}
          onmousedown={(e) => e.preventDefault()}
          onclick={() => pick(c)}
          onkeydown={() => {}}
        >
          {#if c.name}<span class="name">{c.name}</span>{/if}
          <span class="email">{c.email}</span>
        </li>
      {/each}
    </ul>
  {:else}
    <ul id={listId} role="listbox" aria-label="{label} suggestions" hidden></ul>
  {/if}
</div>

<style>
  .field { position: relative; display: flex; align-items: baseline; gap: 8px; padding: 4px 0; border-bottom: 1px solid var(--separator); }
  .label { flex: none; width: 48px; color: var(--fg-tertiary); font-size: 13px; }
  .chips { flex: 1; display: flex; flex-wrap: wrap; gap: 4px; align-items: center; min-width: 0; }
  .chip { display: inline-flex; align-items: center; gap: 2px; max-width: 100%; padding: 1px 4px 1px 8px; border-radius: 10px; background: var(--bg-hover); color: var(--fg); font-size: 13px; }
  .chip.invalid { color: var(--fg); box-shadow: inset 0 0 0 1px #ff3b30; }
  .chip-label { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .chip button { border: 0; background: none; color: var(--fg-secondary); cursor: pointer; font: inherit; line-height: 1; padding: 0 3px; }
  input { flex: 1; min-width: 120px; border: 0; outline: 0; background: none; color: var(--fg); font: inherit; }
  ul { position: absolute; z-index: 10; left: 56px; top: 100%; margin: 2px 0 0; padding: 4px; min-width: 260px; max-width: 90%; list-style: none; background: var(--bg); border: 1px solid var(--separator); border-radius: 8px; box-shadow: var(--shadow); }
  ul[hidden] { display: none; }
  li { display: flex; gap: 8px; align-items: baseline; padding: 5px 8px; border-radius: 5px; cursor: default; overflow: hidden; }
  li.active { background: var(--bg-selected-strong); color: var(--on-accent); }
  .name { white-space: nowrap; }
  .email { color: var(--fg-secondary); font-size: 12px; overflow: hidden; text-overflow: ellipsis; }
  li.active .email { color: inherit; }
</style>
