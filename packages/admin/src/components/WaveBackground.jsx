import React, { useEffect, useRef } from 'react';

const turn = Math.PI * 2;

// Offset successive rows along the same curve so the mesh folds back on itself.
const createDots = (width, height) => {
  const dots = [];
  const spacing = Math.max(10, width / 220);
  const rows = Math.max(14, Math.min(34, Math.round(height / 17)));

  for (let row = 1; row < rows; row++) {
    const depth = (2 * row) / rows - 1;
    const opacity = 0.42 * (1 - depth ** 2);

    for (let left = -30; left < width + 30; left += spacing) {
      const angle = (left / width) * turn;
      const crest = Math.cos(angle + 0.35 + depth);
      const fold = Math.sin(2 * angle - 0.6 - depth * 1.2);
      const top = height * (0.57 - 0.23 * crest + 0.075 * fold + depth * 0.15);
      dots.push({ left: left + 32 * depth, top, opacity, radius: 1 + 0.3 * depth });
    }
  }
  return dots;
};

const animate = (canvas) => {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  let dots = [];
  let frame = 0;
  let strength = 0;
  let target = 0;
  let pointerX = 0;
  let pointerY = 0;
  let posX = 0;
  let posY = 0;

  // CSS handles the slow drift. Redraw only on input and while the ripple settles.
  const draw = () => {
    strength += (target - strength) * 0.18;
    posX += (pointerX - posX) * 0.28;
    posY += (pointerY - posY) * 0.28;
    const settling =
      Math.abs(strength - target) > 0.005 ||
      Math.abs(pointerX - posX) + Math.abs(pointerY - posY) > 0.5;
    if (!settling) strength = target;
    const rect = canvas.getBoundingClientRect();
    ctx.clearRect(0, 0, rect.width, rect.height);
    // A slight tilt remains visible in the margins even over the content panel.
    const tilt = (posX / rect.width - 0.5) * 52;
    const lift = (posY / window.innerHeight - 0.5) * 28;

    for (const dot of dots) {
      const top = dot.top + strength * (lift + tilt * (dot.left / rect.width - 0.5));
      const dx = dot.left - posX;
      const dy = top + rect.top - posY;
      const weight = strength * Math.max(0, 1 - (dx * dx + dy * dy) / 170 ** 2) ** 3;
      ctx.globalAlpha = Math.min(1, dot.opacity * (1 + 2.4 * weight));
      ctx.beginPath();
      ctx.arc(
        dot.left + dx * weight * 0.55,
        top + dy * weight * 0.55 - weight * 12,
        dot.radius + weight * 1.35,
        0,
        turn,
      );
      ctx.fill();
    }
    frame = settling ? requestAnimationFrame(draw) : 0;
  };

  const schedule = () => {
    if (!frame) frame = requestAnimationFrame(draw);
  };

  const resize = () => {
    const { clientWidth: width, clientHeight: height } = canvas;
    if (!width || !height) return;
    const scale = Math.min(window.devicePixelRatio, 2);
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
    ctx.scale(scale, scale);
    const colors = ctx.createLinearGradient(0, 0, width, 0);
    colors.addColorStop(0, '#478ff5');
    colors.addColorStop(0.54, '#6977ed');
    colors.addColorStop(1, '#9584f8');
    ctx.fillStyle = colors;
    dots = createDots(width, height);
    schedule();
  };

  const move = (event) => {
    if (event.pointerType === 'touch') return;
    pointerX = event.clientX;
    pointerY = event.clientY;
    if (!strength) {
      posX = pointerX;
      posY = pointerY;
    }
    target = 1;
    schedule();
  };

  const leave = () => {
    target = 0;
    schedule();
  };

  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  window.addEventListener('pointermove', move, { passive: true });
  document.documentElement.addEventListener('pointerleave', leave);
  window.addEventListener('blur', leave);
  return () => {
    observer.disconnect();
    cancelAnimationFrame(frame);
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
