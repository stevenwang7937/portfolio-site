"use client";

import { useEffect, useRef } from "react";

type Props = {
  /** How long each trail dot lives, in ms. */
  life?: number;
  /** Max distance between trail dots, in px (gaps from fast moves are filled in). */
  spacing?: number;
  /** Dot colour as "r, g, b". Defaults to the loader's cool white. */
  rgb?: string;
};

/**
 * A fading trail of glowing dots behind the mouse, drawn on a fixed canvas that
 * ignores pointer events. Mouse only (touch leaves no trail) and off with
 * prefers-reduced-motion. Idle when the mouse is still: no animation frames run.
 */
export default function CursorTrail({ life = 520, spacing = 7, rgb = "219, 245, 255" }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    // one soft glow sprite, reused for every dot (much cheaper than shadowBlur)
    const SPRITE = 64;
    const sprite = document.createElement("canvas");
    sprite.width = sprite.height = SPRITE;
    const sctx = sprite.getContext("2d")!;
    const g = sctx.createRadialGradient(SPRITE / 2, SPRITE / 2, 0, SPRITE / 2, SPRITE / 2, SPRITE / 2);
    g.addColorStop(0, `rgba(${rgb}, 1)`);
    g.addColorStop(0.18, `rgba(${rgb}, 0.85)`);
    g.addColorStop(0.45, `rgba(${rgb}, 0.18)`);
    g.addColorStop(1, `rgba(${rgb}, 0)`);
    sctx.fillStyle = g;
    sctx.fillRect(0, 0, SPRITE, SPRITE);

    let dpr = 1;
    const resize = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(window.innerWidth * dpr);
      canvas.height = Math.round(window.innerHeight * dpr);
    };
    resize();
    window.addEventListener("resize", resize);

    type Dot = { x: number; y: number; t: number; jx: number; jy: number };
    const dots: Dot[] = [];
    let last: { x: number; y: number } | null = null;
    let raf = 0;

    const draw = () => {
      const now = performance.now();
      while (dots.length && now - dots[0].t > life) dots.shift();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.globalCompositeOperation = "lighter";
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      for (const d of dots) {
        const k = 1 - (now - d.t) / life; // 1 = fresh, 0 = gone
        const age = 1 - k;
        // dots drift slightly apart and shrink as they fade, like sparks left behind
        const x = d.x + d.jx * age * 10;
        const y = d.y + d.jy * age * 10 + age * 6;
        const size = 4 + 18 * k * k;
        ctx.globalAlpha = Math.pow(k, 1.6) * 0.9;
        ctx.drawImage(sprite, x - size / 2, y - size / 2, size, size);
      }
      ctx.globalAlpha = 1;
      raf = dots.length ? requestAnimationFrame(draw) : 0;
    };

    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      const now = performance.now();
      const p = { x: e.clientX, y: e.clientY };
      // fill the gap from a fast move with evenly spaced dots
      const from = last ?? p;
      const dist = Math.hypot(p.x - from.x, p.y - from.y);
      const steps = Math.max(1, Math.ceil(dist / spacing));
      for (let i = 1; i <= steps; i++) {
        const f = i / steps;
        dots.push({
          x: from.x + (p.x - from.x) * f,
          y: from.y + (p.y - from.y) * f,
          t: now - (1 - f) * 16, // spread over the last frame so the tail tapers smoothly
          jx: Math.random() * 2 - 1,
          jy: Math.random() * 2 - 1,
        });
      }
      if (dots.length > 400) dots.splice(0, dots.length - 400);
      last = p;
      if (!raf) raf = requestAnimationFrame(draw);
    };
    const onLeave = () => {
      last = null;
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    document.documentElement.addEventListener("pointerleave", onLeave);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
      window.removeEventListener("pointermove", onMove);
      document.documentElement.removeEventListener("pointerleave", onLeave);
    };
  }, [life, spacing, rgb]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      style={{ position: "absolute", inset: 0, width: "100%", height: "100%", pointerEvents: "none" }}
    />
  );
}
