import {
  ArrowDown,
  ArrowRight,
  BarChart3,
  Check,
  Circle,
  Cloud,
  Download,
  Eye,
  FileText,
  Image as ImageIcon,
  Layers,
  Menu,
  MonitorSmartphone,
  MousePointer2,
  PenTool,
  Play,
  Presentation,
  QrCode,
  Shield,
  Sparkles,
  Square,
  Type as TypeIcon,
  WifiOff,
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
      <svg viewBox="0 0 32 32" className="size-7" fill="currentColor" aria-hidden="true">
        <rect x="5" y="5" width="12" height="12" rx="3" />
        <circle cx="21" cy="21" r="7" opacity="0.85" />
      </svg>
      <span className="text-[15px] font-semibold tracking-tight">OpenCanvas</span>
    </span>
  );
}

function Pill({ children }: { children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.04] px-4 py-1.5 text-xs font-medium text-[#c9c5e6]">
      <Sparkles className="size-3.5 text-[#fbbf24]" aria-hidden="true" />
      {children}
    </span>
  );
}

/* ------------------------------------------------------------------ */
/* Nav                                                                 */
/* ------------------------------------------------------------------ */

const NAV_SECTIONS = [
  { id: 'features', label: 'Features' },
  { id: 'showcase', label: 'Showcase' },
  { id: 'how-it-works', label: 'How it works' },
  { id: 'faq', label: 'FAQ' },
];

function LandingNav() {
  const [open, setOpen] = useState(false);
  return (
    <header className="lp-nav sticky top-0 z-50">
      <div className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between px-5 sm:px-8">
        <button
          type="button"
          className="text-white/90 transition-colors hover:text-white"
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
              className="rounded-full px-3.5 py-2 text-sm text-[#a5a1c2] transition-colors hover:bg-white/[0.06] hover:text-white"
            >
              {item.label}
            </button>
          ))}
        </nav>

        <div className="hidden items-center gap-2.5 lg:flex">
          <button
            type="button"
            onClick={() => navigate({ name: 'login' })}
            className="lp-btn-ghost rounded-full px-4 py-2 text-sm font-medium"
          >
            Sign in
          </button>
          <button
            type="button"
            onClick={() => navigate({ name: 'dashboard' })}
            className="lp-btn-primary rounded-full px-4.5 py-2 text-sm font-semibold"
          >
            Open the app
          </button>
        </div>

        <button
          type="button"
          className="grid size-10 place-items-center rounded-full border border-white/10 lg:hidden"
          onClick={() => setOpen((value) => !value)}
          aria-expanded={open}
          aria-label={open ? 'Close menu' : 'Open menu'}
        >
          {open ? <X className="size-5" /> : <Menu className="size-5" />}
        </button>
      </div>

      {open ? (
        <div className="border-t border-white/[0.07] px-5 py-4 lg:hidden">
          <nav aria-label="Landing sections" className="flex flex-col gap-1">
            {NAV_SECTIONS.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setOpen(false);
                  scrollToSection(item.id);
                }}
                className="rounded-xl px-3 py-2.5 text-left text-sm text-[#c9c5e6] hover:bg-white/[0.06]"
              >
                {item.label}
              </button>
            ))}
            <div className="mt-3 flex gap-2.5">
              <button
                type="button"
                onClick={() => navigate({ name: 'login' })}
                className="lp-btn-ghost flex-1 rounded-full px-4 py-2.5 text-sm font-medium"
              >
                Sign in
              </button>
              <button
                type="button"
                onClick={() => navigate({ name: 'dashboard' })}
                className="lp-btn-primary flex-1 rounded-full px-4 py-2.5 text-sm font-semibold"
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
    <div className="relative mx-auto w-full max-w-[880px]">
      <div className="lp-gradient-frame lp-mockup">
        <div className="overflow-hidden rounded-[1.45rem] bg-[#0c0c1a]">
          {/* Title bar */}
          <div className="flex items-center gap-3 border-b border-white/[0.07] px-4 py-2.5">
            <span className="flex gap-1.5" aria-hidden="true">
              <span className="size-2.5 rounded-full bg-[#fb7185]/80" />
              <span className="size-2.5 rounded-full bg-[#fbbf24]/80" />
              <span className="size-2.5 rounded-full bg-[#34d399]/80" />
            </span>
            <span className="mx-auto flex items-center gap-2 rounded-full border border-white/[0.07] bg-white/[0.04] px-3.5 py-1 text-[11px] text-[#8f8ab3]">
              <Shield className="size-3" aria-hidden="true" />
              works offline — no account
            </span>
          </div>

          <div className="flex">
            {/* Toolbar */}
            <div className="flex w-12 flex-col items-center gap-1.5 border-r border-white/[0.07] py-3">
              {TOOLBAR_ICONS.map((Icon, index) => (
                <span
                  key={index}
                  className={`grid size-8 place-items-center rounded-lg ${
                    index === 0 ? 'bg-[#6d45e8] text-white' : 'text-[#7d78a3]'
                  }`}
                >
                  <Icon className="size-4" aria-hidden="true" />
                </span>
              ))}
            </div>

            {/* Canvas */}
            <div className="relative flex-1 bg-[#101024] p-5 sm:p-7">
              <div className="relative mx-auto aspect-[4/3] w-full max-w-[430px] overflow-hidden rounded-xl bg-gradient-to-br from-[#1b1440] via-[#241a52] to-[#0f2038] shadow-[0_18px_50px_rgba(0,0,0,0.45)]">
                <div
                  className="absolute -right-10 -top-12 size-52 rounded-full opacity-80 blur-[2px]"
                  style={{ background: 'radial-gradient(circle at 35% 35%, #8b5cf6, transparent 70%)' }}
                  aria-hidden="true"
                />
                <div
                  className="absolute -bottom-14 -left-10 size-44 rounded-full opacity-70"
                  style={{ background: 'radial-gradient(circle at 60% 40%, #34d6ee, transparent 70%)' }}
                  aria-hidden="true"
                />
                {/* Coral ribbon */}
                <div
                  className="absolute right-6 top-10 h-24 w-20 rotate-12 rounded-[18px] opacity-90"
                  style={{ background: 'linear-gradient(160deg, #fb7185, #f472b6)' }}
                  aria-hidden="true"
                />
                {/* Headline bars */}
                <div className="absolute left-6 top-8 space-y-2" aria-hidden="true">
                  <div className="h-4 w-40 rounded-full bg-white/90" />
                  <div className="h-4 w-28 rounded-full bg-white/70" />
                  <div className="h-2.5 w-36 rounded-full bg-white/35" />
                  <div className="h-2.5 w-24 rounded-full bg-white/25" />
                </div>
                {/* Selected circle */}
                <div className="lp-selection absolute bottom-8 left-8 grid size-16 place-items-center rounded-full bg-[#fbbf24] shadow-[0_10px_28px_rgba(251,191,36,0.4)]">
                  <span className="lp-handle -left-[5px] -top-[5px]" aria-hidden="true" />
                  <span className="lp-handle -right-[5px] -top-[5px]" aria-hidden="true" />
                  <span className="lp-handle -bottom-[5px] -left-[5px]" aria-hidden="true" />
                  <span className="lp-handle -bottom-[5px] -right-[5px]" aria-hidden="true" />
                </div>
                <span className="absolute bottom-[4.1rem] left-8 rounded-md bg-[#34d6ee] px-1.5 py-0.5 text-[9px] font-semibold text-[#062a31]">
                  Circle
                </span>
                <MousePointer2
                  className="lp-cursor absolute bottom-5 left-24 size-5 text-white drop-shadow-[0_2px_6px_rgba(0,0,0,0.5)]"
                  aria-hidden="true"
                  fill="currentColor"
                />
              </div>
            </div>

            {/* Layers panel */}
            <div className="hidden w-44 flex-col gap-2 border-l border-white/[0.07] p-3 sm:flex">
              <p className="px-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-[#6f6a92]">
                Layers
              </p>
              {[
                { name: 'Headline', color: '#ffffff' },
                { name: 'Circle', color: '#fbbf24' },
                { name: 'Ribbon', color: '#fb7185' },
                { name: 'Background', color: '#8b5cf6' },
              ].map((layer) => (
                <div
                  key={layer.name}
                  className="flex items-center gap-2 rounded-lg border border-white/[0.06] bg-white/[0.03] px-2 py-1.5"
                >
                  <Eye className="size-3 text-[#6f6a92]" aria-hidden="true" />
                  <span
                    className="size-2.5 rounded-[3px]"
                    style={{ background: layer.color }}
                    aria-hidden="true"
                  />
                  <span className="truncate text-[11px] text-[#b9b4d8]">{layer.name}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Floating chips */}
      <div className="lp-chip-float absolute -right-2 top-14 hidden items-center gap-2.5 rounded-2xl border border-white/10 bg-[#12122a]/90 px-3.5 py-2.5 shadow-[0_16px_44px_rgba(0,0,0,0.45)] backdrop-blur sm:flex">
        <Download className="size-4 text-[#34d6ee]" aria-hidden="true" />
        <div className="text-left">
          <p className="text-[10px] uppercase tracking-[0.12em] text-[#6f6a92]">Export</p>
          <p className="text-xs font-semibold text-white">MP4 · PDF · PPTX · SVG</p>
        </div>
      </div>
      <div className="lp-chip-float-delayed absolute -left-2 bottom-16 hidden items-center gap-2.5 rounded-2xl border border-white/10 bg-[#12122a]/90 px-3.5 py-2.5 shadow-[0_16px_44px_rgba(0,0,0,0.45)] backdrop-blur sm:flex">
        <span className="grid size-6 place-items-center rounded-full bg-emerald-400/15">
          <Check className="size-3.5 text-emerald-300" aria-hidden="true" />
        </span>
        <div className="text-left">
          <p className="text-[10px] uppercase tracking-[0.12em] text-[#6f6a92]">Autosaved</p>
          <p className="text-xs font-semibold text-white">to your device</p>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Hero                                                                */
/* ------------------------------------------------------------------ */

function Hero() {
  return (
    <section className="relative overflow-hidden pb-20 pt-14 sm:pt-20">
      <div className="lp-aurora lp-aurora-a -left-24 -top-24" aria-hidden="true" />
      <div className="lp-aurora lp-aurora-b right-0 top-40" aria-hidden="true" />
      <div className="lp-aurora lp-aurora-c bottom-0 left-1/3" aria-hidden="true" />

      <div className="mx-auto grid w-full max-w-6xl items-center gap-14 px-5 sm:px-8 lg:grid-cols-[1.02fr_1.1fr]">
        <div className="text-center lg:text-left">
          <div className="lp-reveal">
            <Pill>Free · open source · works offline</Pill>
          </div>
          <h1
            className="lp-display lp-reveal mt-6 text-[clamp(2.7rem,7.2vw,5rem)] font-extrabold leading-[1.02]"
            style={{ '--lp-reveal-delay': '80ms' } as CSSProperties}
          >
            Design anything.
            <br />
            <span className="lp-gradient-text">Own everything.</span>
          </h1>
          <p
            className="lp-reveal mx-auto mt-6 max-w-xl text-[17px] leading-relaxed text-[#a5a1c2] lg:mx-0"
            style={{ '--lp-reveal-delay': '160ms' } as CSSProperties}
          >
            OpenCanvas is a free, open-source design studio in your browser — posters, social
            posts, presentations, animated videos and print-ready PDFs. Your files stay on your
            device, in formats you already own.
          </p>
          <div
            className="lp-reveal mt-8 flex flex-wrap items-center justify-center gap-3 lg:justify-start"
            style={{ '--lp-reveal-delay': '240ms' } as CSSProperties}
          >
            <button
              type="button"
              onClick={() => navigate({ name: 'dashboard' })}
              className="lp-btn-primary flex items-center gap-2 rounded-full px-7 py-3.5 text-[15px] font-semibold"
            >
              Start designing — free
              <ArrowRight className="size-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => scrollToSection('features')}
              className="lp-btn-ghost flex items-center gap-2 rounded-full px-7 py-3.5 text-[15px] font-medium"
            >
              Explore features
              <ArrowDown className="size-4" aria-hidden="true" />
            </button>
          </div>
          <p className="lp-reveal mt-5 text-sm text-[#6f6a92]" style={{ '--lp-reveal-delay': '300ms' } as CSSProperties}>
            No sign-up, no watermark, no install — it opens straight to the editor.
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
/* Marquee                                                             */
/* ------------------------------------------------------------------ */

const TICKER_KINDS = [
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
  'Brand kits',
];

const TICKER_TOOLS = [
  'Custom fonts',
  'Gradient text',
  'Image filters',
  'Layers',
  'Undo / redo',
  'Version history',
  'Speaker notes',
  'Print-ready PDFs',
  'PowerPoint export',
  'Offline editing',
  'Cloud sync',
  'Photo grids',
];

function Ticker({ items, reverse = false }: { items: string[]; reverse?: boolean }) {
  const doubled = [...items, ...items];
  return (
    <div className={`lp-marquee ${reverse ? 'lp-marquee-reverse' : ''}`} aria-hidden="true">
      <div className="lp-marquee-track">
        {doubled.map((item, index) => (
          <span
            key={`${item}-${index}`}
            className="inline-flex items-center gap-3 whitespace-nowrap rounded-full border border-white/[0.08] bg-white/[0.03] px-5 py-2 text-sm text-[#8f8ab3]"
          >
            <span className="size-1.5 rounded-full bg-[#8b5cf6]" />
            {item}
          </span>
        ))}
      </div>
    </div>
  );
}

function MarqueeSection() {
  return (
    <section className="space-y-3 border-y border-white/[0.06] bg-white/[0.015] py-8">
      <Ticker items={TICKER_KINDS} />
      <Ticker items={TICKER_TOOLS} reverse />
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Features bento                                                      */
/* ------------------------------------------------------------------ */

function MiniStack() {
  return (
    <div className="relative h-36" aria-hidden="true">
      <div className="absolute left-4 top-6 h-24 w-36 -rotate-6 rounded-xl border border-white/10 bg-gradient-to-br from-[#8b5cf6]/25 to-[#34d6ee]/10" />
      <div className="absolute left-12 top-3 h-24 w-36 rotate-3 rounded-xl border border-white/10 bg-gradient-to-br from-[#fb7185]/20 to-[#fbbf24]/10" />
      <div className="absolute left-20 top-8 h-24 w-36 -rotate-2 rounded-xl border border-white/[0.14] bg-[#16162e] p-3">
        <div className="h-3 w-20 rounded-full bg-white/80" />
        <div className="mt-2 h-2 w-14 rounded-full bg-white/35" />
        <div className="mt-3 flex gap-1.5">
          <span className="size-4 rounded-md bg-[#fbbf24]" />
          <span className="size-4 rounded-md bg-[#34d6ee]" />
          <span className="size-4 rounded-md bg-[#fb7185]" />
        </div>
      </div>
    </div>
  );
}

function MiniTimeline() {
  return (
    <div className="h-36 space-y-2.5 pt-2" aria-hidden="true">
      {[
        { w: '82%', c: '#8b5cf6', label: 'Fade in' },
        { w: '58%', c: '#34d6ee', label: 'Slide' },
        { w: '70%', c: '#fb7185', label: 'Pop' },
        { w: '44%', c: '#fbbf24', label: 'Hold' },
      ].map((row) => (
        <div key={row.label} className="flex items-center gap-2">
          <span className="w-12 text-[9px] uppercase tracking-[0.12em] text-[#6f6a92]">
            {row.label}
          </span>
          <div className="h-5 rounded-md" style={{ width: row.w, background: `${row.c}33` }}>
            <div className="h-full rounded-md" style={{ width: '62%', background: row.c, opacity: 0.85 }} />
          </div>
        </div>
      ))}
    </div>
  );
}

function MiniChart() {
  return (
    <div className="flex h-36 items-end gap-2.5 pt-3" aria-hidden="true">
      {[38, 64, 46, 88, 58, 74, 40].map((height, index) => (
        <div
          key={index}
          className="flex-1 rounded-t-lg"
          style={{
            height: `${height}%`,
            background:
              index === 3
                ? 'linear-gradient(180deg, #fbbf24, #f59e0b)'
                : 'linear-gradient(180deg, rgba(139,92,246,0.75), rgba(52,214,238,0.35))',
          }}
        />
      ))}
    </div>
  );
}

function MiniType() {
  return (
    <div className="flex h-36 items-center justify-center gap-5" aria-hidden="true">
      <span className="lp-display text-7xl font-extrabold leading-none text-white/90">Aa</span>
      <div className="space-y-1.5">
        <p className="lp-display text-lg font-bold text-[#c4b5fd]">Bricolage</p>
        <p className="text-sm text-[#8f8ab3]">Inter — body copy</p>
        <p className="text-sm italic text-[#8f8ab3]">Plus your own uploads</p>
      </div>
    </div>
  );
}

function MiniFormats() {
  return (
    <div className="flex h-36 flex-wrap content-center gap-2" aria-hidden="true">
      {['PNG', 'JPG', 'SVG', 'PDF', 'MP4', 'PPTX', 'print-ready'].map((format) => (
        <span
          key={format}
          className="rounded-full border border-white/10 bg-white/[0.05] px-3 py-1.5 text-xs font-semibold text-[#c9c5e6]"
        >
          {format}
        </span>
      ))}
    </div>
  );
}

function MiniOffline() {
  return (
    <div className="flex h-36 items-center justify-center gap-4" aria-hidden="true">
      <span className="grid size-16 place-items-center rounded-2xl border border-white/10 bg-white/[0.04]">
        <WifiOff className="size-7 text-[#34d6ee]" />
      </span>
      <ArrowRight className="size-5 text-[#6f6a92]" />
      <span className="grid size-16 place-items-center rounded-2xl border border-white/10 bg-white/[0.04]">
        <MonitorSmartphone className="size-7 text-[#c4b5fd]" />
      </span>
      <ArrowRight className="size-5 text-[#6f6a92]" />
      <span className="grid size-16 place-items-center rounded-2xl border border-emerald-300/20 bg-emerald-300/[0.07]">
        <Check className="size-7 text-emerald-300" />
      </span>
    </div>
  );
}

const FEATURES: {
  title: string;
  body: string;
  icon: typeof Sparkles;
  visual: ReactNode;
  wide?: boolean;
}[] = [
  {
    title: 'A real editing engine',
    body: 'Precision canvas with layers, snapping, gradients, photo filters and unlimited undo. Text stays text, shapes stay shapes — every element remains fully editable.',
    icon: Layers,
    visual: <MiniStack />,
    wide: true,
  },
  {
    title: 'Animate it. Export it. Everywhere.',
    body: 'Per-element motion, page transitions and precise timing — then export an MP4. Or ship a PDF, PowerPoint, SVG or pixel-perfect PNG.',
    icon: Play,
    visual: (
      <div className="grid items-center gap-4 sm:grid-cols-[1.2fr_1fr]">
        <MiniTimeline />
        <MiniFormats />
      </div>
    ),
    wide: true,
  },
  {
    title: 'Presentation-ready',
    body: 'Speaker notes, talk timer, autoplay and clickable hyperlinks — your deck works in the room, not just in the editor.',
    icon: Presentation,
    visual: null,
  },
  {
    title: 'Data that looks designed',
    body: 'Seven chart types with a real data editor, styled tables and crisp QR codes — all staying editable.',
    icon: BarChart3,
    visual: <MiniChart />,
  },
  {
    title: 'Typography with taste',
    body: 'Pair from a curated type library or upload your own fonts — embedded into exports so they render anywhere.',
    icon: TypeIcon,
    visual: <MiniType />,
    wide: true,
  },
  {
    title: 'Your device. Your rules.',
    body: 'Local-first: no account, works offline, everything saved in your browser. Want sync? Add optional cloud sync through your own Firebase project with Google sign-in.',
    icon: Shield,
    visual: <MiniOffline />,
    wide: true,
  },
];

function FeaturesSection() {
  return (
    <section id="features" className="mx-auto w-full max-w-6xl scroll-mt-24 px-5 py-24 sm:px-8">
      <div className="lp-reveal max-w-2xl">
        <p className="text-sm font-semibold uppercase tracking-[0.2em] text-[#8b5cf6]">Features</p>
        <h2 className="lp-display mt-4 text-[clamp(2rem,4.6vw,3.1rem)] font-extrabold leading-[1.08]">
          Everything a design studio does.
          <br />
          <span className="text-[#8f8ab3]">None of the lock-in.</span>
        </h2>
      </div>

      <div className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {FEATURES.map((feature, index) => (
          <article
            key={feature.title}
            className={`lp-card lp-reveal flex flex-col p-6 ${
              feature.wide ? 'lg:col-span-2' : ''
            }`}
            style={{ '--lp-reveal-delay': `${(index % 3) * 90}ms` } as CSSProperties}
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <span className="grid size-10 place-items-center rounded-xl border border-white/10 bg-white/[0.05] text-[#c4b5fd]">
                  <feature.icon className="size-5" aria-hidden="true" />
                </span>
                <h3 className="mt-4 text-xl font-semibold tracking-tight">{feature.title}</h3>
              </div>
            </div>
            <p className="mt-3 text-[15px] leading-relaxed text-[#a5a1c2]">{feature.body}</p>
            {feature.visual ? <div className="mt-5">{feature.visual}</div> : null}
            {feature.title === 'Presentation-ready' ? (
              <div className="mt-5 flex h-36 items-center gap-3" aria-hidden="true">
                <span className="grid size-14 place-items-center rounded-2xl border border-white/10 bg-white/[0.04]">
                  <Presentation className="size-6 text-[#34d6ee]" />
                </span>
                <div className="space-y-1.5">
                  <div className="flex items-center gap-1.5 rounded-full border border-white/10 px-2.5 py-1 text-[10px] text-[#c9c5e6]">
                    <span className="size-1.5 rounded-full bg-emerald-300" /> notes on · timer running
                  </div>
                  <div className="flex items-center gap-1.5 rounded-full border border-white/10 px-2.5 py-1 text-[10px] text-[#c9c5e6]">
                    <QrCode className="size-3" /> clickable links in Present mode
                  </div>
                </div>
              </div>
            ) : null}
          </article>
        ))}
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Showcase                                                            */
/* ------------------------------------------------------------------ */

const SHOWCASE = [
  { art: posterArt, alt: 'Abstract editorial poster artwork with violet and cyan gradients', kind: 'Posters & print', note: 'With bleed and crop marks when you print' },
  { art: socialArt, alt: 'Vibrant square social graphic with glossy 3D shapes', kind: 'Social content', note: 'Any canvas size, export-ready' },
  { art: slideArt, alt: 'Minimal dark presentation slide with a luminous ribbon', kind: 'Presentation decks', note: 'PowerPoint, PDF or on-stage present' },
];

function ShowcaseSection() {
  return (
    <section id="showcase" className="relative scroll-mt-24 overflow-hidden py-24">
      <div className="lp-aurora lp-aurora-b left-10 top-10" aria-hidden="true" />
      <div className="mx-auto w-full max-w-6xl px-5 sm:px-8">
        <div className="lp-reveal max-w-2xl">
          <p className="text-sm font-semibold uppercase tracking-[0.2em] text-[#34d6ee]">Showcase</p>
          <h2 className="lp-display mt-4 text-[clamp(2rem,4.6vw,3.1rem)] font-extrabold leading-[1.08]">
            Made for whatever <span className="lp-gradient-text">you're making</span>
          </h2>
          <p className="mt-4 text-[15px] leading-relaxed text-[#a5a1c2]">
            From a blank canvas or a head start — these are the kinds of work OpenCanvas is built
            for, start to finish.
          </p>
        </div>

        <div className="mt-12 grid gap-6 md:grid-cols-3">
          {SHOWCASE.map((item, index) => (
            <figure
              key={item.kind}
              className="lp-card lp-reveal group overflow-hidden p-0"
              style={{ '--lp-reveal-delay': `${index * 110}ms` } as CSSProperties}
            >
              <div className="relative aspect-[4/5] overflow-hidden">
                <img
                  src={item.art}
                  alt={item.alt}
                  loading="lazy"
                  className="h-full w-full object-cover transition-transform duration-700 ease-out group-hover:scale-[1.05]"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#07070f] via-transparent to-transparent opacity-80" aria-hidden="true" />
              </div>
              <figcaption className="p-5">
                <h3 className="text-lg font-semibold tracking-tight">{item.kind}</h3>
                <p className="mt-1 text-sm text-[#a5a1c2]">{item.note}</p>
              </figcaption>
            </figure>
          ))}
        </div>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* How it works                                                        */
/* ------------------------------------------------------------------ */

const STEPS = [
  {
    number: '01',
    title: 'Start from anything',
    body: 'Open a blank canvas, pick a size, or head-start from the template gallery — posters, posts, decks and more.',
    icon: Sparkles,
  },
  {
    number: '02',
    title: 'Design with real tools',
    body: 'Layers, gradients, photo filters, custom fonts, charts, tables and QR codes — a proper editor, not a toy.',
    icon: PenTool,
  },
  {
    number: '03',
    title: 'Animate and ship',
    body: 'Add motion and page timing, present it live, then export MP4, PDF, PowerPoint, SVG or print-ready files.',
    icon: Download,
  },
];

function HowItWorksSection() {
  return (
    <section id="how-it-works" className="mx-auto w-full max-w-6xl scroll-mt-24 px-5 py-24 sm:px-8">
      <div className="lp-reveal max-w-2xl">
        <p className="text-sm font-semibold uppercase tracking-[0.2em] text-[#fb7185]">How it works</p>
        <h2 className="lp-display mt-4 text-[clamp(2rem,4.6vw,3.1rem)] font-extrabold leading-[1.08]">
          Idea to export in three moves.
        </h2>
      </div>

      <ol className="mt-12 grid gap-5 md:grid-cols-3">
        {STEPS.map((step, index) => (
          <li
            key={step.number}
            className="lp-card lp-reveal relative p-7"
            style={{ '--lp-reveal-delay': `${index * 110}ms` } as CSSProperties}
          >
            <span
              className="lp-display absolute right-6 top-4 text-5xl font-extrabold text-white/[0.07]"
              aria-hidden="true"
            >
              {step.number}
            </span>
            <span className="grid size-11 place-items-center rounded-2xl border border-white/10 bg-white/[0.05] text-[#c4b5fd]">
              <step.icon className="size-5" aria-hidden="true" />
            </span>
            <h3 className="mt-5 text-xl font-semibold tracking-tight">{step.title}</h3>
            <p className="mt-2.5 text-[15px] leading-relaxed text-[#a5a1c2]">{step.body}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Values strip                                                        */
/* ------------------------------------------------------------------ */

const VALUES = [
  { icon: WifiOff, title: 'No account required', body: 'Open it and design. Sign-in exists only for optional cloud sync.' },
  { icon: FileText, title: 'Standard file formats', body: 'PNG, JPG, SVG, PDF, MP4, PowerPoint — plus the open .opencanvas format.' },
  { icon: Cloud, title: 'Optional cloud, yours', body: 'Sync through your own Firebase project with Google sign-in — or never.' },
  { icon: Shield, title: 'Free & open source', body: 'No tiers, no watermarks, no export limits. Your work is yours.' },
];

function ValuesSection() {
  return (
    <section className="border-y border-white/[0.06] bg-white/[0.015] py-16">
      <div className="mx-auto grid w-full max-w-6xl gap-6 px-5 sm:px-8 md:grid-cols-2 lg:grid-cols-4">
        {VALUES.map((value, index) => (
          <div
            key={value.title}
            className="lp-reveal flex items-start gap-3.5"
            style={{ '--lp-reveal-delay': `${index * 90}ms` } as CSSProperties}
          >
            <span className="grid size-10 shrink-0 place-items-center rounded-xl border border-white/10 bg-white/[0.04] text-[#34d6ee]">
              <value.icon className="size-5" aria-hidden="true" />
            </span>
            <div>
              <h3 className="font-semibold tracking-tight">{value.title}</h3>
              <p className="mt-1 text-sm leading-relaxed text-[#a5a1c2]">{value.body}</p>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* FAQ                                                                 */
/* ------------------------------------------------------------------ */

const FAQS = [
  {
    q: 'Is OpenCanvas really free?',
    a: 'Yes — free and open source, with no tiers, watermarks or export limits. There is no paid plan waiting behind the export button.',
  },
  {
    q: 'Do I need an account?',
    a: 'No. OpenCanvas is local-first: you can design, export and present without ever signing in. An account only exists to power the optional cloud sync.',
  },
  {
    q: 'Where do my designs live?',
    a: "In your browser's local database, on your device. Export portable .opencanvas files whenever you like — or turn on cloud sync, which mirrors your projects through your own Firebase project with Google or email sign-in.",
  },
  {
    q: 'Does it work offline?',
    a: 'Yes. Once the app has loaded, it runs with no connection — fonts, tools and storage are local. Cloud sync simply catches up whenever you are back online.',
  },
  {
    q: 'Can teams collaborate in real time?',
    a: 'Not yet — live multiplayer editing and comments are on the roadmap. Today, collaboration means exchanging .opencanvas files or using the same-browser preview link.',
  },
  {
    q: 'What about AI design tools?',
    a: 'Planned, not shipped. When they arrive they will be opt-in, and the app will always disclose exactly what is sent to which provider before anything leaves your device.',
  },
];

function FaqSection() {
  return (
    <section id="faq" className="mx-auto w-full max-w-3xl scroll-mt-24 px-5 py-24 sm:px-8">
      <div className="lp-reveal text-center">
        <p className="text-sm font-semibold uppercase tracking-[0.2em] text-[#fbbf24]">FAQ</p>
        <h2 className="lp-display mt-4 text-[clamp(2rem,4.6vw,3.1rem)] font-extrabold leading-[1.08]">
          Straight answers.
        </h2>
      </div>

      <div className="lp-faq mt-10 space-y-3">
        {FAQS.map((faq, index) => (
          <details
            key={faq.q}
            className="lp-reveal lp-card px-6 py-2"
            style={{ '--lp-reveal-delay': `${index * 70}ms` } as CSSProperties}
          >
            <summary className="flex items-center justify-between gap-4 py-4 text-[15px] font-semibold">
              {faq.q}
              <span className="lp-faq-chevron text-[#8b5cf6]" aria-hidden="true">
                +
              </span>
            </summary>
            <p className="pb-5 text-[15px] leading-relaxed text-[#a5a1c2]">{faq.a}</p>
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
    <section className="relative overflow-hidden pb-24 pt-8">
      <div className="lp-aurora lp-aurora-a left-1/4 top-0" aria-hidden="true" />
      <div className="mx-auto w-full max-w-4xl px-5 sm:px-8">
        <div className="lp-reveal lp-gradient-frame">
          <div className="rounded-[1.45rem] bg-[#0b0b18] px-8 py-16 text-center">
            <h2 className="lp-display text-[clamp(2.1rem,5vw,3.4rem)] font-extrabold leading-[1.06]">
              Your next design
              <br />
              <span className="lp-gradient-text">starts here.</span>
            </h2>
            <p className="mx-auto mt-5 max-w-md text-[15px] leading-relaxed text-[#a5a1c2]">
              Free forever, offline-first, and yours. All it takes is a canvas.
            </p>
            <button
              type="button"
              onClick={() => navigate({ name: 'dashboard' })}
              className="lp-btn-primary mt-8 inline-flex items-center gap-2 rounded-full px-8 py-4 text-[15px] font-semibold"
            >
              Start designing — free
              <ArrowRight className="size-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}

function LandingFooter() {
  return (
    <footer className="border-t border-white/[0.07] pb-10 pt-14">
      <div className="mx-auto grid w-full max-w-6xl gap-10 px-5 sm:px-8 md:grid-cols-[1.4fr_1fr_1fr]">
        <div>
          <Wordmark className="text-white/90" />
          <p className="mt-4 max-w-xs text-sm leading-relaxed text-[#8f8ab3]">
            A free, open-source design studio that respects your work — and your attention.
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
          <h3 className="text-sm font-semibold uppercase tracking-[0.16em] text-[#6f6a92]">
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
              <button type="button" className="lp-link" onClick={() => scrollToSection('features')}>
                Features
              </button>
            </li>
            <li>
              <button type="button" className="lp-link" onClick={() => scrollToSection('showcase')}>
                Showcase
              </button>
            </li>
          </ul>
        </nav>

        <nav aria-label="Resource links">
          <h3 className="text-sm font-semibold uppercase tracking-[0.16em] text-[#6f6a92]">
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

      <div className="mx-auto mt-12 flex w-full max-w-6xl flex-wrap items-center justify-between gap-3 border-t border-white/[0.06] px-5 pt-6 text-xs text-[#6f6a92] sm:px-8">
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
        <MarqueeSection />
        <FeaturesSection />
        <ShowcaseSection />
        <HowItWorksSection />
        <ValuesSection />
        <FaqSection />
        <FinalCta />
      </main>
      <LandingFooter />
    </div>
  );
}
