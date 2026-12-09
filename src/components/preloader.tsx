"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import FallingLights from "./fallinglights";

// The 3D falling-lights effect plays only on the first page load of a visit.
// It stays up at least FIRST_LOAD_MIN_MS so it can be seen, and never longer than FIRST_LOAD_MAX_MS.
const FIRST_LOAD_MIN_MS = 2600;
const FIRST_LOAD_MAX_MS = 6000;
const FIRST_LOAD_FADE_MS = 700;

// Mapping of pathname to hero image path
const HERO_IMAGES: Record<string, string> = {
  "/": "/images/home_hero_bg.png",
  "/opentext": "/images/opentext/hero.png",
  "/agent": "/images/agent/agent-hero-background.png",
  "/booked": "/images/booked/hero.png",
  "/tipping": "/images/home-work/home-work-tipping.png",
  "/potsale": "/images/home-work/home-work-potsale.png",
};

export default function Preloader() {
  const [isLoading, setIsLoading] = useState(true);
  const [isFading, setIsFading] = useState(false);
  const pathname = usePathname();
  const isFirstLoadRef = useRef(true);
  const [showEffect, setShowEffect] = useState(true);

  useEffect(() => {
    const isFirstLoad = isFirstLoadRef.current;
    isFirstLoadRef.current = false;
    setShowEffect(isFirstLoad);
    const fadeMs = isFirstLoad ? FIRST_LOAD_FADE_MS : 300;

    // Reset loading state when pathname changes
    setIsLoading(true);
    setIsFading(false);

    const startTime = Date.now();
    // Route changes: very short minimum delay (150ms) - only for uncached content
    const MIN_DELAY = isFirstLoad ? FIRST_LOAD_MIN_MS : 150;
    let heroImageLoaded = false;
    let isHidden = false;
    let fadeTimeout: NodeJS.Timeout | null = null;
    let heroImageTimeout: NodeJS.Timeout | null = null;
    let checkInterval: NodeJS.Timeout | null = null;

    // Function to hide preloader with fade
    const hidePreloader = () => {
      if (isHidden) return;
      isHidden = true;
      setIsFading(true);
      // Remove from DOM after fade completes
      fadeTimeout = setTimeout(() => {
        setIsLoading(false);
      }, fadeMs); // Match transition duration
    };

    // Get hero image path for current page
    const heroImagePath = HERO_IMAGES[pathname];

    // Function to check if we should hide preloader
    const checkAndHide = () => {
      if (isHidden) return true;
      
      const elapsed = Date.now() - startTime;
      
      // If hero image is loaded and minimum delay has passed, hide preloader
      if (heroImageLoaded && elapsed >= MIN_DELAY) {
        hidePreloader();
        return true;
      }
      
      // If things load very quickly (cached), don't show preloader at all
      if (!isFirstLoad && elapsed < MIN_DELAY && heroImageLoaded) {
        // Content is cached and loaded instantly - hide immediately without showing
        isHidden = true;
        setIsLoading(false);
        return true;
      }
      
      return false;
    };

    // Preload hero image
    if (heroImagePath) {
      const heroImg = new Image();
      
      const handleHeroLoad = () => {
        heroImageLoaded = true;
        // Small delay to ensure DOM is ready
        setTimeout(() => {
          if (!checkAndHide()) {
            // If not hidden yet, set up periodic check
            checkInterval = setInterval(() => {
              if (checkAndHide()) {
                if (checkInterval) clearInterval(checkInterval);
              }
            }, 50);
          }
        }, 50);
      };
      
      heroImg.onload = handleHeroLoad;
      
      heroImg.onerror = () => {
        // If hero image fails to load, still proceed after minimum delay
        heroImageLoaded = true;
        setTimeout(() => {
          if (!checkAndHide()) {
            checkInterval = setInterval(() => {
              if (checkAndHide()) {
                if (checkInterval) clearInterval(checkInterval);
              }
            }, 50);
          }
        }, 50);
      };
      
      heroImg.src = heroImagePath;
      
      // Check if image is already cached
      if (heroImg.complete) {
        handleHeroLoad();
      }
    } else {
      // No hero image for this page, hide after short delay
      setTimeout(() => {
        hidePreloader();
      }, MIN_DELAY);
    }

    // Fallback: ensure preloader hides after maximum delay (safety net)
    heroImageTimeout = setTimeout(() => {
      hidePreloader();
    }, isFirstLoad ? FIRST_LOAD_MAX_MS : 3000);

    // Cleanup
    return () => {
      if (fadeTimeout) clearTimeout(fadeTimeout);
      if (heroImageTimeout) clearTimeout(heroImageTimeout);
      if (checkInterval) clearInterval(checkInterval);
    };
  }, [pathname]);

  if (!isLoading) return null;

  return (
    <div
      style={{
        position: "fixed",
        top: 0,
        left: 0,
        width: "100%",
        height: "100%",
        backgroundColor: showEffect ? "#0a1113" : "#090909",
        zIndex: 9999,
        pointerEvents: "none",
        opacity: isFading ? 0 : 1,
        transition: `opacity ${showEffect ? FIRST_LOAD_FADE_MS : 300}ms ease-out`,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      {showEffect && (
        <div style={{ position: "absolute", inset: 0 }}>
          <FallingLights />
        </div>
      )}
      <p
        className="text-body"
        style={
          showEffect
            ? { position: "absolute", bottom: "6vh", left: 0, right: 0, textAlign: "center", color: "rgba(220,240,240,0.7)", letterSpacing: "0.2em" }
            : undefined
        }
      >
        loading...
      </p>
    </div>
  );
}
