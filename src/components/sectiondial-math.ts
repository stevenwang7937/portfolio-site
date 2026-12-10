/**
 * Pure helpers for <SectionDial>: geometry of the rotating wheel, scroll-spy,
 * wheel-gesture stepping and drag mapping. Kept free of React/DOM so they can
 * be unit-tested (tests/sectiondial.test.mjs).
 *
 * Angles are in degrees, measured around the bottom-right corner of the screen:
 * 0° points straight left, 90° points straight up. The current section sits at
 * BASE_ANGLE; the previous section is above it (larger angle), the next below.
 */

/** Where the current section sits on the quarter circle. */
export const BASE_ANGLE = 47;
/** Angle between neighbouring sections on the wheel. */
export const STEP_ANGLE = 21;

export function clamp(v: number, min: number, max: number) {
  return Math.min(max, Math.max(min, v));
}

/** Clamp a section index into [0, count - 1]. */
export function clampIndex(index: number, count: number) {
  if (count <= 0) return 0;
  return clamp(Math.round(index), 0, count - 1);
}

/** Angle on the wheel for item `i` when the wheel's (fractional) position is `pos`. */
export function itemAngle(i: number, pos: number) {
  return BASE_ANGLE - (i - pos) * STEP_ANGLE;
}

/**
 * Opacity for an item `offset` positions away from the current one.
 * 0 → 1 (current), 1 → ~0.42 (faded prev/next), 2 → ~0.1, ≥2.6 → hidden.
 */
export function itemOpacity(offset: number) {
  const d = Math.abs(offset);
  if (d >= 2.6) return 0;
  if (d <= 1) return 1 - 0.58 * d;
  if (d <= 2) return 0.42 - 0.32 * (d - 1);
  return 0.1 * (1 - (d - 2) / 0.6);
}

/** 1 for the current item, falling to 0 one step away (used to cross-fade emphasis). */
export function emphasis(offset: number) {
  return clamp(1 - Math.abs(offset), 0, 1);
}

/**
 * Scroll-spy: given each section's top edge relative to the viewport (px) and a
 * reading line (px from the top of the viewport), return the index of the
 * section being read — the last one whose top has passed the line.
 */
export function activeIndexFromTops(tops: number[], line: number) {
  let active = 0;
  for (let i = 0; i < tops.length; i++) {
    if (tops[i] <= line) active = i;
  }
  return active;
}

/**
 * One mouse-wheel notch is reported as a different distance depending on the
 * display: 100px at 1x, but e.g. ~67px on a 150%-scaled Windows screen. Any
 * single event of at least half a step is taken as a notch and rounded up to a
 * full step; trackpads send many small deltas, which pass through unchanged.
 */
export function normalizeWheel(delta: number, step: number) {
  const a = Math.abs(delta);
  return a >= step / 2 && a < step ? Math.sign(delta) * step : delta;
}

/**
 * Wheel gestures: accumulate wheel deltas and emit whole steps once the
 * accumulated distance crosses `threshold`. Returns the steps to take (signed)
 * and the remainder to carry over. Works for both mouse notches (~100px) and
 * trackpads (many small deltas).
 */
export function stepFromWheel(acc: number, delta: number, threshold: number) {
  const total = acc + delta;
  // truncate toward zero; "+ 0" turns -0 into 0
  const steps = Math.trunc(total / threshold) + 0;
  return { steps, acc: total - steps * threshold };
}

/** Pointer angle (degrees) around a corner point, using the dial's convention. */
export function pointerAngle(x: number, y: number, cornerX: number, cornerY: number) {
  return (Math.atan2(cornerY - y, cornerX - x) * 180) / Math.PI;
}

/**
 * Dragging: moving the pointer around the corner turns the wheel with it.
 * Moving up (larger angle) pulls later sections into view. The result is
 * rubber-banded a little past the first/last section.
 */
export function dragPosition(startPos: number, startAngle: number, angle: number, count: number) {
  const raw = startPos + (angle - startAngle) / STEP_ANGLE;
  const max = Math.max(count - 1, 0);
  if (raw < 0) return raw * 0.3;
  if (raw > max) return max + (raw - max) * 0.3;
  return raw;
}

/** Where to settle after a drag: nearest section, nudged by flick velocity (positions/sec). */
export function snapIndex(pos: number, velocity: number, count: number) {
  return clampIndex(pos + clamp(velocity * 0.12, -1.5, 1.5), count);
}

/** Frame-rate independent exponential approach of `current` toward `target`. */
export function approach(current: number, target: number, rate: number, dt: number) {
  const k = 1 - Math.exp(-rate * dt);
  const next = current + (target - current) * k;
  return Math.abs(target - next) < 0.0005 ? target : next;
}

/** Smooth page-scroll easing. */
export function easeOutCubic(t: number) {
  return 1 - Math.pow(1 - t, 3);
}
