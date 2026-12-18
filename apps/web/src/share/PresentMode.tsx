import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { renderPageToSvg } from '@opencanvas/export';
import type { DesignDocument, PageTransition } from '@opencanvas/document';
import { Button } from '@opencanvas/ui';
import { ChevronLeft, ChevronRight, Pause, Play, X } from 'lucide-react';

interface Props {
  /** Resolves image assets for cloud-loaded shares; local shares render without one. */
  resolveImageHref?: (asset: ImageAsset) => Promise<string>;
  document: DesignDocument;
  initialPageIndex?: number;
  onClose: () => void;
  /**
   * Editor context only: lets the presenter change the displayed page's transition (stored in
   * the document, one undoable step). The read-only share viewer passes nothing and the picker
   * is hidden — a viewer must not edit what it watches.
   */
  onSetTransition?: (pageId: string, transition: PageTransition | null) => void;
}

const ignoreError = () => undefined;

/** How one page gives way to the next while presenting. The document can override per page. */
const TRANSITION_OPTIONS: readonly { id: PageTransition; label: string }[] = [
  { id: 'none', label: 'None' },
  { id: 'fade', label: 'Fade' },
  { id: 'slide', label: 'Slide' },
];

/** Seconds a page stays on screen during autoplay when it has no duration of its own. */
export const DEFAULT_PRESENT_PAGE_SECONDS = 5;

function formatClock(totalSeconds: number): string {
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}

/**
 * Presenter view (Canva present mode): page transitions from the document, speaker notes for
 * the presenter's eyes only, a talk timer and hands-free autoplay. Entrance animations play;
 * a still download keeps the final frame.
 */
export function PresentMode({
  document: doc,
  initialPageIndex = 0,
  onClose,
  onSetTransition,
  resolveImageHref,
}: Props) {
  const [idx, setIdx] = useState(initialPageIndex);
  const [direction, setDirection] = useState<'next' | 'prev'>('next');
  const [showNotes, setShowNotes] = useState(false);
  const [showTimer, setShowTimer] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [autoplay, setAutoplay] = useState(false);
  // Rendered SVG is tagged with the page it belongs to, so switching pages shows a blank frame
  // until the next render resolves instead of clearing state inside the effect.
  const [rendered, setRendered] = useState<{ pageId: string; svg: string } | null>(null);
  // Set when the timer is switched on or reset (event handlers), never during render.
  const timerStart = useRef(0);

  const page = doc.pages[idx];
  const total = doc.pages.length;
  const svg = page && rendered?.pageId === page.id ? rendered.svg : null;
  const transition: PageTransition = page?.transition ?? 'fade';

  useEffect(() => {
    let cancelled = false;
    if (!page) return;
    void (async () => {
      // Animations are a playback concern: the presenter sees entrances, a still download does not
      // (the Video download records them frame by frame instead).
      const res = await renderPageToSvg(doc, { pageId: page.id, animations: true, resolveImageHref });
      if (!cancelled && res.ok) setRendered({ pageId: page.id, svg: res.value });
    })();
    return () => {
      cancelled = true;
    };
  }, [doc, page, resolveImageHref]);

  const goPrev = useCallback(() => {
    setDirection('prev');
    setIdx((i) => Math.max(0, i - 1));
  }, []);
  const goNext = useCallback(() => {
    setDirection('next');
    setIdx((i) => Math.min(total - 1, i + 1));
  }, [total]);

  // The talk timer ticks while presenter tools are on screen.
  useEffect(() => {
    if (!showTimer) return;
    const timer = setInterval(() => setElapsed(Math.floor((Date.now() - timerStart.current) / 1000)), 500);
    return () => clearInterval(timer);
  }, [showTimer]);

  // Autoplay hands off to the next page after the page's own duration (or the default).
  useEffect(() => {
    if (!autoplay || !page) return;
    const seconds = page.duration ?? DEFAULT_PRESENT_PAGE_SECONDS;
    const timer = setTimeout(() => {
      if (idx < total - 1) {
        setDirection('next');
        setIdx((i) => i + 1);
      } else {
        setAutoplay(false);
      }
    }, seconds * 1000);
    return () => clearTimeout(timer);
  }, [autoplay, idx, total, page]);

  const pageAnimation =
    transition === 'fade'
      ? 'animate-present-fade'
      : transition === 'slide'
        ? direction === 'next'
          ? 'animate-present-next'
          : 'animate-present-prev'
        : '';

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') goPrev();
      if (e.key === 'ArrowRight' || e.key === 'ArrowDown' || e.key === ' ') {
        e.preventDefault();
        goNext();
      }
      if (e.key === 'n' || e.key === 'N') setShowNotes((open) => !open);
      if (e.key === 't' || e.key === 'T') {
        setShowTimer((on) => {
          if (!on) {
            timerStart.current = Date.now();
            setElapsed(0);
          }
          return !on;
        });
      }
      if (e.key === 'a' || e.key === 'A') setAutoplay((on) => !on);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [goPrev, goNext, onClose]);

  // Enter fullscreen on mount
  useEffect(() => {
    const el = globalThis.document.documentElement;
    if (el.requestFullscreen) void el.requestFullscreen().catch(ignoreError);
    return () => {
      if (globalThis.document.fullscreenElement)
        void globalThis.document.exitFullscreen().catch(ignoreError);
    };
  }, []);

  const progress = useMemo(() => ((idx + 1) / total) * 100, [idx, total]);

  return (
    <div className="fixed inset-0 z-[60] flex flex-col bg-[#0a0a0a] text-white">
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-white/10 px-4 py-3">
        <p className="text-sm font-medium">
          {doc.name} — {idx + 1} / {total}
        </p>
        {onSetTransition && page ? (
          <div
            role="radiogroup"
            aria-label="Page transition"
            className="flex items-center gap-0.5 rounded-full bg-white/10 p-0.5"
          >
            {TRANSITION_OPTIONS.map((option) => (
              <button
                key={option.id}
                type="button"
                role="radio"
                aria-checked={transition === option.id}
                onClick={() => onSetTransition(page.id, option.id === 'fade' ? null : option.id)}
                className={`rounded-full px-2.5 py-1 text-xs font-medium transition-colors outline-none focus-visible:ring-2 focus-visible:ring-white/70 ${
                  transition === option.id ? 'bg-white text-black' : 'text-white/70 hover:text-white'
                }`}
              >
                {option.label}
              </button>
            ))}
          </div>
        ) : (
          <p className="text-xs text-white/50">Transition: {transition}</p>
        )}
        <div className="flex items-center gap-1.5">
          {showTimer ? (
            <button
              type="button"
              title="Reset timer"
              onClick={() => {
                timerStart.current = Date.now();
                setElapsed(0);
              }}
              className="rounded-full bg-white/10 px-2.5 py-1 font-mono text-xs text-white/90 outline-none focus-visible:ring-2 focus-visible:ring-white/70"
            >
              {formatClock(elapsed)}
            </button>
          ) : null}
          <Button
            variant="ghost"
            size="sm"
            aria-pressed={showNotes}
            className="rounded-full text-white/80 hover:bg-white/10 hover:text-white"
            onClick={() => setShowNotes((open) => !open)}
          >
            Notes
          </Button>
          <Button
            variant="ghost"
            size="sm"
            aria-pressed={showTimer}
            className="rounded-full text-white/80 hover:bg-white/10 hover:text-white"
            onClick={() =>
              setShowTimer((on) => {
                if (!on) {
                  timerStart.current = Date.now();
                  setElapsed(0);
                }
                return !on;
              })
            }
          >
            Timer
          </Button>
          <Button
            variant="ghost"
            size="sm"
            aria-pressed={autoplay}
            className="rounded-full text-white/80 hover:bg-white/10 hover:text-white"
            onClick={() => setAutoplay((on) => !on)}
          >
            {autoplay ? <Pause className="size-4" /> : <Play className="size-4" />}
            {autoplay ? 'Pause' : 'Play'}
          </Button>
          <span className="hidden text-xs text-white/60 lg:block">
            ← → pages · N notes · T timer · A autoplay · Esc exit
          </span>
          <Button
            variant="ghost"
            size="sm"
            className="rounded-full bg-white text-black hover:bg-white/90"
            onClick={onClose}
          >
            <X className="size-4" /> Exit
          </Button>
        </div>
      </div>

      <div className="relative flex flex-1 items-center justify-center overflow-hidden p-4 sm:p-8">
        <button
          type="button"
          aria-label="Previous page"
          onClick={goPrev}
          disabled={idx === 0}
          className="absolute left-2 top-1/2 z-10 grid size-10 -translate-y-1/2 place-items-center rounded-full bg-white/10 text-white backdrop-blur transition hover:bg-white/20 disabled:opacity-30 sm:left-6"
        >
          <ChevronLeft />
        </button>

        <div
          key={page?.id ?? 'empty'}
          className={`flex max-h-full max-w-full items-center justify-center ${pageAnimation}`}
        >
          {svg ? (
            <div
              className="max-h-[calc(100vh-120px)] max-w-[90vw] overflow-hidden rounded-xl bg-white shadow-2xl [&_svg]:h-auto [&_svg]:max-h-[calc(100vh-120px)] [&_svg]:w-auto [&_svg]:max-w-[90vw] [&_svg]:object-contain"
              dangerouslySetInnerHTML={{ __html: svg }}
            />
          ) : (
            <div className="grid place-items-center rounded-xl bg-white px-12 py-16 text-zinc-900">
              <p className="text-sm text-muted-foreground">Rendering…</p>
            </div>
          )}
        </div>

        <button
          type="button"
          aria-label="Next page"
          onClick={goNext}
          disabled={idx === total - 1}
          className="absolute right-2 top-1/2 z-10 grid size-10 -translate-y-1/2 place-items-center rounded-full bg-white/10 text-white backdrop-blur transition hover:bg-white/20 disabled:opacity-30 sm:right-6"
        >
          <ChevronRight />
        </button>
      </div>

      {showNotes ? (
        <div className="max-h-40 shrink-0 overflow-y-auto border-t border-white/10 bg-black/60 px-6 py-4">
          <p className="text-[11px] uppercase tracking-wide text-white/50">
            Speaker notes — visible to you only
          </p>
          <p className="mt-1 whitespace-pre-wrap text-sm text-white/90">
            {page?.notes?.trim() ? page.notes : 'No notes on this page.'}
          </p>
        </div>
      ) : null}

      <div className="h-1 w-full bg-white/10">
        <div className="h-full bg-white transition-all" style={{ width: `${progress}%` }} />
      </div>
    </div>
  );
}
