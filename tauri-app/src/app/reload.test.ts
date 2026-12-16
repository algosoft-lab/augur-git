import { describe, expect, it } from 'vitest';

import { consumeBootCacheReset } from './reload';

describe('boot cache reset marker', () => {
  it('removes the marker while preserving the window parameters', () => {
    window.history.replaceState(null, '', '/?window=compare&repo=7&reset-ui-cache=42');
    consumeBootCacheReset();
    expect(window.location.pathname).toBe('/');
    expect(window.location.search).toBe('?window=compare&repo=7');
  });

  it('leaves an ordinary address untouched', () => {
    window.history.replaceState(null, '', '/?window=main');
    consumeBootCacheReset();
    expect(window.location.search).toBe('?window=main');
  });
});
