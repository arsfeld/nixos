import { sceneO, sceneRating } from './api';
import type { SceneCardData } from './types';

interface Stats {
  oCounter: number;
  rating100: number | null;
}

/** O counts and ratings changed on this page, by scene id, over what the scene data
 * says: the same scene can be on a card and in the player at once. */
class SceneStats {
  changed = $state<Record<string, Stats>>({});

  of(s: SceneCardData): Stats {
    return this.changed[s.id] ?? { oCounter: s.oCounter ?? 0, rating100: s.rating100 ?? null };
  }

  /** Throws the server's error. */
  async o(s: SceneCardData, up: boolean) {
    const oCounter = await sceneO(s.id, up);
    this.changed[s.id] = { ...this.of(s), oCounter };
  }

  async rate(s: SceneCardData, r: number | null) {
    const rating100 = await sceneRating(s.id, r);
    this.changed[s.id] = { ...this.of(s), rating100 };
  }
}

export const sceneStats = new SceneStats();

/** The one Stash player on the page (mounted in App); a card's Play sets `scene`. */
class StashPlayerState {
  scene = $state<SceneCardData | null>(null);

  open(s: SceneCardData) {
    this.scene = s;
  }
}

export const stashPlayer = new StashPlayerState();
