// Import the testing entry so the mock `window` global is installed.
import '@stencil/core/testing';
import { Env } from '@stencil/core';
import { SsContainerInline } from '../ss-container-inline';

// `stencil test` injects Env from stencil.config; under raw jest it is empty, so set a formsUrl here.
Env.formsUrl = Env.formsUrl ?? 'http://localhost:3001/';
// Run locally with: npx jest ss-container-inline.tracking-path.spec --preset @stencil/core/testing --testRunner jest-jasmine2

function frameUrl(path: any) {
  (window as any).skyslope = { widget: { path } };
  const url = new URL((new SsContainerInline() as any).getUrl());
  return { url, widgetTrack: JSON.parse(url.searchParams.get('widgetTrack')) };
}

describe('ss-container-inline tracking path (AP-5568)', () => {
  afterEach(() => {
    delete (window as any).skyslope;
  });

  [
    { name: 'a query', path: '/create?note=synthetic-query', note: 'synthetic-query', hash: '' },
    { name: 'a fragment', path: '/create#synthetic-fragment', note: null, hash: '#synthetic-fragment' },
    { name: 'a query and a fragment', path: '/create?note=synthetic-query#synthetic-fragment', note: 'synthetic-query', hash: '#synthetic-fragment' },
    { name: 'a "?" inside the fragment', path: '/create#synthetic-fragment?note=synthetic-query', note: null, hash: '#synthetic-fragment?note=synthetic-query' },
  ].forEach(({ name, path, note, hash }) => {
    it(`keeps ${name} in the destination but out of widgetTrack`, () => {
      const { url, widgetTrack } = frameUrl(path);

      expect(widgetTrack.widgetSourceUrl).toBe('/create');
      expect(JSON.stringify(widgetTrack)).not.toContain('synthetic');

      // Env.formsUrl ends with '/' in this harness, so only assert the path suffix.
      expect(url.pathname.endsWith('/create')).toBe(true);
      expect(url.searchParams.get('note')).toBe(note);
      expect(url.hash).toBe(hash);

      expect(widgetTrack.widgetOrigin).toBe(window.location.origin);
      expect(url.searchParams.get('frameOrigin')).toBe(window.location.origin);
    });
  });

  ['', '/', '/create', 'create', '/files/a%20b/../c d'].forEach(path => {
    it(`tracks the plain path "${path}" unchanged`, () => {
      expect(frameUrl(path).widgetTrack.widgetSourceUrl).toBe(path);
    });
  });

  // navigateTo is untyped for JS hosts, so a path may not be a string.
  [undefined, null, 123].forEach(path => {
    it(`still builds the destination when the path is ${path}`, () => {
      expect(frameUrl(path).url.pathname.endsWith(`/${path}`)).toBe(true);
    });
  });
});
