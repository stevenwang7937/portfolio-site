// Unit tests for the SectionDial math. Run: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  BASE_ANGLE,
  STEP_ANGLE,
  activeIndexFromTops,
  approach,
  clampIndex,
  dragPosition,
  emphasis,
  itemAngle,
  itemOpacity,
  pointerAngle,
  snapIndex,
  stepFromWheel,
  normalizeWheel,
} from "../src/components/sectiondial-math.ts";

test("current item sits at the base angle; previous above, next below", () => {
  assert.equal(itemAngle(3, 3), BASE_ANGLE);
  assert.equal(itemAngle(2, 3), BASE_ANGLE + STEP_ANGLE); // previous: higher up
  assert.equal(itemAngle(4, 3), BASE_ANGLE - STEP_ANGLE); // next: lower
  // halfway between two sections, both are half a step from the base
  assert.equal(itemAngle(3, 3.5), BASE_ANGLE + STEP_ANGLE / 2);
});

test("prev/next stay inside the quarter circle (0°–90°)", () => {
  for (const offset of [-1, 1]) {
    const a = itemAngle(5 + offset, 5);
    assert.ok(a > 0 && a < 90, `angle ${a} outside the quarter`);
  }
});

test("opacity: current full, neighbours faded, far items hidden, symmetric", () => {
  assert.equal(itemOpacity(0), 1);
  assert.ok(Math.abs(itemOpacity(1) - 0.42) < 1e-9);
  assert.ok(itemOpacity(2) > 0 && itemOpacity(2) < itemOpacity(1));
  assert.equal(itemOpacity(2.6), 0);
  assert.equal(itemOpacity(7), 0);
  for (const d of [0.3, 1, 1.7, 2.2]) assert.equal(itemOpacity(d), itemOpacity(-d));
  // never increases with distance
  let prev = 1;
  for (let d = 0; d <= 3; d += 0.05) {
    const o = itemOpacity(d);
    assert.ok(o <= prev + 1e-9, `opacity rises at ${d}`);
    prev = o;
  }
});

test("emphasis is 1 at the current item and 0 from one step away", () => {
  assert.equal(emphasis(0), 1);
  assert.equal(emphasis(0.5), 0.5);
  assert.equal(emphasis(-1), 0);
  assert.equal(emphasis(3), 0);
});

test("clampIndex rounds and keeps within range", () => {
  assert.equal(clampIndex(-3, 5), 0);
  assert.equal(clampIndex(2.4, 5), 2);
  assert.equal(clampIndex(2.6, 5), 3);
  assert.equal(clampIndex(99, 5), 4);
  assert.equal(clampIndex(1, 0), 0);
});

test("scroll-spy picks the last section whose top passed the reading line", () => {
  const tops = [-900, -300, 200, 800];
  assert.equal(activeIndexFromTops(tops, 360), 2);
  assert.equal(activeIndexFromTops(tops, 100), 1);
  assert.equal(activeIndexFromTops([500, 900], 360), 0); // before the first: first
  assert.equal(activeIndexFromTops([-5000, -4000, -10], 360), 2);
});

test("wheel: mouse notches step once each, trackpad deltas accumulate", () => {
  let r = stepFromWheel(0, 100, 70);
  assert.deepEqual(r, { steps: 1, acc: 30 });
  r = stepFromWheel(r.acc, 100, 70);
  assert.equal(r.steps, 1);
  // trackpad: 10 small deltas of 8px = 80px → exactly one step
  let acc = 0;
  let steps = 0;
  for (let i = 0; i < 10; i++) {
    const out = stepFromWheel(acc, 8, 70);
    acc = out.acc;
    steps += out.steps;
  }
  assert.equal(steps, 1);
  assert.equal(acc, 10);
  // upward
  r = stepFromWheel(0, -150, 70);
  assert.deepEqual(r, { steps: -2, acc: -10 });
  // tiny reversal does not step
  r = stepFromWheel(20, -30, 70);
  assert.equal(r.steps, 0);
});

test("pointerAngle: left of the corner is 0°, above it is 90°", () => {
  assert.ok(Math.abs(pointerAngle(900, 1000, 1000, 1000) - 0) < 1e-9);
  assert.ok(Math.abs(pointerAngle(1000, 900, 1000, 1000) - 90) < 1e-9);
  assert.ok(Math.abs(pointerAngle(900, 900, 1000, 1000) - 45) < 1e-9);
});

test("drag: moving up one step's angle advances one section; ends rubber-band", () => {
  assert.equal(dragPosition(2, 40, 40 + STEP_ANGLE, 10), 3);
  assert.equal(dragPosition(2, 40, 40 - STEP_ANGLE, 10), 1);
  const pastStart = dragPosition(0, 40, 40 - STEP_ANGLE, 10);
  assert.ok(pastStart < 0 && pastStart > -1, "should resist past the first section");
  const pastEnd = dragPosition(9, 40, 40 + 2 * STEP_ANGLE, 10);
  assert.ok(pastEnd > 9 && pastEnd < 10, "should resist past the last section");
});

test("snap: nearest section, a flick carries it on, always in range", () => {
  assert.equal(snapIndex(3.3, 0, 10), 3);
  assert.equal(snapIndex(3.3, 6, 10), 4); // quick flick forward
  assert.equal(snapIndex(3.7, -6, 10), 3);
  assert.equal(snapIndex(9.4, 50, 10), 9);
  assert.equal(snapIndex(-0.4, -50, 10), 0);
});

test("approach: converges smoothly without overshoot, independent of frame rate", () => {
  for (const fps of [30, 60, 144]) {
    let v = 0;
    let prev = 0;
    const dt = 1 / fps;
    for (let t = 0; t < 0.6; t += dt) {
      v = approach(v, 1, 12, dt);
      assert.ok(v >= prev && v <= 1, `overshoot/backtrack at ${fps}fps`);
      prev = v;
    }
    assert.ok(v > 0.99, `not settled after 0.6s at ${fps}fps (${v})`);
  }
  // after 0.25s the position is the same whatever the frame rate (±1%)
  const at = (fps) => {
    let v = 0;
    for (let i = 0; i < fps / 4; i++) v = approach(v, 1, 12, 1 / fps);
    return v;
  };
  assert.ok(Math.abs(at(30) - at(120)) < 0.01);
});

test("normalizeWheel: a notch on a scaled display still counts as one full step", () => {
  assert.equal(normalizeWheel(66.67, 100), 100); // 150% Windows scaling
  assert.equal(normalizeWheel(-80, 100), -100); // 125%
  assert.equal(normalizeWheel(100, 100), 100);
  assert.equal(normalizeWheel(200, 100), 200); // fast spin: two notches at once
  assert.equal(normalizeWheel(4, 100), 4); // trackpad deltas pass through
  assert.equal(normalizeWheel(-30, 100), -30);
});
