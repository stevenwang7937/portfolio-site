"use client";

import { useEffect, useRef } from "react";
import * as THREE from "three";

/**
 * FallingLights
 *
 * An endless free-fall through a 3D lattice of single flashing light points.
 * Because the lattice is regular, rows of lights line up toward vanishing
 * points and form starburst / geometric halos.
 *
 * interactive (default): the cursor turns the camera, so different lattice
 * directions (and patterns) appear, and lights near the cursor glow brighter.
 * interactive={false}: fixed view angle; with lookAround > 0 the view leans
 * gently toward the cursor (used by the loading screen).
 *
 * The lattice is "infinite": every point is wrapped around the camera in the
 * vertex shader, so a fixed number of points is ever drawn.
 *
 * three.js is imported statically on purpose: the loading screen uses this
 * component, so it must arrive with the page's first scripts. (Loaded lazily,
 * it queued behind large images and appeared only after loading was over.)
 */

export type FallingLightsProps = {
  className?: string;
  style?: React.CSSProperties;
  /** Fall speed in lattice cells per second. */
  speed?: number;
  /** Cells per side of the wrapped lattice cube (detail vs. GPU cost). */
  cells?: number;
  /** Follow the cursor / touch to rotate the point of view and light up nearby points. */
  interactive?: boolean;
  /** When not interactive: how far (radians) the view may lean toward the cursor. 0 = fixed. */
  lookAround?: number;
  /** Seconds for the scene to fade in. */
  introSeconds?: number;
  /** Set true while the screen is leaving: the fall accelerates into a warp. */
  exiting?: boolean;
  /** Called once the first frame has been drawn. */
  onReady?: () => void;
};

const SPACING = 4; // world units between lights

const POINT_VERT = /* glsl */ `
  uniform vec3 uCam;
  uniform float uL;
  uniform float uSize;
  uniform float uPixelRatio;
  uniform float uTime;
  uniform float uIntro;
  uniform vec2 uMouse;       // cursor in normalised device coords (-1..1)
  uniform float uMouseOn;    // 0..1, fades out when the cursor leaves
  uniform float uAspect;
  uniform vec2 uVanish;      // screen point the fall heads toward (NDC)
  uniform float uWarp;       // 0..1 exit warp amount
  attribute float aSeed;
  attribute float aScale;
  varying float vAlpha;
  varying vec2 vDir;
  varying float vStretch;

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

    vec4 clip = projectionMatrix * mv;

    // Lights near the cursor (in screen space) glow brighter and a little larger.
    vec2 ndc = clip.xy / max(clip.w, 0.0001);
    vec2 delta = (ndc - uMouse) * vec2(uAspect, 1.0);
    float glow = exp(-dot(delta, delta) / 0.09) * uMouseOn * step(0.0, clip.w);
    alpha *= 1.0 + glow * 2.6;
    gl_PointSize *= 1.0 + glow * 0.8;

    // Warp streaks: stretch each light along its direction of travel on screen
    // (radially from the vanishing point); nearer lights streak more.
    float stretch = uWarp * clamp(16.0 / max(-mv.z, 0.5), 0.0, 8.0);
    vec2 radial = (ndc - uVanish) * vec2(uAspect, 1.0);
    vDir = length(radial) > 1e-4 ? normalize(radial) : vec2(1.0, 0.0);
    vDir.y = -vDir.y;                          // gl_PointCoord's y axis points down
    vStretch = stretch;
    gl_PointSize = min(gl_PointSize * (1.0 + stretch), 128.0 * uPixelRatio);
    alpha *= 1.0 + stretch * 0.35;

    vAlpha = alpha * mix(0.75, 1.0, lamp);
    gl_Position = clip;
  }
`;

const POINT_FRAG = /* glsl */ `
  uniform vec3 uColor;
  varying float vAlpha;
  varying vec2 vDir;
  varying float vStretch;
  void main() {
    vec2 c = gl_PointCoord - 0.5;
    // squash across the travel direction: a round dot becomes a streak
    vec2 rc = vec2(dot(c, vDir), dot(c, vec2(-vDir.y, vDir.x)) * (1.0 + vStretch));
    float r = length(rc) * 2.0;
    if (r > 1.0) discard;
    float core = exp(-r * r * 9.0);            // hot centre
    float halo = (1.0 - r) * 0.3;             // soft glow
    gl_FragColor = vec4(uColor, (core + halo) * vAlpha);
  }
`;

export default function FallingLights({
  className,
  style,
  speed = 2.2,
  cells,
  interactive = true,
  lookAround = 0,
  introSeconds = 1.2,
  exiting = false,
  onReady,
}: FallingLightsProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const onReadyRef = useRef(onReady);
  useEffect(() => {
    onReadyRef.current = onReady;
  }, [onReady]);
  // Read by the render loop without restarting the scene.
  const exitingRef = useRef(exiting);
  useEffect(() => {
    exitingRef.current = exiting;
  }, [exiting]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    let cleanup: (() => void) | undefined;

    (() => {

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
          uMouse: { value: new THREE.Vector2(0, 0) },
          uMouseOn: { value: 0 },
          uAspect: { value: 1 },
          uVanish: { value: new THREE.Vector2(0, 0) },
          uWarp: { value: 0 },
        },
      });
      const points = new THREE.Points(pointGeo, pointMat);
      points.frustumCulled = false;
      scene.add(points);

      // ---------- input ----------
      // Pointer position (-1..1) maps to look direction; default is looking down the shaft.
      const target = { x: 0.18, y: 0.25 };
      const mouse = { x: 0, y: 0, on: 0 }; // smoothed cursor for the glow
      let hasPointer = false;
      let pointerInside = false;
      const onMove = (e: PointerEvent) => {
        // the loading-screen lean follows a mouse only; touches on phones/tablets leave the view still
        if (!interactive && e.pointerType !== "mouse") return;
        hasPointer = true;
        pointerInside = true;
        target.x = (e.clientX / window.innerWidth) * 2 - 1;
        target.y = (e.clientY / window.innerHeight) * 2 - 1;
      };
      const onLeave = () => {
        pointerInside = false;
      };
      if (interactive || lookAround > 0) {
        window.addEventListener("pointermove", onMove, { passive: true });
        document.documentElement.addEventListener("pointerleave", onLeave);
      }

      // ---------- resize ----------
      let baseFov = 78;
      const resize = () => {
        const w = host.clientWidth || window.innerWidth;
        const h = host.clientHeight || window.innerHeight;
        renderer.setSize(w, h, false);
        // point size is relative to the drawing-buffer height so it looks the same at any resolution
        pointMat.uniforms.uSize.value = h * pixelRatio * 0.085;
        camera.aspect = w / h;
        pointMat.uniforms.uAspect.value = w / h;
        baseFov = w / h < 0.8 ? 92 : 78; // wider on portrait phones
        camera.fov = baseFov;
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
      const look = { x: 0, y: 0 }; // smoothed cursor for lookAround (starts centred)
      let raf = 0;
      let readySent = false;
      const fallSpeed = (reduceMotion ? 0.35 : 1) * speed * SPACING;
      // Exit warp: speed multiplier eases up to WARP_MAX while exiting.
      const WARP_MAX = reduceMotion ? 2 : 18;
      let warp = 1;
      const vanish = new THREE.Vector3();

      const frame = () => {
        raf = requestAnimationFrame(frame);
        timer.update();
        const dt = Math.min(timer.getDelta(), 0.05);
        const t = timer.getElapsed();

        // ease in the fall and the scene brightness
        const intro = Math.min(t / Math.max(introSeconds, 0.01), 1);
        const easedIntro = intro * intro * (3 - 2 * intro);
        const warpTarget = exitingRef.current ? WARP_MAX : 1;
        warp += (warpTarget - warp) * (1 - Math.exp(-dt * 4));
        camPos.y -= fallSpeed * warp * dt * (0.25 + 0.75 * easedIntro);
        // widen the view a little as it speeds up, for a sense of rushing forward
        const warpAmount = (warp - 1) / Math.max(WARP_MAX - 1, 1);
        const fov = baseFov + warpAmount * 14;
        if (Math.abs(camera.fov - fov) > 0.01) {
          camera.fov = fov;
          camera.updateProjectionMatrix();
        }
        camera.position.copy(camPos);

        const k = 1 - Math.exp(-dt * 3.5);
        if (interactive) {
          // idle drift so the patterns keep evolving without input
          const driftX = hasPointer ? 0 : Math.sin(t * 0.13) * 0.35;
          const driftY = hasPointer ? 0 : Math.sin(t * 0.09 + 1.3) * 0.25;
          const tYaw = -(target.x + driftX) * Math.PI * 0.75 + t * 0.04;
          const tPitch = THREE.MathUtils.clamp(-1.15 - (target.y + driftY) * 1.1, -Math.PI / 2 + 0.02, 0.9);
          yaw += (tYaw - yaw) * k;
          pitch += (tPitch - pitch) * k;
          camera.rotation.set(pitch, yaw, Math.sin(t * 0.21) * 0.06);

          // cursor glow follows the pointer a little more tightly than the camera
          const km = 1 - Math.exp(-dt * 10);
          mouse.x += (target.x - mouse.x) * km;
          mouse.y += (-target.y - mouse.y) * km;
          mouse.on += ((hasPointer && pointerInside ? 1 : 0) - mouse.on) * k;
          pointMat.uniforms.uMouse.value.set(mouse.x, mouse.y);
          pointMat.uniforms.uMouseOn.value = mouse.on;
        } else {
          // fixed point of view, looking down the shaft at a slight angle,
          // leaning a little toward the cursor (slow and soft, so it feels like a glance)
          if (hasPointer) {
            const kl = 1 - Math.exp(-dt * 2.2);
            look.x += (target.x - look.x) * kl;
            look.y += (target.y - look.y) * kl;
          }
          camera.rotation.set(-1.15 - look.y * lookAround * 0.7, -0.35 - look.x * lookAround, look.x * lookAround * 0.15);
        }

        if (warpAmount > 0.001) {
          // where "straight down" lands on screen = the point everything streams from/to
          camera.updateMatrixWorld();
          vanish.copy(camPos).y -= 1000;
          vanish.project(camera);
          pointMat.uniforms.uVanish.value.set(vanish.x, vanish.y);
        }
        pointMat.uniforms.uWarp.value = warpAmount;
        pointMat.uniforms.uTime.value = t;
        pointMat.uniforms.uIntro.value = easedIntro;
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
        document.documentElement.removeEventListener("pointerleave", onLeave);
        ro.disconnect();
        timer.dispose();
        pointGeo.dispose();
        pointMat.dispose();
        haze.geometry.dispose();
        (haze.material as InstanceType<typeof THREE.ShaderMaterial>).dispose();
        renderer.dispose();
        renderer.forceContextLoss();
        renderer.domElement.remove();
      };
    })();

    return () => {
      cleanup?.();
    };
  }, [speed, cells, interactive, introSeconds, lookAround]);

  return <div ref={hostRef} className={className} style={{ width: "100%", height: "100%", ...style }} />;
}
