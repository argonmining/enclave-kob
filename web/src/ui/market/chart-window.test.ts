import { describe, expect, it } from 'vitest';
import { recentWindow, zoomWindow } from './chart-window';

describe('candle viewport', () => {
  it('uses the available plot width and always includes the newest candle', () => {
    expect(recentWindow(500, 240)).toEqual({ from: 470, to: 503 });
    expect(recentWindow(500, 720)).toEqual({ from: 410, to: 503 });
    expect(recentWindow(1, 1600)).toEqual({ from: 0, to: 4 });
  });

  it('keeps a historical view anchored when zooming and limits empty space', () => {
    const range = { from: 60, to: 120 };
    const closer = zoomWindow(range, 240, 'in');
    expect(closer).toEqual({ from: 80, to: 120 });
    expect(zoomWindow(closer, 240, 'out')).toEqual(range);
    expect(zoomWindow({ from: 0, to: 200 }, 240, 'out')).toEqual({ from: 0, to: 243 });
    expect(zoomWindow({ from: 0, to: 4 }, 1, 'in')).toEqual({ from: 0, to: 4 });
  });
});
