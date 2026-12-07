/**
 * Chart tokens. One series per chart, so one hue: a teal from the brand's family, saturated
 * enough to read as a colour (validated with the dataviz palette checks against white: lightness
 * band, chroma floor, 3:1 contrast). The brand teal itself is too grey for data marks.
 */
export const CHART_COLOR = '#00879e';
/** Hovered / focused mark: a lighter step of the same hue. */
export const CHART_COLOR_ACTIVE = '#33a5b8';
/** Hairline gridlines and axes (one step off the white surface). */
export const GRID_COLOR = '#e2e8f0';

const compact = new Intl.NumberFormat('en-IN', { notation: 'compact', maximumFractionDigits: 1 });
const whole = new Intl.NumberFormat('en-IN');

/** Axis ticks: in full under 10,000, compact above (10K, 1.2L). */
export const formatTick = (value: number, currency: boolean) =>
  `${currency ? '₹' : ''}${value >= 10_000 ? compact.format(value) : whole.format(value)}`;

/** About four clean ticks from 0 to just above `max`. */
export function niceTicks(max: number, count = 4): number[] {
  if (max <= 0) return [0, 1];
  const raw = max / count;
  const magnitude = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * magnitude).find((s) => s >= raw) ?? raw;
  const ticks: number[] = [];
  for (let v = 0; v < max + step; v += step) ticks.push(Math.round(v));
  return ticks;
}
