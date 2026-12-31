/** Logical positions include whitespace bars, so a gap keeps its time on the axis. */
export interface ChartWindow { from: number; to: number }

/** A readable candle width on initial load, with breathing room after the latest trade. */
export function recentWindow(count: number, width: number): ChartWindow {
  const visible = Math.max(24, Math.min(120, Math.floor(width / 8)));
  return { from: Math.max(0, count - visible), to: count + 3 };
}

/** Keep the right edge of a panned view in place. Zooming out stops at the full history. */
export function zoomWindow(range: ChartWindow, count: number, direction: 'in' | 'out'): ChartWindow {
  const all = count + 3;
  const span = range.to - range.from;
  const next = direction === 'in' ? Math.max(Math.min(8, span), span / 1.5) : Math.min(all, span * 1.5);
  const to = Math.max(next, Math.min(all, range.to));
  return { from: to - next, to };
}
