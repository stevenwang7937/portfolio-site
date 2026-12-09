"use client";

import { useEffect, useRef } from "react";

/**
 * FallingLights
 *
 * An endless free-fall through a 3D lattice of single flashing light points and thin frames.
 * Because the lattice is regular, rows of lights line up toward vanishing
 * points and form starburst / geometric halos. Moving the cursor turns
 * the camera, so different lattice directions (and patterns) appear.
 *
 * The lattice is "infinite": every point is wrapped around the camera in the
 * vertex shader, so a fixed number of points is ever drawn.
 *
 * three.js is loaded with a dynamic import so it is not part of every page's
 * first-load bundle.
 */

export type FallingLightsProps = {
  className?: string;
  style?: React.CSSProperties;
  /** Fall speed in lattice cells per second. */
  speed?: number;
  /** Cells per side of the wrapped lattice cube (detail vs. GPU cost). */
  cells?: number;
  /** Follow the cursor / touch to rotate the point of view. */
  interactive?: boolean;
  /** Called once the first frame has been drawn. */
  onReady?: () => void;
};

const SPACING = 4; // world units between lamps

const POINT_VERT = /* glsl */ `
  uniform vec3 uCam;
  uniform float uL;
  uniform float uSize;
  uniform float uPixelRatio;
  uniform float uTime;
  uniform float uIntro;
  attribute float aSeed;
  attribute float aScale;
  varying float vAlpha;

  void main() {
    // Wrap the point into the cube of side uL centred on the camera.
    vec3 p = mod(position - uCam + 0.5 * uL, uL) - 0.5 * uL + uCam;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    float d = length(mv.xyz);
    float far = 0.5 * uL;
    float fade = 1.0 - smoothstep(far * 0.45, far * 0.98, d);

    // gentle shimmer for every light, plus an occasional bright flash on some of them
    float twinkle = 0.7 + 0.3 * sin(uTime * (0.6 + aSeed * 2.5) + aSeed * 61.0);
    float flash = pow(max(sin(uTime * (0.35 + fract(aSeed * 13.7) * 0.9) + aSeed * 97.0), 0.0), 24.0);
    twinkle += flash * 2.2 * step(0.5, fract(aSeed * 7.3));
    float lamp = step(0.82, aSeed);            // ~18% are brighter "lamps"
    float bright = mix(0.55, 1.35, lamp) * aScale;

    float size = uSize * bright / max(-mv.z, 0.001);
    float alpha = fade * twinkle * uIntro;
    // Keep tiny far points from shimmering: give them a minimum size and dim them instead.
    float minSize = 1.6 * uPixelRatio;
    alpha *= mix(0.5, 1.0, clamp(size / minSize, 0.0, 1.0));
    gl_PointSize = clamp(size, minSize, 48.0 * uPixelRatio);

    vAlpha = alpha * mix(0.75, 1.0, lamp);
    gl_Position = projectionMatrix * mv;
  }
`;

const POINT_FRAG = /* glsl */ `
  uniform vec3 uColor;
  varying float vAlpha;
  void main() {
    vec2 c = gl_PointCoord - 0.5;
    float r = length(c) * 2.0;
    if (r > 1.0) discard;
    float core = exp(-r * r * 9.0);            // hot centre
    float halo = (1.0 - r) * 0.3;             // soft glow
    gl_FragColor = vec4(uColor, (core + halo) * vAlpha);
  }
`;

const LINE_VERT = /* glsl */ `
  uniform vec3 uCam;
  uniform float uL;
  uniform float uIntro;
  attribute vec3 aCell;
  attribute float aWeight;
  varying float vAlpha;

  void main() {
    vec3 cell = mod(aCell - uCam + 0.5 * uL, uL) - 0.5 * uL + uCam;
    vec3 p = cell + position;                  // position = offset along the edge
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    float d = length(mv.xyz);
    float far = 0.5 * uL;
    float fade = (1.0 - smoothstep(far * 0.2, far * 0.9, d)) * smoothstep(1.0, 9.0, d);
    vAlpha = fade * aWeight * uIntro;
    gl_Position = projectionMatrix * mv;
  }
`;

const LINE_FRAG = /* glsl */ `
  uniform vec3 uColor;
  varying float vAlpha;
  void main() {
    gl_FragColor = vec4(uColor, vAlpha);
  }
`;

export default function FallingLights({
  className,
  style,
  speed = 2.2,
  cells,
  interactive = true,
  onReady,
}: FallingLightsProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const onReadyRef = useRef(onReady);
  onReadyRef.current = onReady;

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    let disposed = false;
    let cleanup: (() => void) | undefined;

    import("three").then((THREE) => {
      if (disposed || !host) return;

      // ---------- setup ----------
      const small = Math.min(window.innerWidth, window.innerHeight) < 700;
      const N = cells ?? (small ? 20 : 26);
      const L = N * SPACING;
      const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

      let renderer: InstanceType<typeof THREE.WebGLRenderer>;
      try {
        renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: "high-performance" });
      } catch {
        return; // no WebGL: the parent's plain background stays visible
      }
      const pixelRatio = Math.min(window.devicePixelRatio || 1, 1.75);
      renderer.setPixelRatio(pixelRatio);
      renderer.setClearColor(0x0a1113, 1);
      renderer.domElement.style.display = "block";
      renderer.domElement.style.width = "100%";
      renderer.domElement.style.height = "100%";
      host.appendChild(renderer.domElement);

      const scene = new THREE.Scene();
      const camera = new THREE.PerspectiveCamera(78, 1, 0.1, L);
      camera.rotation.order = "YXZ";

      // Soft vignette / haze backdrop (screen-space quad behind everything).
      const haze = new THREE.Mesh(
        new THREE.PlaneGeometry(2, 2),
        new THREE.ShaderMaterial({
          depthWrite: false,
          depthTest: false,
          uniforms: { uIntro: { value: 0 } },
          vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
          fragmentShader: `
            uniform float uIntro;
            varying vec2 vUv;
            void main(){
              vec2 c = vUv - 0.5;
              float v = 1.0 - smoothstep(0.1, 0.85, length(c));
              vec3 deep = vec3(0.025, 0.04, 0.045);
              vec3 mist = vec3(0.16, 0.23, 0.24);
              gl_FragColor = vec4(mix(deep, mist, (0.25 + v * 0.6) * uIntro), 1.0);
            }`,
        }),
      );
      haze.frustumCulled = false;
      haze.renderOrder = -1;
      scene.add(haze);

      // ---------- lamps (points) ----------
      // Lattice vertices + body centres (two interleaved grids give richer starbursts).
      const count = N * N * N * 3;
      const pos = new Float32Array(count * 3);
      const seed = new Float32Array(count);
      const scale = new Float32Array(count);
      let i = 0;
      for (let x = 0; x < N; x++)
        for (let y = 0; y < N; y++)
          for (let z = 0; z < N; z++) {
            pos.set([x * SPACING, y * SPACING, z * SPACING], i * 3);
            seed[i] = Math.random();
            scale[i] = 1;
            i++;
            pos.set([(x + 0.5) * SPACING, (y + 0.5) * SPACING, (z + 0.5) * SPACING], i * 3);
            seed[i] = Math.random() * 0.8; // body centres are never the bright lamps
            scale[i] = 0.55;
            i++;
            // fine "dust" of tiny lights scattered through each cell
            pos.set(
              [(x + Math.random()) * SPACING, (y + Math.random()) * SPACING, (z + Math.random()) * SPACING],
              i * 3,
            );
            seed[i] = Math.random() * 0.8;
            scale[i] = 0.32;
            i++;
          }
      const pointGeo = new THREE.BufferGeometry();
      pointGeo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
      pointGeo.setAttribute("aSeed", new THREE.BufferAttribute(seed, 1));
      pointGeo.setAttribute("aScale", new THREE.BufferAttribute(scale, 1));

      const camPos = new THREE.Vector3(L * 0.5 + SPACING * 0.31, 0, L * 0.5 + SPACING * 0.27);
      const pointMat = new THREE.ShaderMaterial({
        vertexShader: POINT_VERT,
        fragmentShader: POINT_FRAG,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        uniforms: {
          uCam: { value: camPos },
          uL: { value: L },
          uSize: { value: 11 },
          uPixelRatio: { value: pixelRatio },
          uTime: { value: 0 },
          uIntro: { value: 0 },
          uColor: { value: new THREE.Color(0.86, 0.96, 1.0) },
        },
      });
      const points = new THREE.Points(pointGeo, pointMat);
      points.frustumCulled = false;
      scene.add(points);

      // ---------- frames (lines) ----------
      // Axis edges at every cell, plus face diagonals on a sparser grid —
      // these converge into the radial "spokes" of each starburst.
      const dirs: [number[], number, number][] = [
        // [direction, weight, every-nth-cell]
        [[1, 0, 0], 0.13, 1],
        [[0, 1, 0], 0.1, 1],
        [[0, 0, 1], 0.13, 1],
        [[1, 1, 0], 0.06, 2],
        [[0, 1, 1], 0.06, 2],
        [[1, 0, 1], 0.05, 2],
        [[1, 0, -1], 0.05, 2],
        [[1, -1, 0], 0.06, 2],
        [[0, 1, -1], 0.06, 2],
        [[1, 1, 1], 0.045, 2],
        [[1, 1, -1], 0.045, 2],
        [[-1, 1, 1], 0.045, 2],
        [[1, -1, 1], 0.045, 2],
      ];
      const segs: number[] = [];
      const cellsAttr: number[] = [];
      const weights: number[] = [];
      for (const [d, w, every] of dirs)
        for (let x = 0; x < N; x += every)
          for (let y = 0; y < N; y += every)
            for (let z = 0; z < N; z += every) {
              const c = [x * SPACING, y * SPACING, z * SPACING];
              const len = SPACING * every;
              segs.push(0, 0, 0, d[0] * len, d[1] * len, d[2] * len);
              cellsAttr.push(...c, ...c);
              weights.push(w, w);
            }
      const lineGeo = new THREE.BufferGeometry();
      lineGeo.setAttribute("position", new THREE.Float32BufferAttribute(segs, 3));
      lineGeo.setAttribute("aCell", new THREE.Float32BufferAttribute(cellsAttr, 3));
      lineGeo.setAttribute("aWeight", new THREE.Float32BufferAttribute(weights, 1));
      const lineMat = new THREE.ShaderMaterial({
        vertexShader: LINE_VERT,
        fragmentShader: LINE_FRAG,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        uniforms: {
          uCam: { value: camPos },
          uL: { value: L },
          uIntro: { value: 0 },
          uColor: { value: new THREE.Color(0.42, 0.62, 0.62) },
        },
      });
      const lines = new THREE.LineSegments(lineGeo, lineMat);
      lines.frustumCulled = false;
      scene.add(lines);

      // ---------- input ----------
      // Pointer position (-1..1) maps to look direction; default is looking down the shaft.
      const target = { x: 0.18, y: 0.25 };
      let hasPointer = false;
      const onMove = (e: PointerEvent) => {
        hasPointer = true;
        target.x = (e.clientX / window.innerWidth) * 2 - 1;
        target.y = (e.clientY / window.innerHeight) * 2 - 1;
      };
      if (interactive) window.addEventListener("pointermove", onMove, { passive: true });

      // ---------- resize ----------
      const resize = () => {
        const w = host.clientWidth || window.innerWidth;
        const h = host.clientHeight || window.innerHeight;
        renderer.setSize(w, h, false);
        // point size is relative to the drawing-buffer height so it looks the same at any resolution
        pointMat.uniforms.uSize.value = h * pixelRatio * 0.085;
        camera.aspect = w / h;
        camera.fov = w / h < 0.8 ? 92 : 78; // wider on portrait phones
        camera.updateProjectionMatrix();
      };
      const ro = new ResizeObserver(resize);
      ro.observe(host);
      resize();

      // ---------- loop ----------
      const timer = new THREE.Timer();
      timer.connect(document);
      let yaw = 0;
      let pitch = -1.15;
      let raf = 0;
      let readySent = false;
      const fallSpeed = (reduceMotion ? 0.35 : 1) * speed * SPACING;

      const frame = () => {
        raf = requestAnimationFrame(frame);
        timer.update();
        const dt = Math.min(timer.getDelta(), 0.05);
        const t = timer.getElapsed();

        // ease in the fall and the scene brightness
        const intro = Math.min(t / 1.2, 1);
        const easedIntro = intro * intro * (3 - 2 * intro);
        camPos.y -= fallSpeed * dt * (0.25 + 0.75 * easedIntro);
        camera.position.copy(camPos);

        // idle drift so the patterns keep evolving without input
        const driftX = hasPointer ? 0 : Math.sin(t * 0.13) * 0.35;
        const driftY = hasPointer ? 0 : Math.sin(t * 0.09 + 1.3) * 0.25;
        const tYaw = -(target.x + driftX) * Math.PI * 0.75 + t * 0.04;
        const tPitch = THREE.MathUtils.clamp(-1.15 - (target.y + driftY) * 1.1, -Math.PI / 2 + 0.02, 0.9);
        const k = 1 - Math.exp(-dt * 3.5);
        yaw += (tYaw - yaw) * k;
        pitch += (tPitch - pitch) * k;
        camera.rotation.set(pitch, yaw, Math.sin(t * 0.21) * 0.06);

        pointMat.uniforms.uTime.value = t;
        pointMat.uniforms.uIntro.value = easedIntro;
        lineMat.uniforms.uIntro.value = easedIntro;
        (haze.material as InstanceType<typeof THREE.ShaderMaterial>).uniforms.uIntro.value = easedIntro;

        renderer.render(scene, camera);
        if (!readySent) {
          readySent = true;
          onReadyRef.current?.();
        }
      };

      const onVisibility = () => {
        if (document.hidden) {
          cancelAnimationFrame(raf);
        } else {
          raf = requestAnimationFrame(frame);
        }
      };
      document.addEventListener("visibilitychange", onVisibility);
      raf = requestAnimationFrame(frame);

      cleanup = () => {
        cancelAnimationFrame(raf);
        document.removeEventListener("visibilitychange", onVisibility);
        window.removeEventListener("pointermove", onMove);
        ro.disconnect();
        timer.dispose();
        pointGeo.dispose();
        pointMat.dispose();
        lineGeo.dispose();
        lineMat.dispose();
        haze.geometry.dispose();
        (haze.material as InstanceType<typeof THREE.ShaderMaterial>).dispose();
        renderer.dispose();
        renderer.forceContextLoss();
        renderer.domElement.remove();
      };
    });

    return () => {
      disposed = true;
      cleanup?.();
    };
  }, [speed, cells, interactive]);

  return <div ref={hostRef} className={className} style={{ width: "100%", height: "100%", ...style }} />;
}
