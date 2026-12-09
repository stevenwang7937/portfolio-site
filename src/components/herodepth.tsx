"use client";

import { useEffect, useRef } from "react";
import * as THREE from "three";

/**
 * HeroDepth
 *
 * Turns a flat photo into a "3D" image that shifts with the cursor.
 * A depth map (white = near, black = far, made offline with Depth Anything V2)
 * tells the shader how far each pixel should move: near things move against
 * the cursor more than far things, so the scene seems to have volume.
 *
 * The CSS background stays underneath as the fallback: if WebGL is missing
 * or the textures fail, the hero looks exactly as before.
 */

type HeroDepthProps = {
  image: string;
  depth: string;
  /** Largest shift, as a fraction of the image width. */
  strength?: number;
  /** Depth (0..1) that stays still; nearer moves one way, farther the other. */
  focus?: number;
  className?: string;
};

const vertex = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

const fragment = /* glsl */ `
  precision highp float;
  uniform sampler2D uImage;
  uniform sampler2D uDepth;
  uniform vec2 uMouse;      // -1..1, smoothed
  uniform vec2 uCoverScale; // maps screen uv to "background-size: cover" uv
  uniform float uStrength;
  uniform float uFocus;
  varying vec2 vUv;

  void main() {
    // cover fit, slightly zoomed so shifted edges never show
    vec2 uv = (vUv - 0.5) * uCoverScale / 1.06 + 0.5;

    // a few refinement steps: find the source pixel whose own depth
    // lands it here (reduces smearing at depth edges)
    vec2 offset = vec2(0.0);
    for (int i = 0; i < 4; i++) {
      float d = texture2D(uDepth, uv - offset).r;
      offset = uMouse * (d - uFocus) * uStrength;
    }
    gl_FragColor = texture2D(uImage, uv - offset);
  }
`;

export default function HeroDepth({
  image,
  depth,
  strength = 0.04,
  focus = 0.35,
  className,
}: HeroDepthProps) {
  const holder = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = holder.current;
    if (!el) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: false, alpha: true });
    } catch {
      return; // no WebGL: keep the CSS background
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    const canvas = renderer.domElement;
    canvas.style.cssText =
      "position:absolute;inset:0;width:100%;height:100%;opacity:0;transition:opacity 600ms ease";
    el.appendChild(canvas);

    const scene = new THREE.Scene();
    const camera = new THREE.Camera();
    const uniforms = {
      uImage: { value: null as THREE.Texture | null },
      uDepth: { value: null as THREE.Texture | null },
      uMouse: { value: new THREE.Vector2() },
      uCoverScale: { value: new THREE.Vector2(1, 1) },
      uStrength: { value: strength },
      uFocus: { value: focus },
    };
    const material = new THREE.ShaderMaterial({
      uniforms,
      vertexShader: vertex,
      fragmentShader: fragment,
    });
    const geometry = new THREE.PlaneGeometry(2, 2);
    scene.add(new THREE.Mesh(geometry, material));

    let imageAspect = 1;
    const resize = () => {
      const w = el.clientWidth;
      const h = el.clientHeight;
      renderer.setSize(w, h, false);
      const viewAspect = w / h;
      // background-size: cover
      uniforms.uCoverScale.value.set(
        viewAspect < imageAspect ? viewAspect / imageAspect : 1,
        viewAspect < imageAspect ? 1 : imageAspect / viewAspect,
      );
    };

    const loader = new THREE.TextureLoader();
    const load = (src: string) =>
      new Promise<THREE.Texture>((resolve, reject) => loader.load(src, resolve, undefined, reject));

    const target = new THREE.Vector2();
    let lastMove = -Infinity;
    const onPointer = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      target.set(
        ((e.clientX - r.left) / r.width) * 2 - 1,
        -(((e.clientY - r.top) / r.height) * 2 - 1),
      );
      target.clampScalar(-1, 1);
      lastMove = performance.now();
    };

    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let raf = 0;
    let visible = true;
    const io = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
    });
    io.observe(el);

    const tick = (t: number) => {
      raf = requestAnimationFrame(tick);
      if (!visible) return;
      // no cursor (touch, or idle a while): slow drift so the depth still reads
      if (t - lastMove > 3000) {
        const s = t / 1000;
        target.set(Math.sin(s * 0.35) * 0.5, Math.cos(s * 0.27) * 0.3);
      }
      uniforms.uMouse.value.lerp(target, 0.06);
      renderer.render(scene, camera);
    };

    let disposed = false;
    Promise.all([load(image), load(depth)])
      .then(([img, dep]) => {
        if (disposed) return;
        img.minFilter = dep.minFilter = THREE.LinearFilter;
        img.wrapS = img.wrapT = dep.wrapS = dep.wrapT = THREE.ClampToEdgeWrapping;
        uniforms.uImage.value = img;
        uniforms.uDepth.value = dep;
        const src = img.image as { width: number; height: number };
        imageAspect = src.width / src.height;
        resize();
        if (reduceMotion) {
          renderer.render(scene, camera);
        } else {
          window.addEventListener("pointermove", onPointer, { passive: true });
          raf = requestAnimationFrame(tick);
        }
        canvas.style.opacity = "1";
      })
      .catch(() => canvas.remove());

    const ro = new ResizeObserver(resize);
    ro.observe(el);

    return () => {
      disposed = true;
      cancelAnimationFrame(raf);
      window.removeEventListener("pointermove", onPointer);
      ro.disconnect();
      io.disconnect();
      uniforms.uImage.value?.dispose();
      uniforms.uDepth.value?.dispose();
      geometry.dispose();
      material.dispose();
      renderer.dispose();
      canvas.remove();
    };
  }, [image, depth, strength, focus]);

  return <div ref={holder} className={className} aria-hidden="true" />;
}
