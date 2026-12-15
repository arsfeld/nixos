import { mount, unmount } from 'svelte';
import { expect, test } from 'vitest';
import App from '../src/App.svelte';

test('renders the message list pane', () => {
  const target = document.createElement('div');
  const app = mount(App, { target });
  expect(target.querySelector('[data-pane="list"]')).not.toBeNull();
  unmount(app);
});
