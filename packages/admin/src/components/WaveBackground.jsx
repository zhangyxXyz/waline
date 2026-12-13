import React, { useEffect, useRef } from 'react';

const turn = Math.PI * 2;

// Offset successive rows along the same curve so the mesh folds back on itself.
const createRows = (width, height) => {
  const mesh = [];
  const spacing = Math.max(10, width / 220);
  const rows = Math.max(14, Math.min(34, Math.round(height / 17)));

  for (let row = 1; row < rows; row++) {
    const depth = (2 * row) / rows - 1;
    const dots = [];

    for (let left = -30; left < width + 30; left += spacing) {
      const angle = (left / width) * turn;
      const crest = Math.cos(angle + 0.35 + depth);
      const fold = Math.sin(2 * angle - 0.6 - depth * 1.2);
      const top = height * (0.57 - 0.23 * crest + 0.075 * fold + depth * 0.15);
      // Vary the phase across and through the ribbon so the folds travel along it.
      const phase = 1.7 * angle - 1.8 * depth;
      dots.push({ left: left + 32 * depth, top, sin: Math.sin(phase), cos: Math.cos(phase) });
    }
    mesh.push({ dots, opacity: 0.42 * (1 - depth ** 2), radius: 1 + 0.3 * depth });
  }
  return mesh;
};

const paint = (ctx, { rows, rect }, { posX, posY, strength }, time) => {
  const phase = (time / 9600) * turn;
  const sin = Math.sin(phase);
  const cos = Math.cos(phase);
  const amplitude = Math.min(28, rect.height * 0.05);
  ctx.clearRect(0, 0, rect.width, rect.height);
  // A slight tilt remains visible in the margins even over the content panel.
  const tilt = (posX / rect.width - 0.5) * 52;
  const lift = (posY / window.innerHeight - 0.5) * 28;

  for (const { dots, opacity, radius } of rows) {
    // Batch dots with the same opacity. Highlighted ones need individual fills.
    ctx.globalAlpha = opacity;
    ctx.beginPath();
    for (const dot of dots) {
      const x = dot.left + 7 * (dot.cos * cos + dot.sin * sin);
      const y =
        dot.top +
        amplitude * (dot.sin * cos - dot.cos * sin) +
        strength * (lift + tilt * (x / rect.width - 0.5));
      const dx = x - posX;
      const dy = y + rect.top - posY;
      const weight = strength && strength * Math.max(0, 1 - (dx * dx + dy * dy) / 170 ** 2) ** 3;
      if (weight > 0) {
        ctx.fill();
        ctx.globalAlpha = Math.min(1, opacity * (1 + 2.4 * weight));
        ctx.beginPath();
        ctx.arc(
          x + dx * weight * 0.55,
          y + (dy * 0.55 - 12) * weight,
          radius + weight * 1.35,
          0,
          turn,
        );
        ctx.fill();
        ctx.globalAlpha = opacity;
        ctx.beginPath();
      } else {
        ctx.moveTo(x + radius, y);
        ctx.arc(x, y, radius, 0, turn);
      }
    }
    ctx.fill();
  }
};

const animate = (canvas) => {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  let mesh;
  let frame = 0;
  let lastDraw = -Infinity;
  const pointer = { posX: 0, posY: 0, strength: 0 };
  let target = 0;
  let pointerX = 0;
  let pointerY = 0;

  const draw = (time) => {
    frame = requestAnimationFrame(draw);
    const moving =
      Math.abs(pointer.strength - target) > 0.005 ||
      Math.abs(pointerX - pointer.posX) + Math.abs(pointerY - pointer.posY) > 0.5;
    // Keep the travelling wave at 30 fps, with faster feedback during pointer movement.
    if (time - lastDraw < 1000 / (moving ? 60 : 30) - 1) return;
    lastDraw = time;
    pointer.strength += (target - pointer.strength) * 0.18;
    pointer.posX += (pointerX - pointer.posX) * 0.28;
    pointer.posY += (pointerY - pointer.posY) * 0.28;
    if (!moving) pointer.strength = target;
    paint(ctx, mesh, pointer, time);
  };

  const updateVisibility = () => {
    cancelAnimationFrame(frame);
    if (!document.hidden && mesh) frame = requestAnimationFrame(draw);
  };

  const resize = () => {
    const rect = canvas.getBoundingClientRect();
    const { width, height } = rect;
    if (!width || !height) {
      mesh = null;
      updateVisibility();
      return;
    }
    const scale = Math.min(window.devicePixelRatio, 2);
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
    ctx.scale(scale, scale);
    const colors = ctx.createLinearGradient(0, 0, width, 0);
    colors.addColorStop(0, '#478ff5');
    colors.addColorStop(0.54, '#6977ed');
    colors.addColorStop(1, '#9584f8');
    ctx.fillStyle = colors;
    mesh = { rows: createRows(width, height), rect };
    lastDraw = -Infinity;
    updateVisibility();
  };

  const move = (event) => {
    if (event.pointerType === 'touch') return;
    pointerX = event.clientX;
    pointerY = event.clientY;
    if (!pointer.strength) {
      pointer.posX = pointerX;
      pointer.posY = pointerY;
    }
    target = 1;
  };

  const leave = () => {
    target = 0;
  };

  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  document.addEventListener('visibilitychange', updateVisibility);
  window.addEventListener('pointermove', move, { passive: true });
  document.documentElement.addEventListener('pointerleave', leave);
  window.addEventListener('blur', leave);
  return () => {
    observer.disconnect();
    cancelAnimationFrame(frame);
    document.removeEventListener('visibilitychange', updateVisibility);
    window.removeEventListener('pointermove', move);
    document.documentElement.removeEventListener('pointerleave', leave);
    window.removeEventListener('blur', leave);
  };
};

export default function WaveBackground() {
  const canvas = useRef(null);
  useEffect(() => {
    const media = window.matchMedia(
      '(width > 720px) and (prefers-reduced-motion: no-preference) and (forced-colors: none)',
    );
    let stop;
    const update = () => {
      stop?.();
      stop = media.matches ? animate(canvas.current) : undefined;
    };
    update();
    media.addEventListener('change', update);
    return () => {
      media.removeEventListener('change', update);
      stop?.();
    };
  }, []);
  return <canvas ref={canvas} className="waline-waves" aria-hidden="true" />;
}
