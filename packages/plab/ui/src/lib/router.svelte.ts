import { canonical, parse, type Route } from './route';

/** The route at the address bar, which is first corrected if its page has moved. The query
 * and the hash (saved filters) are kept. */
function here(): Route {
  const path = canonical(location.pathname);
  if (path !== location.pathname) history.replaceState(history.state, '', path + location.search + location.hash);
  return parse(path, location.search);
}

class Router {
  route = $state<Route>(here());

  constructor() {
    addEventListener('popstate', () => {
      this.route = here();
    });
  }

  go(url: string, replace = false) {
    const u = new URL(url, location.href);
    const to = u.pathname + u.search + u.hash;
    if (replace) history.replaceState(null, '', to);
    else history.pushState(null, '', to);
    this.route = here();
    if (!replace) scrollTo(0, 0);
  }
}

export const router = new Router();

/** `use:link` on an <a>: a plain left click navigates in the app. */
export function link(node: HTMLAnchorElement) {
  const on = (e: MouseEvent) => {
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    router.go(node.href);
  };
  node.addEventListener('click', on);
  return { destroy: () => node.removeEventListener('click', on) };
}
