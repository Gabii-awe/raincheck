"use client";

import { useEffect, useRef } from "react";

// Falling rain behind the hero. `intensity` 0..1 sets how many drops fall, so
// the sky can mirror the forecast. Pauses off-screen; static for reduced motion.
export default function RainCanvas({ intensity = 0.5 }) {
  const ref = useRef(null);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas.getContext("2d");
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let w = 0;
    let h = 0;
    let drops = [];
    let raf = 0;
    let visible = true;

    const count = () => Math.round(40 + intensity * 260 * Math.min(1, w / 1200));

    function spawn(randomY) {
      const z = Math.random(); // depth: 0 far, 1 near
      return {
        x: Math.random() * (w + 200) - 100,
        y: randomY ? Math.random() * h : -20 - Math.random() * h * 0.3,
        len: 8 + z * 22,
        speed: 4 + z * 10,
        alpha: 0.08 + z * 0.32,
        width: 0.6 + z * 1.1,
      };
    }

    function resize() {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = canvas.clientWidth;
      h = canvas.clientHeight;
      canvas.width = w * dpr;
      canvas.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      drops = Array.from({ length: count() }, () => spawn(true));
    }

    const wind = 0.18;
    function frame() {
      ctx.clearRect(0, 0, w, h);
      for (const d of drops) {
        ctx.strokeStyle = `rgba(150, 205, 255, ${d.alpha})`;
        ctx.lineWidth = d.width;
        ctx.beginPath();
        ctx.moveTo(d.x, d.y);
        ctx.lineTo(d.x - d.len * wind, d.y + d.len);
        ctx.stroke();
        if (!reduce) {
          d.y += d.speed;
          d.x -= d.speed * wind;
          if (d.y > h + 20) Object.assign(d, spawn(false));
        }
      }
      if (!reduce && visible) raf = requestAnimationFrame(frame);
    }

    resize();
    frame();
    const ro = new ResizeObserver(() => {
      resize();
      if (reduce) frame();
    });
    ro.observe(canvas);
    const io = new IntersectionObserver(([e]) => {
      visible = e.isIntersecting;
      cancelAnimationFrame(raf);
      if (visible && !reduce) raf = requestAnimationFrame(frame);
    });
    io.observe(canvas);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
    };
  }, [intensity]);

  return <canvas ref={ref} className="rain" aria-hidden="true" />;
}
