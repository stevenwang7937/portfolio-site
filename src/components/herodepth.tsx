"use client";

import { useEffect, useState } from "react";

/**
 * HeroDepth
 *
 * The hero photo as a "3D" image that leans with the cursor, using antfu's
 * <img-auto-parallax> web component (https://github.com/antfu/img-auto-parallax).
 *
 * `src-depth` hands it a depth map made ahead of time (Depth Anything V2,
 * white = near), so visitors download no model and it also runs on WebGL
 * where WebGPU is missing. It is pinned to WebGL: with a precompiled depth
 * map WebGL draws the same effect, works on more devices, and skips flaky
 * WebGPU drivers (WebGPU only adds depth-of-field and layers, unused here).
 * The section's CSS background stays underneath as the fallback before the
 * element loads, or if it can't run.
 */

type HeroDepthProps = {
  image: string;
  depth: string;
  /** Largest shift, as a fraction of the image height (library default 0.03). */
  strength?: number;
  /** Nearness that stays still: 0 = back wall, 1 = nearest pillar. */
  focusDepth?: number;
  className?: string;
};

export default function HeroDepth({
  image,
  depth,
  strength = 0.04,
  focusDepth = 0.35,
  className,
}: HeroDepthProps) {
  const [idle, setIdle] = useState<"sway" | "none">("sway");

  useEffect(() => {
    // the element extends HTMLElement, so register it in the browser only
    import("img-auto-parallax/define");
    // the library only honours reduced motion for scroll; stop the idle sway too
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) setIdle("none");
  }, []);

  return (
    <img-auto-parallax
      class={className}
      src={image}
      src-depth={depth}
      renderer="webgl"
      alt=""
      aria-hidden="true"
      strength={String(strength)}
      focus-depth={String(focusDepth)}
      trigger="auto"
      trigger-hover-target="document"
      idle={idle}
    />
  );
}
