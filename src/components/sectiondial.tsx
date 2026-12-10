"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import "@/styles/section_dial.css";
import {
  activeIndexFromTops,
  approach,
  clampIndex,
  dragPosition,
  easeOutCubic,
  emphasis,
  itemAngle,
  itemOpacity,
  pointerAngle,
  snapIndex,
  stepFromWheel,
  normalizeWheel,
} from "./sectiondial-math";

export type DialSection = {
  /** The id of the element on the page (used as the #anchor link). */
  id: string;
  /** Short name shown on the dial. */
  label: string;
};

export type SectionDialProps = {
  sections: DialSection[];
  /** Accessible name for the navigation. */
  ariaLabel?: string;
  /** Space kept above a section when jumping to it (e.g. a sticky header), px. */
  scrollOffset?: number;
};

const WHEEL_STEP_PX = 100; // wheel distance per section flip (one mouse notch)
const SCROLL_MS = 420; // quick page scroll when the dial changes section
const READ_LINE = 0.4; // scroll-spy line, as a fraction of viewport height
const DRAG_THRESHOLD_DEG = 3;
const NEAR_PX = 60; // how close the cursor gets to the closed plate before it opens

/**
 * SectionDial — a quarter-circle navigation plate in the bottom-right corner.
 *
 * Shows the current section with the previous/next names faded on a rotating
 * wheel. Bring the cursor near and it grows; scroll over it or drag it around
 * the corner to flip through sections (the page follows quickly); click a name
 * to jump; arrow keys work when focused. Any page that renders it hides the
 * global scroll-to-top button (see section_dial.css).
 *
 * Usage: give each section on the page an id, then
 *   <SectionDial sections={[{ id: "overview", label: "Overview" }, ...]} />
 */
export default function SectionDial({ sections, ariaLabel = "Page sections", scrollOffset = 0 }: SectionDialProps) {
  const count = sections.length;
  const rootRef = useRef<HTMLElement>(null);
  const itemRefs = useRef<(HTMLLIElement | null)[]>([]);
  const [index, setIndex] = useState(0);
  const [expanded, setExpanded] = useState(false);
  const [dragging, setDragging] = useState(false);

  // Animation state lives in refs so the 60fps loop never re-renders React.
  const pos = useRef(0); // displayed (fractional) wheel position
  const target = useRef(0); // where the wheel is heading
  const indexRef = useRef(0);
  const wheelAcc = useRef(0);
  const wheelIdle = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const programmaticUntil = useRef(0);
  const scrollAnim = useRef(0);
  const drag = useRef<{
    id: number;
    startPos: number;
    startAngle: number;
    moved: boolean;
    samples: { t: number; pos: number }[];
  } | null>(null);
  const suppressClick = useRef(false);
  const reduceMotion = useRef(false);

  // ---------- page scrolling ----------
  const scrollToSection = useCallback(
    (i: number) => {
      const el = document.getElementById(sections[i]?.id ?? "");
      if (!el) return;
      const to = Math.max(0, el.getBoundingClientRect().top + window.scrollY - scrollOffset);
      const from = window.scrollY;
      cancelAnimationFrame(scrollAnim.current);
      history.replaceState(null, "", `#${sections[i].id}`);
      if (reduceMotion.current || Math.abs(to - from) < 2) {
        window.scrollTo(0, to);
        programmaticUntil.current = performance.now() + 100;
        return;
      }
      const start = performance.now();
      programmaticUntil.current = start + SCROLL_MS + 120;
      const step = (now: number) => {
        const t = Math.min((now - start) / SCROLL_MS, 1);
        window.scrollTo(0, from + (to - from) * easeOutCubic(t));
        if (t < 1) scrollAnim.current = requestAnimationFrame(step);
      };
      scrollAnim.current = requestAnimationFrame(step);
    },
    [sections, scrollOffset],
  );

  /** Select a section from the dial: turn the wheel and scroll the page. */
  const goTo = useCallback(
    (i: number) => {
      const next = clampIndex(i, count);
      target.current = next;
      if (next !== indexRef.current) {
        indexRef.current = next;
        setIndex(next);
      }
      scrollToSection(next);
    },
    [count, scrollToSection],
  );

  // ---------- animation loop: ease the wheel toward its target ----------
  useEffect(() => {
    reduceMotion.current = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let raf = 0;
    let last = performance.now();
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const dt = Math.min((now - last) / 1000, 0.1);
      last = now;
      if (!drag.current) {
        pos.current = reduceMotion.current ? target.current : approach(pos.current, target.current, 12, dt);
      }
      const p = pos.current;
      itemRefs.current.forEach((el, i) => {
        if (!el) return;
        const offset = i - p;
        const o = itemOpacity(offset);
        el.style.setProperty("--a", `${itemAngle(i, p)}deg`);
        el.style.setProperty("--o", o.toFixed(3));
        el.style.setProperty("--e", emphasis(offset).toFixed(3));
        // hidden items stay focusable (keyboard) but cannot be clicked
        el.style.pointerEvents = o > 0.001 ? "" : "none";
      });
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [count]);

  // ---------- scroll-spy: follow the page as the reader scrolls ----------
  useEffect(() => {
    let ticking = false;
    let recheck: ReturnType<typeof setTimeout> | undefined;
    const update = () => {
      ticking = false;
      if (drag.current) return;
      const wait = programmaticUntil.current - performance.now();
      if (wait > 0) {
        // the dial is scrolling the page itself; look again once it's done, so a
        // scroll that happened meanwhile isn't missed
        clearTimeout(recheck);
        recheck = setTimeout(update, wait + 16);
        return;
      }
      const tops = sections.map((s) => document.getElementById(s.id)?.getBoundingClientRect().top ?? Infinity);
      const atBottom = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2;
      const active = atBottom ? count - 1 : activeIndexFromTops(tops, window.innerHeight * READ_LINE);
      if (active !== indexRef.current) {
        indexRef.current = active;
        setIndex(active);
      }
      if (wheelAcc.current === 0) target.current = active;
    };
    const onScroll = () => {
      if (!ticking) {
        ticking = true;
        requestAnimationFrame(update);
      }
    };
    update();
    pos.current = target.current; // start in place, no spin on load
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      clearTimeout(recheck);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, [sections, count]);

  // ---------- the visitor scrolling the page themselves wins ----------
  useEffect(() => {
    const cancel = (e: Event) => {
      if (rootRef.current?.contains(e.target as Node)) return;
      cancelAnimationFrame(scrollAnim.current);
      programmaticUntil.current = 0;
    };
    const opts = { passive: true, capture: true } as const;
    window.addEventListener("wheel", cancel, opts);
    window.addEventListener("touchstart", cancel, opts);
    window.addEventListener("keydown", cancel, opts);
    window.addEventListener("pointerdown", cancel, opts);
    return () => {
      window.removeEventListener("wheel", cancel, opts);
      window.removeEventListener("touchstart", cancel, opts);
      window.removeEventListener("keydown", cancel, opts);
      window.removeEventListener("pointerdown", cancel, opts);
    };
  }, []);

  // ---------- grow when the cursor comes near the corner ----------
  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== "mouse" || drag.current) return;
      const root = rootRef.current;
      if (!root) return;
      const size = root.offsetWidth; // full (open) radius
      const closedScale = parseFloat(getComputedStyle(root).getPropertyValue("--dial-closed-scale")) || 0.66;
      const d = Math.hypot(window.innerWidth - e.clientX, window.innerHeight - e.clientY);
      // opens as the cursor approaches the closed plate; stays open while over the
      // open plate (hysteresis, so it doesn't flicker at the edge)
      setExpanded((open) => (open ? d < size + 24 : d < size * closedScale + NEAR_PX));
    };
    // the mouse leaving the window closes it (touch fires pointerleave on every lift, so ignore it)
    const onLeave = (e: PointerEvent) => {
      if (e.pointerType === "mouse" && !drag.current) setExpanded(false);
    };
    // touch: tapping elsewhere closes it
    const onDown = (e: PointerEvent) => {
      if (e.pointerType !== "mouse" && !rootRef.current?.contains(e.target as Node)) setExpanded(false);
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    document.documentElement.addEventListener("pointerleave", onLeave);
    window.addEventListener("pointerdown", onDown, { passive: true });
    return () => {
      window.removeEventListener("pointermove", onMove);
      document.documentElement.removeEventListener("pointerleave", onLeave);
      window.removeEventListener("pointerdown", onDown);
    };
  }, []);

  // ---------- wheel over the plate flips sections ----------
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault(); // the plate scrolls itself, not the page directly
      const delta = normalizeWheel(e.deltaMode === 1 ? e.deltaY * 40 : e.deltaY, WHEEL_STEP_PX);
      const { steps, acc } = stepFromWheel(wheelAcc.current, delta, WHEEL_STEP_PX);
      wheelAcc.current = acc;
      if (steps !== 0) {
        const next = clampIndex(indexRef.current + steps, count);
        if (next === indexRef.current) wheelAcc.current = 0; // at an end: don't wind up
        goTo(next);
      }
      // the wheel leans toward the next flip as you scroll (tactile feedback)
      target.current = indexRef.current + (wheelAcc.current / WHEEL_STEP_PX) * 0.35;
      clearTimeout(wheelIdle.current);
      wheelIdle.current = setTimeout(() => {
        wheelAcc.current = 0;
        target.current = indexRef.current;
      }, 160);
    };
    root.addEventListener("wheel", onWheel, { passive: false });
    return () => root.removeEventListener("wheel", onWheel);
  }, [count, goTo]);

  // ---------- drag the plate around the corner ----------
  const onPointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    if (e.pointerType !== "mouse") setExpanded(true);
    drag.current = {
      id: e.pointerId,
      startPos: pos.current,
      startAngle: pointerAngle(e.clientX, e.clientY, window.innerWidth, window.innerHeight),
      moved: false,
      samples: [{ t: performance.now(), pos: pos.current }],
    };
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    const angle = pointerAngle(e.clientX, e.clientY, window.innerWidth, window.innerHeight);
    if (!d.moved) {
      if (Math.abs(angle - d.startAngle) < DRAG_THRESHOLD_DEG) return;
      d.moved = true;
      setDragging(true);
      rootRef.current?.setPointerCapture(e.pointerId);
    }
    const p = dragPosition(d.startPos, d.startAngle, angle, count);
    pos.current = p;
    const now = performance.now();
    d.samples.push({ t: now, pos: p });
    while (d.samples.length > 2 && now - d.samples[0].t > 100) d.samples.shift();
    // the page follows while dragging
    const nearest = clampIndex(p, count);
    if (nearest !== indexRef.current) goTo(nearest);
  };

  const endDrag = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    drag.current = null;
    if (!d.moved) return; // a tap/click: let the link handle it
    setDragging(false);
    suppressClick.current = true;
    setTimeout(() => (suppressClick.current = false), 0);
    // flick speed from movement in the last 100ms only: holding still, then
    // letting go, should just settle on the nearest section
    const now = performance.now();
    const recent = d.samples.filter((smp) => now - smp.t <= 100);
    let velocity = 0;
    if (recent.length >= 2) {
      const first = recent[0];
      const lastS = recent[recent.length - 1];
      const dt = (lastS.t - first.t) / 1000;
      if (dt > 0) velocity = (lastS.pos - first.pos) / dt;
    }
    goTo(snapIndex(pos.current, velocity, count));
  };

  // ---------- links and keyboard ----------
  const onLinkClick = (e: React.MouseEvent, i: number) => {
    e.preventDefault();
    if (suppressClick.current) return;
    goTo(i);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    const keys: Record<string, number> = {
      ArrowUp: indexRef.current - 1,
      ArrowLeft: indexRef.current - 1,
      ArrowDown: indexRef.current + 1,
      ArrowRight: indexRef.current + 1,
      Home: 0,
      End: count - 1,
    };
    if (!(e.key in keys)) return;
    e.preventDefault();
    const next = clampIndex(keys[e.key], count);
    goTo(next);
    // keep focus on the current link (roving tabindex)
    itemRefs.current[next]?.querySelector<HTMLAnchorElement>("a")?.focus({ preventScroll: true });
  };

  if (count === 0) return null;

  return (
    <nav
      ref={rootRef}
      className={`section-dial${expanded || dragging ? " section-dial--open" : ""}${dragging ? " section-dial--dragging" : ""}`}
      aria-label={ariaLabel}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
      onKeyDown={onKeyDown}
      onFocus={(e) => {
        // open for keyboard focus only; a mouse click shouldn't pin it open
        if ((e.target as HTMLElement).matches?.(":focus-visible")) setExpanded(true);
      }}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) setExpanded(false);
      }}
    >
      <div className="section-dial__plate" aria-hidden="true">
        <div className="section-dial__track" />
        <div className="section-dial__track section-dial__track--inner" />
      </div>
      <ol className="section-dial__wheel">
        {sections.map((s, i) => (
          <li
            key={s.id}
            ref={(el) => {
              itemRefs.current[i] = el;
            }}
            className="section-dial__item"
          >
            <span className="section-dial__orient">
              <a
                href={`#${s.id}`}
                className="section-dial__link"
                aria-current={i === index ? "location" : undefined}
                tabIndex={i === index ? 0 : -1}
                draggable={false}
                onClick={(e) => onLinkClick(e, i)}
              >
                <span className="section-dial__label">
                  <span className="section-dial__label-plain">{s.label}</span>
                  <span className="section-dial__label-em">{s.label}</span>
                </span>
                <span className="section-dial__dot" />
              </a>
            </span>
          </li>
        ))}
      </ol>
      <p className="section-dial__counter" aria-hidden="true">
        <span>{String(index + 1).padStart(2, "0")}</span>
        <span className="section-dial__counter-total">/{String(count).padStart(2, "0")}</span>
      </p>
    </nav>
  );
}
