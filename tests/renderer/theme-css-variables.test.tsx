// @vitest-environment jsdom

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { render, screen } from '@testing-library/react';
import { createMemoryHistory } from '@tanstack/react-router';
import { describe, expect, it } from 'vitest';
import { App } from '../../src/renderer/app/App';
import { appTheme } from '../../src/renderer/app/theme';

Object.defineProperty(window, 'matchMedia', {
  writable: true,
  value: () => ({ matches: false, addEventListener: () => undefined, removeEventListener: () => undefined }),
});

class TestResizeObserver {
  public observe(): void { return undefined; }
  public unobserve(): void { return undefined; }
  public disconnect(): void { return undefined; }
}

Object.assign(globalThis, { ResizeObserver: TestResizeObserver });

describe('Ant Design CSS variables on :root', () => {
  it('resolves the same scope class that index.html puts on <html>, and app.css reads real token values', async () => {
    // Catches a production change that drops `cssVar` from `appTheme`, or that lets
    // `index.html`'s `<html>` class drift from `appTheme.cssVar.key` — either would leave every
    // `var(--ant-color-*)` reference in app.css unresolved (an invalid var, silently dropped)
    // instead of failing loudly.
    const themeKey = typeof appTheme.cssVar === 'object' ? appTheme.cssVar?.key : undefined;
    expect(themeKey).toBeTruthy();
    const indexHtml = readFileSync(resolve(process.cwd(), 'index.html'), 'utf-8');
    expect(indexHtml).toContain(`class="${themeKey}"`);

    // jsdom starts from a blank document, not index.html, so this reproduces what index.html
    // does in production: putting the scope class on <html> before Ant Design's styles register.
    document.documentElement.className = themeKey as string;
    render(<App history={createMemoryHistory({ initialEntries: ['/'] })} />);
    await screen.findByRole('heading', { name: 'Облік майна' });

    const rootStyle = getComputedStyle(document.documentElement);
    expect(rootStyle.getPropertyValue('--ant-color-bg-base').trim()).toBe(appTheme.token?.colorBgBase);
    expect(rootStyle.getPropertyValue('--ant-color-primary').trim()).toBe(appTheme.token?.colorPrimary);
  });
});
