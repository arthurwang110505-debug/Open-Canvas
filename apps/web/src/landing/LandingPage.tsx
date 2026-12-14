import {
  ArrowRight,
  BarChart3,
  Circle,
  Eye,
  Image as ImageIcon,
  Menu,
  MousePointer2,
  PenTool,
  Square,
  Type as TypeIcon,
  X,
} from 'lucide-react';
import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';

import { navigate } from '../router';
import { installBundledFonts } from '../fonts/install';
import './landing.css';
import posterArt from './showcase-poster.jpg';
import socialArt from './showcase-social.jpg';
import slideArt from './showcase-slide.jpg';

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

function scrollToSection(id: string): void {
  const target = document.getElementById(id);
  if (!target) return;
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  target.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
}

/** Adds `is-visible` to `.lp-reveal` elements as they scroll into view. */
function useReveal(): void {
  useEffect(() => {
    const nodes = Array.from(document.querySelectorAll('.lp-reveal'));
    if (!('IntersectionObserver' in window)) {
      for (const node of nodes) node.classList.add('is-visible');
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-visible');
            observer.unobserve(entry.target);
          }
        }
      },
      { rootMargin: '0px 0px -6% 0px', threshold: 0.06 },
    );
    for (const node of nodes) observer.observe(node);
    return () => observer.disconnect();
  }, []);
}

function useBundledFonts(): void {
  useEffect(() => {
    installBundledFonts();
  }, []);
}

function Wordmark({ className = '' }: { className?: string }) {
  return (
    <span className={`flex items-center gap-2.5 ${className}`}>
      <svg viewBox="0 0 32 32" className="size-6" fill="currentColor" aria-hidden="true">
        <rect x="5" y="5" width="12" height="12" rx="3" />
        <circle cx="21" cy="21" r="7" opacity="0.85" />
      </svg>
      <span className="text-[15px] font-semibold tracking-tight">OpenCanvas</span>
    </span>
  );
}

/* ------------------------------------------------------------------ */
/* Nav                                                                 */
/* ------------------------------------------------------------------ */

const NAV_SECTIONS = [
  { id: 'showcase', label: 'Work' },
  { id: 'features', label: 'Features' },
  { id: 'how-it-works', label: 'How it works' },
  { id: 'faq', label: 'FAQ' },
];

function LandingNav() {
  const [open, setOpen] = useState(false);
  return (
    <header className="lp-nav sticky top-0 z-50">
      <div className="mx-auto flex h-16 w-full max-w-5xl items-center justify-between px-5 sm:px-8">
        <button
          type="button"
          className="text-[#f3f1ec] transition-opacity hover:opacity-80"
          onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
          aria-label="OpenCanvas — back to top"
        >
          <Wordmark />
        </button>

        <nav aria-label="Landing sections" className="hidden items-center gap-1 lg:flex">
          {NAV_SECTIONS.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => scrollToSection(item.id)}
              className="rounded-full px-3 py-2 text-[13px] text-[#a09c93] transition-colors hover:text-[#f3f1ec]"
            >
              {item.label}
            </button>
          ))}
        </nav>

        <div className="hidden items-center gap-4 lg:flex">
          <button
            type="button"
            onClick={() => navigate({ name: 'login' })}
            className="text-[13px] text-[#a09c93] transition-colors hover:text-[#f3f1ec]"
          >
            Sign in
          </button>
          <button
            type="button"
            onClick={() => navigate({ name: 'dashboard' })}
            className="lp-btn-ink rounded-full px-4 py-2 text-[13px] font-semibold"
          >
            Open the app
          </button>
        </div>

        <button
          type="button"
          className="grid size-10 place-items-center rounded-full border border-[rgba(243,241,236,0.12)] lg:hidden"
          onClick={() => setOpen((value) => !value)}
          aria-expanded={open}
          aria-label={open ? 'Close menu' : 'Open menu'}
        >
          {open ? <X className="size-5" /> : <Menu className="size-5" />}
        </button>
      </div>

      {open ? (
        <div className="border-t border-[rgba(243,241,236,0.07)] px-5 py-4 lg:hidden">
          <nav aria-label="Landing sections" className="flex flex-col gap-1">
            {NAV_SECTIONS.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setOpen(false);
                  scrollToSection(item.id);
                }}
                className="rounded-lg px-3 py-2.5 text-left text-sm text-[#c9c5bc] hover:bg-[rgba(243,241,236,0.05)]"
              >
                {item.label}
              </button>
            ))}
            <div className="mt-3 flex items-center gap-3">
              <button
                type="button"
                onClick={() => navigate({ name: 'login' })}
                className="flex-1 rounded-full border border-[rgba(243,241,236,0.12)] px-4 py-2.5 text-sm"
              >
                Sign in
              </button>
              <button
                type="button"
                onClick={() => navigate({ name: 'dashboard' })}
                className="lp-btn-ink flex-1 rounded-full px-4 py-2.5 text-sm font-semibold"
              >
                Open the app
              </button>
            </div>
          </nav>
        </div>
      ) : null}
    </header>
  );
}

/* ------------------------------------------------------------------ */
/* Hero mockup (pure CSS product visual)                               */
/* ------------------------------------------------------------------ */

const TOOLBAR_ICONS = [MousePointer2, TypeIcon, Square, Circle, ImageIcon, PenTool, BarChart3];

function HeroMockup() {
  return (
    <figure className="mx-auto w-full max-w-[860px]">
      <div className="lp-mockup">
        <div className="bg-[#131316]">
          {/* Title bar */}
          <div className="flex items-center gap-3 border-b border-[rgba(243,241,236,0.07)] px-4 py-2.5">
            <span className="flex gap-1.5" aria-hidden="true">
              <span className="size-2.5 rounded-full bg-[rgba(243,241,236,0.18)]" />
              <span className="size-2.5 rounded-full bg-[rgba(243,241,236,0.18)]" />
              <span className="size-2.5 rounded-full bg-[rgba(243,241,236,0.18)]" />
            </span>
            <span className="mx-auto text-[11px] text-[#6b675f]">Untitled design — OpenCanvas</span>
          </div>

          <div className="flex">
            {/* Toolbar */}
            <div className="flex w-12 flex-col items-center gap-1.5 border-r border-[rgba(243,241,236,0.07)] py-3">
              {TOOLBAR_ICONS.map((Icon, index) => (
                <span
                  key={index}
                  className={`grid size-8 place-items-center rounded-lg ${
                    index === 0 ? 'bg-[rgba(243,241,236,0.12)] text-[#f3f1ec]' : 'text-[#6b675f]'
                  }`}
                >
                  <Icon className="size-4" aria-hidden="true" />
                </span>
              ))}
            </div>

            {/* Canvas */}
            <div className="relative flex-1 bg-[#1b1b1f] p-5 sm:p-7">
              <div className="relative mx-auto aspect-[4/3] w-full max-w-[430px] overflow-hidden rounded-md bg-[#202024] shadow-[0_18px_50px_rgba(0,0,0,0.45)]">
                {/* The artwork being designed: poster shapes. */}
                <div className="absolute inset-0 bg-[#2b2140]" aria-hidden="true" />
                <div
                  className="absolute -right-8 -top-10 size-48 rounded-full"
                  style={{ background: '#8b5cf6', opacity: 0.85 }}
                  aria-hidden="true"
                />
                <div
                  className="absolute -bottom-12 -left-8 size-40 rounded-full"
                  style={{ background: '#e8a33d', opacity: 0.9 }}
                  aria-hidden="true"
                />
                <div
                  className="absolute right-6 top-10 h-24 w-20 rotate-12 rounded-[14px]"
                  style={{ background: '#c2434f' }}
                  aria-hidden="true"
                />
                {/* Headline bars */}
                <div className="absolute left-6 top-8 space-y-2" aria-hidden="true">
                  <div className="h-4 w-40 rounded-[3px] bg-[#f3f1ec]" />
                  <div className="h-4 w-28 rounded-[3px] bg-[#f3f1ec]/70" />
                  <div className="h-2 w-36 rounded-[3px] bg-[#f3f1ec]/35" />
                  <div className="h-2 w-24 rounded-[3px] bg-[#f3f1ec]/25" />
                </div>
                {/* Selected circle */}
                <div className="lp-selection absolute bottom-8 left-8 grid size-16 place-items-center rounded-full">
                  <span className="lp-handle -left-[5px] -top-[5px]" aria-hidden="true" />
                  <span className="lp-handle -right-[5px] -top-[5px]" aria-hidden="true" />
                  <span className="lp-handle -bottom-[5px] -left-[5px]" aria-hidden="true" />
                  <span className="lp-handle -bottom-[5px] -right-[5px]" aria-hidden="true" />
                </div>
                <span className="absolute bottom-[4.1rem] left-8 rounded-[4px] bg-[#f3f1ec] px-1.5 py-0.5 text-[9px] font-semibold text-[#17151a]">
                  Circle
                </span>
                <MousePointer2
                  className="absolute bottom-5 left-24 size-5 text-[#f3f1ec] drop-shadow-[0_2px_6px_rgba(0,0,0,0.5)]"
                  aria-hidden="true"
                  fill="currentColor"
                />
              </div>
            </div>

            {/* Layers panel */}
            <div className="hidden w-44 flex-col gap-2 border-l border-[rgba(243,241,236,0.07)] p-3 sm:flex">
              <p className="px-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-[#6b675f]">
                Layers
              </p>
              {[
                { name: 'Headline', color: '#f3f1ec' },
                { name: 'Circle', color: '#e8a33d' },
                { name: 'Ribbon', color: '#c2434f' },
                { name: 'Background', color: '#8b5cf6' },
              ].map((layer) => (
                <div
                  key={layer.name}
                  className="flex items-center gap-2 rounded-md border border-[rgba(243,241,236,0.06)] px-2 py-1.5"
                >
                  <Eye className="size-3 text-[#6b675f]" aria-hidden="true" />
                  <span
                    className="size-2.5 rounded-[2px]"
                    style={{ background: layer.color }}
                    aria-hidden="true"
                  />
                  <span className="truncate text-[11px] text-[#a09c93]">{layer.name}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
      <figcaption className="mt-3 text-center text-xs text-[#6b675f]">
        The editor, running entirely in your browser.
      </figcaption>
    </figure>
  );
}

/* ------------------------------------------------------------------ */
/* Hero                                                                */
/* ------------------------------------------------------------------ */

function Hero() {
  return (
    <section className="pb-16 pt-16 sm:pt-24">
      <div className="mx-auto grid w-full max-w-5xl items-center gap-12 px-5 sm:px-8 lg:grid-cols-[0.95fr_1.15fr]">
        <div>
          <p className="lp-eyebrow lp-reveal">Free · Open source · Works offline</p>
          <h1
            className="lp-display lp-reveal mt-5 text-[clamp(2.6rem,6.5vw,4.6rem)] leading-[1.02]"
            style={{ '--lp-reveal-delay': '80ms' } as CSSProperties}
          >
            Design anything.
            <br />
            <span className="lp-serif text-[#c9c5bc]">Own everything.</span>
          </h1>
          <p
            className="lp-reveal mt-6 max-w-md text-[17px] leading-relaxed text-[#a09c93]"
            style={{ '--lp-reveal-delay': '160ms' } as CSSProperties}
          >
            OpenCanvas is a design studio in your browser. Posters, social posts, presentations,
            animated videos, and print-ready PDFs. Free, offline, and yours to keep.
          </p>
          <div
            className="lp-reveal mt-8 flex flex-wrap items-center gap-5"
            style={{ '--lp-reveal-delay': '240ms' } as CSSProperties}
          >
            <button
              type="button"
              onClick={() => navigate({ name: 'dashboard' })}
              className="lp-btn-ink rounded-full px-7 py-3.5 text-[15px] font-semibold"
            >
              Start designing
            </button>
            <button
              type="button"
              onClick={() => scrollToSection('showcase')}
              className="lp-arrow-link flex items-center gap-1.5 text-[15px]"
            >
              See what it can do
              <ArrowRight className="size-4" aria-hidden="true" />
            </button>
          </div>
          <p
            className="lp-reveal mt-5 text-sm text-[#6b675f]"
            style={{ '--lp-reveal-delay': '300ms' } as CSSProperties}
          >
            Free and open source. Nothing to install.
          </p>
        </div>

        <div className="lp-reveal" style={{ '--lp-reveal-delay': '200ms' } as CSSProperties}>
          <HeroMockup />
        </div>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Ticker                                                              */
/* ------------------------------------------------------------------ */

const TICKER_ITEMS = [
  'Posters',
  'Social posts',
  'Presentations',
  'Animated videos',
  'Logos',
  'Flyers',
  'Charts',
  'QR codes',
  'Photo grids',
  'Invitations',
  'Moodboards',
  'Custom fonts',
  'Version history',
  'Print-ready PDFs',
  'Offline editing',
];

function TickerSection() {
  const doubled = [...TICKER_ITEMS, ...TICKER_ITEMS];
  return (
    <section className="border-y border-[rgba(243,241,236,0.07)] py-5">
      <div className="lp-marquee" aria-hidden="true">
        <div className="lp-marquee-track">
          {doubled.map((item, index) => (
            <span key={`${item}-${index}`} className="lp-ticker-item">
              {item}
            </span>
          ))}
        </div>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Showcase                                                            */
/* ------------------------------------------------------------------ */

const SHOWCASE = [
  {
    art: posterArt,
    alt: 'An art poster clipped to a studio wall in warm daylight',
    kind: 'Print',
    note: 'Posters and flyers with bleed and crop marks.',
  },
  {
    art: socialArt,
    alt: 'A hand holding a phone showing a bold square graphic on a cafe table',
    kind: 'Social',
    note: 'Any size, exported and ready to post.',
  },
  {
    art: slideArt,
    alt: 'A laptop and projector showing a minimal slide in a meeting room',
    kind: 'Slides',
    note: 'Present live, or export to PowerPoint and PDF.',
  },
];

function ShowcaseSection() {
  return (
    <section id="showcase" className="mx-auto w-full max-w-5xl scroll-mt-24 px-5 py-24 sm:px-8">
      <div className="lp-reveal max-w-xl">
        <p className="lp-chapter-label">Work</p>
        <h2 className="lp-display mt-4 text-[clamp(1.9rem,4vw,2.75rem)] leading-[1.1]">
          What you can make
        </h2>
        <p className="mt-4 text-[15px] leading-relaxed text-[#a09c93]">
          Print, social, and slides. Start from scratch or from a template.
        </p>
      </div>

      <div className="mt-10 grid gap-5 sm:grid-cols-3">
        {SHOWCASE.map((item, index) => (
          <figure
            key={item.kind}
            className="lp-reveal"
            style={{ '--lp-reveal-delay': `${index * 110}ms` } as CSSProperties}
          >
            <div className="overflow-hidden rounded-lg border border-[rgba(243,241,236,0.09)]">
              <img
                src={item.art}
                alt={item.alt}
                loading="lazy"
                className="aspect-[3/4] w-full object-cover transition-transform duration-700 ease-out hover:scale-[1.03]"
              />
            </div>
            <figcaption className="mt-3">
              <h3 className="text-[15px] font-semibold">{item.kind}</h3>
              <p className="mt-1 text-[13px] leading-relaxed text-[#a09c93]">{item.note}</p>
            </figcaption>
          </figure>
        ))}
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Chapters (features)                                                 */
/* ------------------------------------------------------------------ */

function MiniStack() {
  return (
    <div className="relative h-44" aria-hidden="true">
      <div className="absolute left-4 top-8 h-28 w-40 -rotate-6 rounded-md border border-[rgba(243,241,236,0.14)] bg-[#232127]" />
      <div className="absolute left-14 top-3 h-28 w-40 rotate-3 rounded-md border border-[rgba(243,241,236,0.14)] bg-[#2a2333]" />
      <div className="absolute left-24 top-9 h-28 w-44 -rotate-1 rounded-md border border-[rgba(243,241,236,0.2)] bg-[#1b1b1f] p-4">
        <div className="h-3.5 w-24 rounded-[3px] bg-[#f3f1ec]/85" />
        <div className="mt-2 h-2 w-16 rounded-[3px] bg-[#f3f1ec]/35" />
        <div className="mt-4 flex gap-1.5">
          <span className="size-4 rounded-[3px] bg-[#e8a33d]" />
          <span className="size-4 rounded-[3px] bg-[#8b5cf6]" />
          <span className="size-4 rounded-[3px] bg-[#c2434f]" />
        </div>
      </div>
    </div>
  );
}

function MiniTimeline() {
  return (
    <div className="space-y-3 py-2" aria-hidden="true">
      {[
        { w: '82%', c: '#8b5cf6', label: 'Fade in' },
        { w: '58%', c: '#e8a33d', label: 'Slide' },
        { w: '70%', c: '#c2434f', label: 'Pop' },
        { w: '44%', c: '#f3f1ec', label: 'Hold' },
      ].map((row) => (
        <div key={row.label} className="flex items-center gap-3">
          <span className="w-14 text-[10px] uppercase tracking-[0.12em] text-[#6b675f]">
            {row.label}
          </span>
          <div className="h-6 rounded-[4px]" style={{ width: row.w, background: `${row.c}22` }}>
            <div
              className="h-full rounded-[4px]"
              style={{ width: '62%', background: row.c, opacity: 0.8 }}
            />
          </div>
        </div>
      ))}
      <p className="pt-1 text-xs text-[#6b675f]">MP4 · PDF · PPTX · SVG · PNG · JPG</p>
    </div>
  );
}

function MiniTypeAndChart() {
  return (
    <div className="flex items-center gap-8" aria-hidden="true">
      <div className="flex items-baseline gap-3">
        <span className="lp-display text-6xl leading-none text-[#f3f1ec]/90">Aa</span>
        <div className="space-y-1">
          <p className="lp-serif text-xl text-[#c9c5bc]">Instrument</p>
          <p className="text-xs text-[#6b675f]">or upload your own</p>
        </div>
      </div>
      <div className="flex flex-1 items-end gap-2">
        {[38, 64, 46, 88, 58, 74, 40].map((height, index) => (
          <div
            key={index}
            className="flex-1 rounded-t-[3px]"
            style={{
              height: `${height}%`,
              minHeight: '12px',
              background: index === 3 ? '#e8a33d' : 'rgba(243,241,236,0.22)',
            }}
          />
        ))}
      </div>
    </div>
  );
}

const CHAPTERS: {
  label: string;
  title: string;
  body: string;
  visual: ReactNode;
}[] = [
  {
    label: 'The editor',
    title: 'A proper editing canvas.',
    body: 'Layers, snapping, gradients, and unlimited undo. Photo filters and retouching when a picture needs it. Text stays text and shapes stay shapes, so every file stays editable until the last export.',
    visual: <MiniStack />,
  },
  {
    label: 'Motion & export',
    title: 'Animate it, then take it anywhere.',
    body: 'Per-element animation, page transitions, and exact timing. Export an MP4 when it moves, or a PDF, PowerPoint, SVG, PNG, or JPG when it does not. Print-ready PDFs include bleed and crop marks.',
    visual: <MiniTimeline />,
  },
  {
    label: 'Type & data',
    title: 'The details are the design.',
    body: 'A curated font library, or upload your own and it embeds into every export. Seven chart types with a real data editor, styled tables, and QR codes that stay editable.',
    visual: <MiniTypeAndChart />,
  },
];

function FeaturesSection() {
  return (
    <section id="features" className="mx-auto w-full max-w-5xl scroll-mt-24 px-5 py-24 sm:px-8">
      <div className="lp-reveal max-w-xl">
        <p className="lp-chapter-label">Features</p>
        <h2 className="lp-display mt-4 text-[clamp(1.9rem,4vw,2.75rem)] leading-[1.1]">
          Everything you need to finish the job.
        </h2>
      </div>

      <div className="mt-14 space-y-20">
        {CHAPTERS.map((chapter, index) => (
          <article
            key={chapter.label}
            className="lp-reveal grid items-center gap-10 lg:grid-cols-2"
          >
            <div className={index % 2 === 1 ? 'lg:order-2' : ''}>
              <p className="lp-chapter-label">{chapter.label}</p>
              <h3 className="lp-display mt-3 text-[clamp(1.45rem,2.6vw,1.95rem)] leading-[1.15]">
                {chapter.title}
              </h3>
              <p className="mt-4 max-w-md text-[15px] leading-relaxed text-[#a09c93]">
                {chapter.body}
              </p>
            </div>
            <div className={`lp-visual ${index % 2 === 1 ? 'lg:order-1' : ''}`}>
              {chapter.visual}
            </div>
          </article>
        ))}
      </div>

      {/* The rest, as a plain list. */}
      <dl className="lp-reveal mt-20">
        {[
          {
            term: 'Presentation mode',
            detail: 'Speaker notes, a talk timer, autoplay, and clickable links.',
          },
          {
            term: 'Templates',
            detail: 'Posters, posts, decks, and more to start from.',
          },
          {
            term: 'Version history',
            detail: 'Named checkpoints you can return to.',
          },
          {
            term: 'Local-first',
            detail: 'No account required. Designs live in your browser and work offline.',
          },
          {
            term: 'Cloud sync',
            detail: 'Optional. Sync through your own Firebase project with Google sign-in.',
          },
        ].map((item) => (
          <div key={item.term} className="lp-cap-row">
            <dt>{item.term}</dt>
            <dd>{item.detail}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Steps                                                               */
/* ------------------------------------------------------------------ */

const STEPS = [
  {
    number: '01',
    title: 'Open a canvas',
    body: 'Start blank, pick a size, or open a template.',
  },
  {
    number: '02',
    title: 'Design it',
    body: 'Charts, tables, fonts, filters, frames. Everything stays editable.',
  },
  {
    number: '03',
    title: 'Ship it',
    body: 'Animate, present live, or export the file you need.',
  },
];

function HowItWorksSection() {
  return (
    <section
      id="how-it-works"
      className="mx-auto w-full max-w-5xl scroll-mt-24 border-t border-[rgba(243,241,236,0.07)] px-5 py-24 sm:px-8"
    >
      <div className="lp-reveal max-w-xl">
        <p className="lp-chapter-label">How it works</p>
        <h2 className="lp-display mt-4 text-[clamp(1.9rem,4vw,2.75rem)] leading-[1.1]">
          From blank canvas to finished file.
        </h2>
      </div>

      <ol className="mt-12 grid gap-10 md:grid-cols-3">
        {STEPS.map((step, index) => (
          <li
            key={step.number}
            className="lp-reveal"
            style={{ '--lp-reveal-delay': `${index * 110}ms` } as CSSProperties}
          >
            <p className="lp-step-num" aria-hidden="true">
              {step.number}
            </p>
            <h3 className="mt-4 text-lg font-semibold tracking-tight">{step.title}</h3>
            <p className="mt-2 max-w-xs text-[15px] leading-relaxed text-[#a09c93]">{step.body}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Statement + FAQ                                                     */
/* ------------------------------------------------------------------ */

function StatementStrip() {
  return (
    <section className="border-y border-[rgba(243,241,236,0.07)] py-6">
      <p className="mx-auto max-w-5xl px-5 text-center text-[13px] tracking-[0.06em] text-[#6b675f] sm:px-8">
        Free
        <span className="mx-3 text-[#a09c93]">·</span>
        No account required
        <span className="mx-3 text-[#a09c93]">·</span>
        No watermarks
        <span className="mx-3 text-[#a09c93]">·</span>
        Standard file formats
        <span className="mx-3 text-[#a09c93]">·</span>
        Works offline
        <span className="mx-3 text-[#a09c93]">·</span>
        Open source
      </p>
    </section>
  );
}

const FAQS = [
  {
    q: 'Is OpenCanvas really free?',
    a: 'Yes. Free and open source, with no tiers, watermarks, or export limits. There is no paid plan waiting behind the export button.',
  },
  {
    q: 'Do I need an account?',
    a: 'No. OpenCanvas is local-first: you can design, export, and present without ever signing in. An account only exists to power the optional cloud sync.',
  },
  {
    q: 'Where do my designs live?',
    a: "In your browser's local database, on your device. Export portable .opencanvas files whenever you like, or turn on cloud sync through your own Firebase project with Google or email sign-in.",
  },
  {
    q: 'Does it work offline?',
    a: 'Yes. Once the app has loaded it runs with no connection. Cloud sync simply catches up when you are back online.',
  },
  {
    q: 'Can teams collaborate in real time?',
    a: 'Not yet. Live multiplayer editing and comments are on the roadmap. Today you can exchange .opencanvas files or use the same-browser preview link.',
  },
  {
    q: 'What about AI design tools?',
    a: 'Planned, not shipped. When they arrive they will be opt-in, and the app will always disclose exactly what is sent to which provider before anything leaves your device.',
  },
];

function FaqSection() {
  return (
    <section id="faq" className="mx-auto w-full max-w-3xl scroll-mt-24 px-5 py-24 sm:px-8">
      <div className="lp-reveal">
        <p className="lp-chapter-label">FAQ</p>
        <h2 className="lp-display mt-4 text-[clamp(1.9rem,4vw,2.75rem)] leading-[1.1]">
          Straight answers.
        </h2>
      </div>

      <div className="lp-faq mt-10">
        {FAQS.map((faq, index) => (
          <details
            key={faq.q}
            className="lp-reveal border-t border-[rgba(243,241,236,0.09)]"
            style={{ '--lp-reveal-delay': `${index * 70}ms` } as CSSProperties}
          >
            <summary className="flex items-center justify-between gap-4 py-5 text-[15px] font-semibold">
              {faq.q}
              <span className="lp-faq-chevron text-lg" aria-hidden="true">
                +
              </span>
            </summary>
            <p className="pb-6 text-[15px] leading-relaxed text-[#a09c93]">{faq.a}</p>
          </details>
        ))}
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Final CTA + footer                                                  */
/* ------------------------------------------------------------------ */

function FinalCta() {
  return (
    <section className="px-5 pb-28 pt-8 sm:px-8">
      <div className="lp-reveal mx-auto max-w-3xl text-center">
        <h2 className="lp-display text-[clamp(2.2rem,5.5vw,3.6rem)] leading-[1.05]">
          Start with a <span className="lp-serif text-[#c9c5bc]">blank canvas.</span>
        </h2>
        <button
          type="button"
          onClick={() => navigate({ name: 'dashboard' })}
          className="lp-btn-ink mt-8 rounded-full px-8 py-4 text-[15px] font-semibold"
        >
          Start designing
        </button>
        <p className="mt-4 text-sm text-[#6b675f]">
          No sign-up. It opens straight to the editor.
        </p>
      </div>
    </section>
  );
}

function LandingFooter() {
  return (
    <footer className="border-t border-[rgba(243,241,236,0.07)] pb-10 pt-14">
      <div className="mx-auto grid w-full max-w-5xl gap-10 px-5 sm:px-8 md:grid-cols-[1.4fr_1fr_1fr]">
        <div>
          <Wordmark />
          <p className="mt-4 max-w-xs text-sm leading-relaxed text-[#6b675f]">
            Free, open-source design software. Your work stays yours.
          </p>
          <a
            href="https://github.com/arthurwang110505-debug/Open-Canvas"
            target="_blank"
            rel="noreferrer"
            className="lp-link mt-4 inline-flex items-center gap-1.5 text-sm"
          >
            Source on GitHub
            <ArrowRight className="size-3.5" aria-hidden="true" />
          </a>
        </div>

        <nav aria-label="Product links">
          <h3 className="text-xs font-semibold uppercase tracking-[0.16em] text-[#6b675f]">
            Product
          </h3>
          <ul className="mt-4 space-y-2.5 text-sm">
            <li>
              <button type="button" className="lp-link" onClick={() => navigate({ name: 'dashboard' })}>
                Open the app
              </button>
            </li>
            <li>
              <button type="button" className="lp-link" onClick={() => navigate({ name: 'login' })}>
                Sign in
              </button>
            </li>
            <li>
              <button type="button" className="lp-link" onClick={() => scrollToSection('showcase')}>
                Work
              </button>
            </li>
            <li>
              <button type="button" className="lp-link" onClick={() => scrollToSection('features')}>
                Features
              </button>
            </li>
          </ul>
        </nav>

        <nav aria-label="Resource links">
          <h3 className="text-xs font-semibold uppercase tracking-[0.16em] text-[#6b675f]">
            Resources
          </h3>
          <ul className="mt-4 space-y-2.5 text-sm">
            <li>
              <button type="button" className="lp-link" onClick={() => scrollToSection('how-it-works')}>
                How it works
              </button>
            </li>
            <li>
              <button type="button" className="lp-link" onClick={() => scrollToSection('faq')}>
                FAQ
              </button>
            </li>
            <li>
              <a
                href="https://github.com/arthurwang110505-debug/Open-Canvas/blob/main/docs/roadmap.md"
                target="_blank"
                rel="noreferrer"
                className="lp-link"
              >
                Roadmap
              </a>
            </li>
          </ul>
        </nav>
      </div>

      <div className="mx-auto mt-12 flex w-full max-w-5xl flex-wrap items-center justify-between gap-3 border-t border-[rgba(243,241,236,0.06)] px-5 pt-6 text-xs text-[#6b675f] sm:px-8">
        <p>© {new Date().getFullYear()} OpenCanvas. Free and open source.</p>
        <p>Local-first by design. No trackers.</p>
      </div>
    </footer>
  );
}

/* ------------------------------------------------------------------ */
/* Page                                                                */
/* ------------------------------------------------------------------ */

/**
 * The marketing homepage (`#/`). Pure presentation — the editor lives behind
 * "Open the app" (`#/app`). All scroll navigation is button-driven because hash
 * anchors would collide with the hash router.
 */
export function LandingPage() {
  useReveal();
  useBundledFonts();

  return (
    <div className="lp-page">
      <LandingNav />
      <main>
        <Hero />
        <TickerSection />
        <ShowcaseSection />
        <FeaturesSection />
        <HowItWorksSection />
        <StatementStrip />
        <FaqSection />
        <FinalCta />
      </main>
      <LandingFooter />
    </div>
  );
}
