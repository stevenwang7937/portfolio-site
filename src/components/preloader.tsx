"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { preload } from "react-dom";
import FallingLights from "./fallinglights";

// Mapping of pathname to hero image path
const HERO_IMAGES: Record<string, string> = {
  "/": "/images/home_hero_bg_lifted.jpg",
  "/opentext": "/images/opentext/hero.png",
  "/agent": "/images/agent/agent-hero-background.png",
  "/booked": "/images/booked/hero.png",
  "/tipping": "/images/home-work/home-work-tipping.png",
  "/potsale": "/images/home-work/home-work-potsale.png",
};

// Pages that should not get the loading screen.
const SKIP_PATHS = ["/loader-preview"];

const MIN_VISIBLE_MS = 900; // keep it up long enough to read as a transition, not a flicker
const MAX_VISIBLE_MS = 10000; // safety net if something never finishes loading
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
 * Full-screen loading screen shown on every page until its first screen is
 * ready (page scripts, hero image and fonts): a fixed (non-interactive) view of
 * the falling-lights effect with "loading" in the bottom-right corner.
 * Images further down the page keep loading after it fades, so visitors on
 * slow connections are not held on the loader by below-the-fold images.
 */
export default function Preloader() {
  const pathname = usePathname();
  const skip = SKIP_PATHS.includes(pathname);
  // Track which path has finished loading / is fading out. Deriving "loading"
  // from the current path means the overlay is already up on the very first
  // render after a navigation — no flash of the unloaded page.
  const [fadingPath, setFadingPath] = useState<string | null>(null);
  const [donePath, setDonePath] = useState<string | null>(null);
  const isLoading = !skip && donePath !== pathname;
  const isFading = fadingPath === pathname;

  // Start the hero image download from the <head> (server-rendered on first load),
  // at high priority, as a single download shared by the page and the check below.
  const heroImage = HERO_IMAGES[pathname];
  if (heroImage) preload(heroImage, { as: "image", fetchPriority: "high" });

  useEffect(() => {
    if (skip) return;

    let cancelled = false;
    let fadeTimeout: ReturnType<typeof setTimeout> | undefined;

    const hide = () => {
      if (cancelled) return;
      cancelled = true;
      setFadingPath(pathname);
      fadeTimeout = setTimeout(() => setDonePath(pathname), FADE_MS);
    };

    const loaded = Promise.all([
      heroImage ? waitForImage(heroImage) : Promise.resolve(),
      document.fonts?.ready ?? Promise.resolve(),
      new Promise((r) => setTimeout(r, MIN_VISIBLE_MS)),
    ]);
    const safety = setTimeout(hide, MAX_VISIBLE_MS);
    loaded.then(hide);

    return () => {
      // A navigation away mid-load: stop this run; the new path starts its own.
      // (If the fade already started, let it finish so the screen never sticks.)
      const fadeStarted = cancelled;
      cancelled = true;
      clearTimeout(safety);
      if (fadeTimeout && !fadeStarted) clearTimeout(fadeTimeout);
    };
  }, [pathname, skip, heroImage]);

  if (!isLoading) return null;

  return (
    <div
      aria-live="polite"
      aria-busy={!isFading}
      style={{
        position: "fixed",
        inset: 0,
        backgroundColor: "#0a1113",
        zIndex: 9999,
        pointerEvents: isFading ? "none" : "auto",
        opacity: isFading ? 0 : 1,
        // ease-in: stays visible while the lights speed up, then clears quickly
        transition: `opacity ${FADE_MS}ms cubic-bezier(0.6, 0, 0.9, 0.4)`,
        filter: "brightness(0.8)", // whole loading screen 20% dimmer
      }}
    >
      <div style={{ position: "absolute", inset: 0 }}>
        <FallingLights interactive={false} introSeconds={0.4} exiting={isFading} />
      </div>
      <p
        className="text-body"
        style={{
          position: "absolute",
          right: "clamp(20px, 4vw, 56px)",
          bottom: "clamp(20px, 4vh, 48px)",
          margin: 0,
          color: "rgba(220, 240, 240, 0.75)",
          letterSpacing: "0.2em",
          textTransform: "lowercase",
        }}
      >
        loading
      </p>
    </div>
  );
}
