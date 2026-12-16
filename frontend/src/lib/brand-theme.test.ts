import { afterEach, describe, expect, it } from 'vitest';

import { applyBrandTheme, brandScale, contrastWithWhite, MIN_THEME_CONTRAST } from './brand-theme';

describe('brand theme', () => {
  afterEach(() => applyBrandTheme(null));

  it('builds the scale around the picked colour (shade 600)', () => {
    const scale = brandScale('#0F6A77');
    expect(scale['600']).toBe('#0f6a77');
    // Lighter tints towards white, darker shades towards black.
    expect(scale['50']).toMatch(/^#f[0-9a-f]f[0-9a-f]f[0-9a-f]$/);
    expect(parseInt(scale['800'].slice(1, 3), 16)).toBeLessThan(0x0f);
  });

  it('measures how readable white text is on it', () => {
    expect(contrastWithWhite('#000000')).toBeCloseTo(21, 0);
    expect(contrastWithWhite('#0f6a77')).toBeGreaterThan(MIN_THEME_CONTRAST);
    expect(contrastWithWhite('#fde68a')).toBeLessThan(MIN_THEME_CONTRAST);
  });

  it('applies the colour to the admin panel and the website, and removes it again', () => {
    applyBrandTheme('#7c3aed');
    const style = document.getElementById('brand-theme');
    expect(style?.textContent).toContain(':root, .theme-site');
    expect(style?.textContent).toContain('--color-brand-600: #7c3aed;');
    expect(localStorage.getItem('brand-theme')).toBe('#7c3aed');

    applyBrandTheme(null);
    expect(document.getElementById('brand-theme')).toBeNull();
    expect(localStorage.getItem('brand-theme')).toBeNull();
  });
});
