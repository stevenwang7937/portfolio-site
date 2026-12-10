"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { preload } from "react-dom";
import FallingLights from "./fallinglights";
import CursorTrail from "./cursortrail";

// Mapping of pathname to hero image path
const HERO_IMAGES: Record<string, string> = {
  "/": "/images/home_hero_bg.png",
  "/opentext": "/images/opentext/hero.png",
  "/agent": "/images/agent/agent-hero-background.png",
  "/booked": "/images/booked/hero.png",
  "/tipping": "/images/home-work/home-work-tipping.png",
  "/potsale": "/images/home-work/home-work-potsale.png",
};

// Pages that should not get the loading screen.
const SKIP_PATHS = ["/loader-preview"];

const APPEAR_DELAY_MS = 300; // pages ready sooner than this never show the loader at all
const MIN_VISIBLE_MS = 600; // once it has appeared, keep it long enough not to flicker
const MAX_VISIBLE_MS = 10000; // safety net if something never finishes loading

// Remembered for the whole visit (module scope survives client-side navigation):
// hero images already loaded, and whether the first page load has finished.
const readyImages = new Set<string>();
let firstLoadDone = false;
// Set once the first loading screen has fully faded; from then on it only appears after a delay.
let firstFadeDone = false;
const FADE_MS = 450; // the lights accelerate into a warp while the screen fades

/**
 * Resolves when the image has loaded and decoded (or failed — we never block on an error).
 * It shares the <link rel="preload"> download, so the page's own CSS background reuses it.
 */
function waitForImage(src: string) {
  const img = new Image();
  img.src = src;
  return img.decode().catch(() => {});
}

/**
 * Full-screen loading screen, shown only when a page actually has to load:
 * a fixed (non-interactive) view of the falling-lights effect with "loading"
 * in the centre of the screen, until the first screen is ready (hero image and
 * fonts). Pages whose hero is already loaded (e.g. going back to a page you
 * have seen) skip it entirely, and anything ready within APPEAR_DELAY_MS never
 * shows it. Images further down the page keep loading after it fades.
 */
export default function Preloader() {
  const pathname = usePathname();
  const skip = SKIP_PATHS.includes(pathname);
  // Track which path has finished loading / is fading out. Deriving "loading"
  // from the current path means the overlay is already up on the very first
  // render after a navigation — no flash of the unloaded page.
  const [fadingPath, setFadingPath] = useState<string | null>(null);
  const [donePath, setDonePath] = useState<string | null>(null);
  const isFading = fadingPath === pathname;
  const heroImage = HERO_IMAGES[pathname];
  // After the first load, a page with nothing new to load needs no loading screen.
  const alreadyReady = firstLoadDone && (!heroImage || readyImages.has(heroImage));
  // (once fading, stay mounted until the warp-out finishes, even though the page is now "ready")
  const isLoading = !skip && donePath !== pathname && (isFading || !alreadyReady);

  // Start the hero image download from the <head> (server-rendered on first load),
  // at high priority, as a single download shared by the page and the check below.
  if (heroImage) preload(heroImage, { as: "image", fetchPriority: "high" });

  useEffect(() => {
    if (skip || alreadyReady) return;

    let cancelled = false;
    let fadeTimeout: ReturnType<typeof setTimeout> | undefined;
    let holdTimeout: ReturnType<typeof setTimeout> | undefined;
    // First visit: the dark screen is up from the first paint (no appear delay, so
    // the half-loaded page never flashes) and simply fades once ready.
    // Later navigations: it only appears after APPEAR_DELAY_MS.
    const isFirstLoad = !firstLoadDone;
    const start = performance.now();

    const fadeOut = () => {
      if (cancelled) return;
      cancelled = true;
      setFadingPath(pathname);
      fadeTimeout = setTimeout(() => {
        firstFadeDone = true;
        setDonePath(pathname);
        setFadingPath(null);
      }, FADE_MS);
    };

    const hide = () => {
      if (cancelled) return;
      firstLoadDone = true;
      if (isFirstLoad) {
        fadeOut();
        return;
      }
      const elapsed = performance.now() - start;
      if (elapsed < APPEAR_DELAY_MS) {
        // ready before the loader became visible: remove it without a fade
        cancelled = true;
        setDonePath(pathname);
        return;
      }
      // it has appeared: keep it a moment so it doesn't flicker, then warp out
      holdTimeout = setTimeout(fadeOut, Math.max(0, APPEAR_DELAY_MS + MIN_VISIBLE_MS - elapsed));
    };

    const loaded = Promise.all([
      heroImage ? waitForImage(heroImage).then(() => readyImages.add(heroImage)) : Promise.resolve(),
      document.fonts?.ready ?? Promise.resolve(),
    ]);
    const safety = setTimeout(fadeOut, MAX_VISIBLE_MS);
    loaded.then(hide);

    return () => {
      // A navigation away mid-load: stop this run; the new path starts its own.
      // (If the fade already started, let it finish so the screen never sticks.)
      const fadeStarted = cancelled;
      cancelled = true;
      clearTimeout(safety);
      clearTimeout(holdTimeout);
      if (fadeTimeout && !fadeStarted) clearTimeout(fadeTimeout);
    };
  }, [pathname, skip, heroImage, alreadyReady]);

  if (!isLoading) return null;

  return (
    <div
      aria-live="polite"
      aria-busy={!isFading}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 9999,
        pointerEvents: isFading ? "none" : "auto",
        opacity: isFading ? 0 : 1,
        // ease-in: stays visible while the lights speed up, then clears quickly
        transition: `opacity ${FADE_MS}ms cubic-bezier(0.6, 0, 0.9, 0.4)`,
        filter: "brightness(0.8)", // whole loading screen 20% dimmer
      }}
    >
      {/* appears only after APPEAR_DELAY_MS, so quick loads never flash it */}
      <style>{`@keyframes preloader-appear { from { opacity: 0 } to { opacity: 1 } }`}</style>
      <div
        style={{
          position: "absolute",
          inset: 0,
          backgroundColor: "#0a1113",
          // between pages, appear only if loading takes a moment; on a first visit, show at once
          // (firstFadeDone flips only once the first screen is gone, never mid-fade)
          animation: firstFadeDone ? `preloader-appear 200ms ease-out ${APPEAR_DELAY_MS}ms both` : "none",
        }}
      >
        <FallingLights interactive={false} lookAround={0.5} introSeconds={0.4} exiting={isFading} />
        <CursorTrail />
      <p
        className="text-body"
        style={{
          position: "absolute",
          top: "50%",
          left: "50%",
          transform: "translate(-50%, -50%)",
          margin: 0,
          paddingLeft: "0.2em", // balances the trailing letter-spacing so the word sits truly centred
          color: "rgba(220, 240, 240, 0.75)",
          letterSpacing: "0.2em",
          textTransform: "lowercase",
        }}
      >
        loading
      </p>
      </div>
    </div>
  );
}
