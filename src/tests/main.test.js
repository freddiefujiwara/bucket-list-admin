import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// main.js runs on import: it applies the stored theme, optionally shows
// the staging banner, and mounts the app into #app.
describe('main', () => {
  beforeEach(() => {
    vi.resetModules();
    localStorage.clear();
    sessionStorage.clear();
    document.body.innerHTML = '<div id="app"></div>';
    document.documentElement.removeAttribute('data-theme');
    delete window.google;
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ ok: true, json: async () => ({ ok: false }) }))
    );
    vi.stubEnv('VITE_STAGING', '');
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    delete window.google;
    document.body.innerHTML = '';
    document.documentElement.removeAttribute('data-theme');
  });

  it('mounts the app in the dark theme without a staging banner', async () => {
    await import('../main.js');
    expect(document.getElementById('app').querySelector('h1').textContent).toBe(
      'バケットリスト'
    );
    expect(document.documentElement.hasAttribute('data-theme')).toBe(false);
    expect(document.body.textContent).not.toContain('STAGING');
  });

  it('applies the stored light theme and shows the staging banner', async () => {
    localStorage.setItem('bucket-list-theme', 'light');
    vi.stubEnv('VITE_STAGING', '1');
    await import('../main.js');
    expect(document.documentElement.getAttribute('data-theme')).toBe('light');
    expect(document.body.textContent).toContain('STAGING');
    expect(document.getElementById('app').querySelector('h1').textContent).toBe(
      'バケットリスト'
    );
  });
});
