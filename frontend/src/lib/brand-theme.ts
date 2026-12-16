/**
 * The brand colour an admin picks (Admin › Settings › Branding) becomes the whole `brand-*`
 * scale the app is styled with: buttons, links, highlights, focus rings, in the website, the
 * patient app and the admin panel. The picked colour is shade 600 (buttons: white text on it);
 * lighter shades are tints of it, darker ones shades.
 */

export const BRAND_SHADES = ['50', '100', '200', '300', '500', '600', '700', '800'] as const;
export type BrandShade = (typeof BRAND_SHADES)[number];

/** How far each shade moves from the colour: towards white (+) or black (−). */
const MIX: Record<BrandShade, number> = {
  '50': 0.95,
  '100': 0.87,
  '200': 0.72,
  '300': 0.52,
  '500': 0.15,
  '600': 0,
  '700': -0.17,
  '800': -0.34,
};

/** Least contrast of white text on the colour: the WCAG AA level (the server checks it too). */
export const MIN_THEME_CONTRAST = 4.5;

export const isHexColor = (value: string) => /^#[0-9a-f]{6}$/i.test(value);

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const toHex = (channels: number[]) =>
  `#${channels
    .map((c) =>
      Math.round(Math.min(255, Math.max(0, c)))
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`;

/** The full scale for one colour: "#0f6a77" → { 50: "#f3f8f8", …, 800: "#0a464e" }. */
export function brandScale(hex: string): Record<BrandShade, string> {
  const base = rgb(hex.toLowerCase());
  return Object.fromEntries(
    BRAND_SHADES.map((shade) => {
      const amount = MIX[shade];
      const target = amount >= 0 ? 255 : 0;
      return [shade, toHex(base.map((c) => c + (target - c) * Math.abs(amount)))];
    }),
  ) as Record<BrandShade, string>;
}

/** Contrast of white text on the colour (1 to 21). */
export function contrastWithWhite(hex: string) {
  const [r, g, b] = rgb(hex).map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 1.05 / (0.2126 * r! + 0.7152 * g! + 0.0722 * b! + 0.05);
}

const STYLE_ID = 'brand-theme';
const STORAGE_KEY = 'brand-theme';

/**
 * Applies the colour everywhere (the admin panel and the website alike), or brings back the
 * built-in colours (null). Remembered, so the next visit starts in it before settings load.
 */
export function applyBrandTheme(hex: string | null | undefined) {
  if (typeof document === 'undefined') return;
  let style = document.getElementById(STYLE_ID);
  const valid = hex && isHexColor(hex) ? hex.toLowerCase() : null;
  try {
    if (valid) localStorage.setItem(STORAGE_KEY, valid);
    else localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Private mode: just not remembered.
  }
  if (!valid) {
    style?.remove();
    return;
  }
  const scale = brandScale(valid);
  const vars = BRAND_SHADES.map((shade) => `--color-brand-${shade}: ${scale[shade]};`).join(' ');
  if (!style) {
    style = document.createElement('style');
    style.id = STYLE_ID;
    document.head.appendChild(style);
  }
  // After the stylesheet, so it wins over the built-in admin (:root) and website (.theme-site) colours.
  style.textContent = `:root, .theme-site { ${vars} }`;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', scale['600']);
}

/** Startup: the colour remembered from the last visit, before anything is drawn. */
export function restoreBrandTheme() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) applyBrandTheme(saved);
  } catch {
    // No storage: the built-in colours until settings load.
  }
}
