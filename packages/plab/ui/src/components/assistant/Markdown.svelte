<script lang="ts">
  import { lexer, type Token, type Tokens } from 'marked';
  import { safeUrl } from '../../lib/steps';

  // An answer's Markdown, drawn from its tokens rather than as HTML: an answer can quote a
  // web page, so markup in it shows as text, a picture becomes a link (loading it would
  // tell its host), and only web addresses are links.
  let { text }: { text: string } = $props();
  const tokens = $derived(lexer(text, { gfm: true, breaks: true }));
  const children = (t: Token): Token[] => ('tokens' in t && t.tokens) || [];
</script>

{#snippet anchor(href: string, label: string, inner: Token[])}
  {@const url = safeUrl(href)}
  {#if url}
    <a href={url} target="_blank" rel="noopener noreferrer">{#if inner.length}{@render all(inner)}{:else}{label}{/if}</a>
  {:else}{label}{/if}
{/snippet}

{#snippet all(list: Token[])}
  {#each list as t, i (i)}{@render one(t)}{/each}
{/snippet}

{#snippet one(t: Token)}
  {#if t.type === 'paragraph'}<p>{@render all(children(t))}</p>
  {:else if t.type === 'heading'}<h4>{@render all(children(t))}</h4>
  {:else if t.type === 'strong'}<strong>{@render all(children(t))}</strong>
  {:else if t.type === 'em'}<em>{@render all(children(t))}</em>
  {:else if t.type === 'del'}<del>{@render all(children(t))}</del>
  {:else if t.type === 'codespan'}<code>{t.text}</code>
  {:else if t.type === 'code'}<pre><code>{t.text}</code></pre>
  {:else if t.type === 'blockquote'}<blockquote>{@render all(children(t))}</blockquote>
  {:else if t.type === 'hr'}<hr />
  {:else if t.type === 'br'}<br />
  {:else if t.type === 'space' || t.type === 'def'}<!-- nothing to show -->
  {:else if t.type === 'link'}{@render anchor(t.href, t.text, children(t))}
  {:else if t.type === 'image'}{@render anchor(t.href, t.text || 'image', [])}
  {:else if t.type === 'list'}
    {@const l = t as Tokens.List}
    {#if l.ordered}
      <ol start={l.start || 1}>{#each l.items as item, i (i)}<li>{@render all(item.tokens)}</li>{/each}</ol>
    {:else}
      <ul>{#each l.items as item, i (i)}<li>{@render all(item.tokens)}</li>{/each}</ul>
    {/if}
  {:else if t.type === 'table'}
    {@const tb = t as Tokens.Table}
    <div class="overflow-x-auto">
      <table>
        <thead><tr>{#each tb.header as c, i (i)}<th>{@render all(c.tokens)}</th>{/each}</tr></thead>
        <tbody>{#each tb.rows as r, i (i)}<tr>{#each r as c, j (j)}<td>{@render all(c.tokens)}</td>{/each}</tr>{/each}</tbody>
      </table>
    </div>
  {:else if children(t).length}{@render all(children(t))}
  {:else}{'text' in t ? t.text : t.raw}{/if}
{/snippet}

<div class="answer">{@render all(tokens)}</div>
