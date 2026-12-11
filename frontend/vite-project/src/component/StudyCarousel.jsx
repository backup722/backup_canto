import { useEffect, useRef, useState } from "react";
import { useTheme } from "../store/useTheme";

const previews = import.meta.glob("../assets/intro/*.webp", { eager: true, query: "?url", import: "default" });
const slides = [
  { id: "workspace", title: "Study workspace", alt: "Canto’s study workspace with a YouTube lesson and its notes open side by side." },
  { id: "player", title: "Library", alt: "Canto’s Library with the current top navigation and a sample playlist." },
  { id: "notes", title: "Video notes", alt: "Canto’s note editor with a sample study note." },
];
const reduceMotion = "(prefers-reduced-motion: reduce)";
const clampIndex = value => Math.min(slides.length - 1, Math.max(0, value));
const closest = track => clampIndex(Math.round(track.scrollLeft / Math.max(1, track.clientWidth)));

export default function StudyCarousel() {
  const { resolved } = useTheme();
  const track = useRef(null);
  const gesture = useRef(null);
  const index = useRef(0);
  const destination = useRef(null);
  const frame = useRef(0);
  const [current, setCurrent] = useState(0);

  function syncPosition() {
    const position = closest(track.current);
    if (position !== index.current) {
      index.current = position;
      setCurrent(position);
    }
    if (destination.current !== null &&
        Math.abs(track.current.scrollLeft - destination.current * track.current.clientWidth) < 2) destination.current = null;
  }

  function stopFlight(rail) {
    cancelAnimationFrame(frame.current);
    frame.current = 0;
    destination.current = null;
    delete rail.dataset.moving;
  }

  function move(to, instant = false) {
    const rail = track.current;
    const from = rail.scrollLeft;
    const target = clampIndex(to);
    const left = target * rail.clientWidth;
    cancelAnimationFrame(frame.current);
    frame.current = 0;
    destination.current = target;
    rail.dataset.moving = "true";
    if (instant || window.matchMedia(reduceMotion).matches || Math.abs(left - from) < 1) {
      rail.scrollLeft = left;
      stopFlight(rail);
      syncPosition();
      return;
    }
    const start = performance.now();
    function step(now) {
      const ratio = Math.min(1, (now - start) / 220);
      rail.scrollLeft = from + (left - from) * (1 - (1 - ratio) ** 4);
      if (ratio < 1) frame.current = requestAnimationFrame(step);
      else { stopFlight(rail); syncPosition(); }
    }
    frame.current = requestAnimationFrame(step);
  }

  useEffect(() => {
    const rail = track.current;
    const motion = window.matchMedia(reduceMotion);
    const stop = () => {
      const position = closest(rail);
      stopFlight(rail);
      rail.scrollTo({ left: position * rail.clientWidth, behavior: "instant" });
    };
    let width = rail.clientWidth;
    const resize = new ResizeObserver(() => {
      if (rail.clientWidth === width) return;
      width = rail.clientWidth;
      const held = gesture.current;
      gesture.current = null;
      delete rail.dataset.dragging;
      if (held && rail.hasPointerCapture(held.id)) rail.releasePointerCapture(held.id);
      stopFlight(rail);
      rail.scrollTo({ left: index.current * width, behavior: "instant" });
    });
    resize.observe(rail);
    motion.addEventListener("change", stop);
    return () => {
      resize.disconnect();
      stopFlight(rail);
      motion.removeEventListener("change", stop);
    };
  }, []);

  function start(event) {
    if (!event.isPrimary) return;
    const rail = event.currentTarget;
    stopFlight(rail);
    if (event.pointerType !== "mouse" || event.button !== 0) return;
    gesture.current = { id: event.pointerId, start: event.clientX, last: event.clientX,
      at: event.timeStamp, scroll: rail.scrollLeft, velocity: 0, moved: false };
    rail.focus({ preventScroll: true });
    rail.setPointerCapture(event.pointerId);
  }

  function drag(event) {
    const held = gesture.current;
    if (!held || held.id !== event.pointerId) return;
    const dx = event.clientX - held.start;
    if (!held.moved && Math.abs(dx) < 5) return;
    const rail = event.currentTarget;
    held.moved = true;
    rail.dataset.dragging = "true";
    held.velocity = (held.last - event.clientX) / Math.max(1, event.timeStamp - held.at);
    held.last = event.clientX;
    held.at = event.timeStamp;
    rail.scrollLeft = held.scroll - dx;
  }

  function finish(event, cancelled = false) {
    const held = gesture.current;
    if (!held || held.id !== event.pointerId) return;
    const rail = event.currentTarget;
    gesture.current = null;
    if (rail.hasPointerCapture(event.pointerId)) rail.releasePointerCapture(event.pointerId);
    if (!held.moved) return;
    const width = rail.clientWidth;
    const startIndex = Math.round(held.scroll / width);
    const velocity = event.timeStamp - held.at > 90 ? 0 : held.velocity;
    const momentum = Math.max(-width * .35, Math.min(width * .35, velocity * 150));
    let next = Math.round((rail.scrollLeft + momentum) / width);
    if (next === startIndex && Math.abs(rail.scrollLeft - held.scroll) > width * .2) next += Math.sign(rail.scrollLeft - held.scroll);
    delete rail.dataset.dragging;
    move(cancelled ? closest(rail) : next, cancelled);
  }

  function keys(event) {
    const active = destination.current ?? index.current;
    const next = { ArrowLeft: active - 1, ArrowRight: active + 1, Home: 0, End: slides.length - 1 }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    move(next, true);
  }

  const image = (suffix) => previews[`../assets/intro/${resolved}${suffix}.webp`];

  return <section className="intro-carousel" aria-label="Canto product preview" aria-roledescription="carousel">
    <div className="intro-carousel-track" ref={track} tabIndex={0} aria-label="Product slides"
      onScroll={syncPosition} onKeyDown={keys} onPointerDown={start} onPointerMove={drag}
      onPointerUp={finish} onPointerCancel={event => finish(event, true)} onLostPointerCapture={event => finish(event, true)}
      onWheel={event => stopFlight(event.currentTarget)}>
      {slides.map((slide, i) => <div className="intro-preview" data-feature={slide.id} key={slide.id}
        role="group" aria-roledescription="slide" aria-label={`${i + 1} of ${slides.length}: ${slide.title}`} aria-hidden={i !== current || undefined}>
        <picture>
          <source media="(max-width: 640px)" srcSet={image(`${slide.id === "workspace" ? "" : `-${slide.id}`}-mobile`)} width="375" height="464" />
          <img src={image(slide.id === "workspace" ? "" : `-${slide.id}`)} width="1200" height="560" draggable="false" loading={i ? "lazy" : "eager"}
            fetchPriority={i ? "low" : "high"} decoding="async" alt={slide.alt} />
        </picture>
      </div>)}
    </div>
    <div className="intro-carousel-controls intro-width">
      <p aria-live="polite"><span>{slides[current].title}</span><span className="intro-carousel-count">{current + 1} / {slides.length}</span></p>
      <div>
        <button type="button" aria-label="Previous slide" disabled={current === 0}
          onClick={event => move((destination.current ?? index.current) - 1, event.detail === 0)}>←</button>
        <button type="button" aria-label="Next slide" disabled={current === slides.length - 1}
          onClick={event => move((destination.current ?? index.current) + 1, event.detail === 0)}>→</button>
      </div>
    </div>
  </section>;
}
