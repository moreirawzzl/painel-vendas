'use client';

import { useEffect, useRef } from 'react';

type Flake = { x: number; y: number; radius: number; speed: number; sway: number; phase: number; alpha: number };

export function SnowCanvas({ intensity = 0.65 }: { intensity?: number }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext('2d', { alpha: true });
    if (!canvas || !context) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    if (reduced.matches) return;

    let frame = 0;
    let width = 0;
    let height = 0;
    let last = 0;
    const mobile = window.matchMedia('(max-width: 640px)');
    const count = Math.round((mobile.matches ? 34 : 92) * Math.max(0, Math.min(1, intensity)));
    const flakes: Flake[] = Array.from({ length: count }, (_, index) => ({
      x: Math.random(), y: Math.random(), radius: 0.7 + Math.random() * (index % 3 === 0 ? 2.1 : 1.2),
      speed: 0.012 + Math.random() * 0.045, sway: 0.004 + Math.random() * 0.012,
      phase: Math.random() * Math.PI * 2, alpha: 0.18 + Math.random() * 0.58,
    }));

    const resize = () => {
      const ratio = Math.min(window.devicePixelRatio || 1, 1.75);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
    };

    const draw = (time: number) => {
      frame = requestAnimationFrame(draw);
      if (document.hidden || time - last < 32) return;
      const delta = Math.min(48, time - (last || time));
      last = time;
      context.clearRect(0, 0, width, height);
      for (let index = 0; index < flakes.length; index += 1) {
        const flake = flakes[index];
        const depth = index % 3;
        flake.phase += delta * 0.0003;
        flake.y += flake.speed * delta * 0.025 * (1 + depth * 0.5);
        flake.x += Math.sin(flake.phase) * flake.sway * delta * 0.012 + 0.000018 * delta;
        if (flake.y > 1.02) { flake.y = -0.02; flake.x = Math.random(); }
        if (flake.x > 1.02) flake.x = -0.02;
        if (flake.x < -0.02) flake.x = 1.02;
        context.beginPath();
        context.fillStyle = `rgba(244,247,251,${flake.alpha * (depth === 0 ? 0.62 : 1)})`;
        context.arc(flake.x * width, flake.y * height, flake.radius, 0, Math.PI * 2);
        context.fill();
      }
    };

    resize();
    window.addEventListener('resize', resize, { passive: true });
    frame = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('resize', resize);
    };
  }, [intensity]);

  return <canvas ref={canvasRef} aria-hidden="true" className="snow-canvas" />;
}
