// @vitest-environment jsdom

import React from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';

import WaveBackground from '../src/components/WaveBackground.jsx';

it('moves the wave without pointer input and stops drawing when hidden or motion is disabled', ({
  onTestFinished,
}) => {
  const root = createRoot(document.createElement('div'));
  onTestFinished(() => {
    root.unmount();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  const media = Object.assign(new EventTarget(), { matches: true });
  vi.stubGlobal('matchMedia', () => media);
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(resize) {
        this.observe = resize;
      }
      disconnect = vi.fn();
    },
  );
  const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(false);
  const pending = new Map();
  let id = 0;
  vi.stubGlobal('requestAnimationFrame', (draw) => {
    id += 1;
    pending.set(id, draw);
    return id;
  });
  vi.stubGlobal('cancelAnimationFrame', (frame) => pending.delete(frame));

  const points = [];
  vi.spyOn(HTMLCanvasElement.prototype, 'getBoundingClientRect').mockReturnValue({
    width: 1024,
    height: 480,
    top: 60,
  });
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
    scale: vi.fn(),
    createLinearGradient: () => ({ addColorStop: vi.fn() }),
    beginPath: vi.fn(),
    moveTo: vi.fn(),
    fill: vi.fn(),
    clearRect: () => {
      points.length = 0;
    },
    arc: (x, y) => points.push(y),
  });
  const tick = (time) => {
    expect(pending.size).toBe(1);
    const [draw] = pending.values();
    pending.clear();
    draw(time);
    // A rigid translation of the entire canvas would leave this distance unchanged.
    return points[10] - points[50];
  };

  flushSync(() => root.render(<WaveBackground />));
  const initial = tick(0);
  expect(tick(10)).toBe(initial);
  expect(tick(1000)).not.toBeCloseTo(initial);
  hidden.mockReturnValue(true);
  document.dispatchEvent(new Event('visibilitychange'));
  expect(pending.size).toBe(0);
  hidden.mockReturnValue(false);
  document.dispatchEvent(new Event('visibilitychange'));
  tick(2000);
  media.matches = false;
  media.dispatchEvent(new Event('change'));
  expect(pending.size).toBe(0);
});
