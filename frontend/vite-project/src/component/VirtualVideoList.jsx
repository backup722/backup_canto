import { defaultRangeExtractor, useWindowVirtualizer } from "@tanstack/react-virtual";
import { useLocation, useNavigationType } from "react-router-dom";
import { useCallback, useLayoutEffect, useMemo, useRef, useState } from "react";
import VideoCard from "./VideoCard";

const gap = 24;
const savedScroll = new Map();
const controls = 'button:not(:disabled), a[href], input:not(:disabled), [tabindex="0"]';
const cardAt = (list, index) => list?.querySelector(`[data-virtual-position="${index}"]`);

export default function VirtualVideoList({ owner, playlistId, filter, videoIds, viewButton }) {
  const { key: locationKey } = useLocation();
  const restoreOnMount = useNavigationType() === "POP";
  const routeKey = JSON.stringify([owner, locationKey, playlistId, filter]);
  const list = useRef(null);
  const [returnScroll] = useState(() => restoreOnMount ? savedScroll.get(routeKey) : undefined);
  const [layout, setLayout] = useState({ columns: 1, margin: 0 });
  const [focused, setFocused] = useState(null);
  const [pins, setPins] = useState({ ids: [], columns: null });
  const [destination, setDestination] = useState(null);
  const columns = pins.columns ?? layout.columns;
  const { margin } = layout;
  const indices = useMemo(() => new Map(videoIds.map((id, index) => [id, index])), [videoIds]);
  const pinAction = useCallback((id, pin) => {
    const currentColumns = Number(list.current?.style.getPropertyValue("--video-columns")) || 1;
    setPins(previous => {
      const contains = previous.ids.includes(id);
      if (pin === contains) return previous;
      const ids = pin ? [...previous.ids, id] : previous.ids.filter(item => item !== id);
      return { ids, columns: ids.length ? previous.columns ?? currentColumns : null };
    });
  }, []);

  useLayoutEffect(() => {
    const element = list.current;
    const measure = () => {
      const rect = element.getBoundingClientRect();
      const minWidth = Number.parseFloat(getComputedStyle(element).getPropertyValue('--video-grid-min')) || 320;
      const columns = Math.max(1, Math.floor((rect.width + gap) / (minWidth + gap)));
      const margin = Math.round(rect.top + window.scrollY);
      setLayout(previous => previous.columns === columns && previous.margin === margin ? previous : { columns, margin });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    observer.observe(element.parentElement);
    window.addEventListener("resize", measure);
    return () => { observer.disconnect(); window.removeEventListener("resize", measure); };
  }, []);

  const rangeExtractor = useCallback(range => {
    const rows = new Set(defaultRangeExtractor(range));
    for (const id of [focused, destination?.id, ...pins.ids]) {
      const index = indices.get(id);
      if (index !== undefined) rows.add(Math.floor(index / columns));
    }
    return [...rows].sort((a, b) => a - b);
  }, [columns, destination, focused, indices, pins.ids]);
  const rowKey = useCallback(index => videoIds[index * columns], [columns, videoIds]);
  const virtual = useWindowVirtualizer({
    initialOffset: () => returnScroll ?? window.scrollY,
    count: Math.ceil(videoIds.length / columns),
    getItemKey: rowKey,
    estimateSize: () => 420,
    scrollMargin: margin,
    gap,
    overscan: 2,
    rangeExtractor,
    useFlushSync: false,
  });

  useLayoutEffect(() => {
    const save = () => {
      savedScroll.delete(routeKey);
      savedScroll.set(routeKey, window.scrollY);
      if (savedScroll.size > 24) savedScroll.delete(savedScroll.keys().next().value);
    };
    window.addEventListener("scroll", save, { passive: true });
    return () => window.removeEventListener("scroll", save);
  }, [routeKey]);

  useLayoutEffect(() => {
    if (returnScroll === undefined) return;
    const frame = requestAnimationFrame(() => window.scrollTo({ top: returnScroll, behavior: "instant" }));
    return () => cancelAnimationFrame(frame);
  }, [returnScroll]);

  useLayoutEffect(() => {
    if (!destination) return;
    const frame = requestAnimationFrame(() => {
      const index = indices.get(destination.id);
      const target = index === undefined ? null : cardAt(list.current, index);
      const elements = target?.querySelectorAll(controls);
      const control = elements?.[destination.back ? elements.length - 1 : 0];
      if (control) {
        virtual.scrollToIndex(Math.floor(index / columns), { align: 'auto' });
        control.focus({ preventScroll: true });
      } else {
        viewButton.current?.focus();
      }
      setDestination(null);
    });
    return () => cancelAnimationFrame(frame);
  }, [columns, destination, indices, viewButton, virtual]);

  useLayoutEffect(() => {
    if (focused && !indices.has(focused) && document.activeElement === document.body) {
      viewButton.current?.focus({ preventScroll: true });
    }
  }, [focused, indices, viewButton]);

  const tabAcrossGap = event => {
    if (event.key !== "Tab" || event.altKey || event.ctrlKey || event.metaKey || event.defaultPrevented) return;
    const card = event.target.closest("[data-virtual-position]");
    if (!card) return;
    const elements = card.querySelectorAll(controls);
    const back = event.shiftKey;
    if (event.target !== elements[back ? 0 : elements.length - 1]) return;
    const next = Number(card.dataset.virtualPosition) + (back ? -1 : 1);
    if (next < 0 || next >= videoIds.length || cardAt(list.current, next)) return;
    event.preventDefault();
    setDestination({ id: videoIds[next], back });
  };

  return <div ref={list} role="list" aria-label="Playlist videos" className="virtual-video-list mb-12"
    style={{ height: virtual.getTotalSize(), "--video-columns": columns }}
    onFocusCapture={event => {
      const card = event.target.closest("[data-virtual-position]");
      if (card) setFocused(videoIds[Number(card.dataset.virtualPosition)]);
    }}
    onBlurCapture={event => { if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setFocused(null); }}
    onKeyDown={tabAcrossGap}>
    {virtual.getVirtualItems().map(row => {
      const start = row.index * columns;
      return <div key={row.key} ref={virtual.measureElement} data-index={row.index} role="presentation"
        className="virtual-video-row" style={{ transform: `translateY(${row.start - margin}px)` }}>
        {videoIds.slice(start, start + columns).map((videoId, offset) =>
          <div key={videoId} role="listitem" data-virtual-position={start + offset}
            aria-posinset={start + offset + 1} aria-setsize={videoIds.length}>
            <VideoCard videoId={videoId} playlistId={playlistId} onActionPin={pinAction} />
          </div>)}
      </div>;
    })}
  </div>;
}
