import { empty, fromHash, listDefaults, toHash, type Filters, type Toggle } from './filters';
import { readStr, writeStr } from './storage';

/** One view's filters. The lists keep theirs in the URL hash and localStorage (the old
 * page's keys); a search's are in memory only, so they never overwrite the list's. */
export class FilterState {
  st = $state<Filters>(empty());

  /** `defaults`: the filters a view starts with, and what Clear goes back to. */
  constructor(
    private key: string | null,
    private defaults: () => Filters = empty,
  ) {
    this.st = defaults();
  }

  /** On entering the view: the hash wins, then the saved filters. */
  activate() {
    if (this.key === null) return;
    const raw = location.hash.length > 1 ? location.hash : readStr(this.key);
    this.st = raw ? fromHash(raw, this.defaults()) : this.defaults();
  }

  save() {
    if (this.key === null) return;
    const h = toHash(this.st, this.defaults());
    try {
      history.replaceState(history.state, '', h ? '#' + h : location.pathname + location.search);
    } catch {
      /* not reflected in the URL */
    }
    writeStr(this.key, h);
  }

  toggle(k: Toggle) {
    this.st[k] = !this.st[k];
  }

  toggleTag(t: string) {
    const i = this.st.tags.indexOf(t);
    if (i < 0) this.st.tags.push(t);
    else this.st.tags.splice(i, 1);
  }

  addTag(t: string) {
    if (t && !this.st.tags.includes(t)) this.st.tags.push(t);
  }

  /** Turn everything off, the view's defaults included. */
  showAll() {
    this.st = empty();
  }

  clear() {
    this.st = this.defaults();
  }
}

export const filters = {
  video: new FilterState('plab.filters', listDefaults),
  indexers: new FilterState('plab.filters.indexers', listDefaults),
  albums: new FilterState('plab.filters.albums'),
  games: new FilterState('plab.filters.games'),
  search: new FilterState(null),
};
