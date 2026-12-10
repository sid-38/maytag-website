import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import { trackGa4Event } from '../../lib/analytics';
import { MAYTAG_SCHEDULE_PICKUP_PORTAL_URL } from '../../lib/schedule-pickup-portal';
import { todayInEastern } from '../../lib/holiday-period';
import { cn } from '../../lib/utils';
import { useLanguage } from '../context/LanguageContext';

/**
 * Christmas Raffle popup (homepage only; mounted from HomePage).
 *
 * - Opens OPEN_DELAY_MS after the page loads, never immediately.
 * - Once closed (X, Esc or a click outside), it stays closed on that device for DISMISS_FOR_MS,
 *   except that reloading the page (normal or hard refresh) always shows it again.
 * - Disappears on its own after RAFFLE_LAST_DAY_ET (US Eastern), the drawing day.
 *
 * Copy lives in LanguageContext under `raffle.*`. Animations live in index.css under `.raffle-*`.
 */
const RAFFLE_LAST_DAY_ET = '2026-12-21';
const OPEN_DELAY_MS = 2500;
const DISMISS_FOR_MS = 24 * 60 * 60 * 1000;
const DISMISSED_AT_KEY = 'maytag-raffle-dismissed-at';

type Prize = {
  key: 'grand' | 'second' | 'third' | 'fourth';
  /** All Maytag teal, brightest for the grand prize and deepening for each prize after it. */
  badgeClass: string;
  /** Amazon gift card amount; prizes without one get the holiday laundry bundle. */
  amazon?: string;
  maytag: string;
};

const PRIZES: Prize[] = [
  {
    key: 'grand',
    badgeClass: 'bg-[#00bfb3] text-white shadow-[0_0_0_3px_rgba(0,191,179,0.25),0_2px_10px_rgba(0,191,179,0.55)]',
    amazon: '$50',
    maytag: '$50',
  },
  { key: 'second', badgeClass: 'bg-[#00a197] text-white', amazon: '$30', maytag: '$50' },
  { key: 'third', badgeClass: 'bg-[#00837b] text-white', maytag: '$25' },
  { key: 'fourth', badgeClass: 'bg-[#00645e] text-white', maytag: '$10' },
];

/** Classic Christmas-stocking red, with a deeper shade for its outline and loop. */
const SOCK_RED = '#c8102e';
const SOCK_RED_SHADE = '#8b0a1f';

const LIGHT_COLORS = ['#e6007e', '#FFD600', '#00bfb3', '#ff4d4d'];

/** Bulbs per edge of the frame (string lights run all the way around). */
const LIGHTS_ACROSS = 12;
const LIGHTS_DOWN = 9;

/** Desktop: space kept around the popup, and the smallest it may shrink to on short screens. */
const DESKTOP_MIN_WIDTH = 640;
const VIEWPORT_MARGIN = 48;
const MIN_SCALE = 0.72;
/** Each light string starts this far in from the frame's corners (see `.raffle-lights--*`). */
const LIGHTS_CORNER_INSET = 24;

/** Fixed (not random) so renders are stable. left %, size px, duration s, delay s, drift px. */
const SNOWFLAKES = Array.from({ length: 28 }, (_, i) => ({
  left: (i * 37) % 100,
  size: 3 + ((i * 7) % 5),
  duration: 9 + ((i * 5) % 8),
  delay: -((i * 13) % 17),
  drift: ((i % 5) - 2) * 18,
}));

/** Soft blurred circles behind the content, echoing the bokeh photo on the flyer. */
const BOKEH = [
  { top: '4%', left: '-6%', size: 140, color: '#e6007e', opacity: 0.35 },
  { top: '8%', left: '82%', size: 160, color: '#FFD600', opacity: 0.22 },
  { top: '40%', left: '-8%', size: 130, color: '#00bfb3', opacity: 0.3 },
  { top: '46%', left: '88%', size: 140, color: '#e6007e', opacity: 0.28 },
  { top: '76%', left: '4%', size: 120, color: '#FFD600', opacity: 0.2 },
  { top: '78%', left: '78%', size: 150, color: '#00bfb3', opacity: 0.26 },
];

function isRaffleActive(): boolean {
  return todayInEastern() <= RAFFLE_LAST_DAY_ET;
}

/** True when this page load is a browser refresh (browsers report normal and hard refreshes alike). */
function isPageReload(): boolean {
  const [nav] = performance.getEntriesByType('navigation') as PerformanceNavigationTiming[];
  return nav?.type === 'reload';
}

function recentlyDismissed(): boolean {
  try {
    const at = Number(window.localStorage.getItem(DISMISSED_AT_KEY));
    return Number.isFinite(at) && at > 0 && Date.now() - at < DISMISS_FOR_MS;
  } catch {
    return false;
  }
}

function rememberDismissal() {
  try {
    window.localStorage.setItem(DISMISSED_AT_KEY, String(Date.now()));
  } catch {
    // Storage blocked (private mode etc.): the popup may show again next visit, which is fine.
  }
}

/** A drooping wire path through `count` sags, 20 units deep, along a 400-unit run. */
function wirePath(count: number, vertical: boolean): string {
  const step = 400 / count;
  let d = 'M0 0';
  for (let i = 0; i < count; i++) {
    const mid = i * step + step / 2;
    const end = (i + 1) * step;
    d += vertical ? ` Q20 ${mid} 0 ${end}` : ` Q${mid} 20 ${end} 0`;
  }
  return d;
}

/**
 * One edge of the string lights. Drawn for the top (horizontal) or left (vertical) edge; the
 * bottom and right edges are the same strings mirrored with CSS, so bulbs always hang inward.
 */
function LightString({ edge, count: countOverride }: { edge: 'top' | 'bottom' | 'left' | 'right'; count?: number }) {
  const vertical = edge === 'left' || edge === 'right';
  const count = countOverride ?? (vertical ? LIGHTS_DOWN : LIGHTS_ACROSS);
  const offset = { top: 0, right: 3, bottom: 6, left: 9 }[edge];

  return (
    <div className={cn('raffle-lights pointer-events-none absolute', `raffle-lights--${edge}`)} aria-hidden="true">
      <svg
        className="absolute inset-0 h-full w-full overflow-visible"
        viewBox={vertical ? '0 0 20 400' : '0 0 400 20'}
        preserveAspectRatio="none"
      >
        <path d={wirePath(count, vertical)} fill="none" stroke="#2d5a50" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
      </svg>
      {Array.from({ length: count }, (_, i) => {
        const along = `${((i + 0.5) / count) * 100}%`;
        return (
          <span
            key={i}
            className="absolute h-0 w-0"
            style={{
              left: vertical ? '9px' : along,
              top: vertical ? along : '9px',
              transform: vertical ? 'rotate(-90deg)' : undefined,
            }}
          >
            <span
              className="raffle-bulb"
              style={
                {
                  '--raffle-bulb': LIGHT_COLORS[(i + offset) % LIGHT_COLORS.length],
                  animationDelay: `${((i + offset) % 4) * 0.45}s`,
                } as CSSProperties
              }
            />
          </span>
        );
      })}
    </div>
  );
}

/** Christmas stocking hung inside the top-left corner of each prize card, swinging gently. */
function Stocking() {
  const color = SOCK_RED;
  const shade = SOCK_RED_SHADE;
  // Random per stocking (and per opening) so no two swing in step: speed, width and start point.
  const [swing] = useState(() => ({
    duration: 2.4 + Math.random() * 1.6,
    angle: 3 + Math.random() * 3,
    delay: -Math.random() * 4,
  }));

  return (
    <span className="absolute left-4 top-3 hidden sm:block" aria-hidden="true">
      <svg
        className="raffle-sock block h-[50px] w-[40px] drop-shadow-[0_4px_6px_rgba(0,0,0,0.3)]"
        viewBox="0 0 40 50"
        style={
          {
            '--raffle-sock-angle': `${swing.angle.toFixed(2)}deg`,
            animationDuration: `${swing.duration.toFixed(2)}s`,
            animationDelay: `${swing.delay.toFixed(2)}s`,
          } as CSSProperties
        }
      >
      {/* hanging loop */}
      <path d="M17 6 C17 0 23 0 23 6" fill="none" stroke={shade} strokeWidth="2" strokeLinecap="round" />
      {/* leg + foot, toe pointing right */}
      <path
        d="M9 13 H29 V30 C29 32 30 33 32 34 L34.5 35.5 C40 39 38.5 48 31 48 C27.5 48 24.5 46.5 21.5 44.5 L13.5 39.5 C10.5 37.5 9 35 9 31.5 Z"
        fill={color}
        stroke={shade}
        strokeWidth="1.2"
      />
      {/* stripe, heel and toe patches */}
      <rect x="9.6" y="21" width="18.8" height="3.2" fill="#fff" opacity="0.9" />
      <path d="M31 34.6 L34.5 35.5 C40 39 38.5 48 31 48 C33 44 33.5 38.5 31 34.6 Z" fill="#fff" opacity="0.9" />
      <path d="M9.4 33 C10 36.5 12 38.5 15 40.3 C14.5 37 13 34.5 9.4 33 Z" fill="#fff" opacity="0.9" />
      {/* fluffy cuff */}
      <rect x="6.5" y="5.5" width="25" height="9.5" rx="4.75" fill="#fff" stroke="#e2e8e6" strokeWidth="1" />
      <circle cx="11" cy="10.2" r="1" fill="#e2e8e6" />
      <circle cx="19" cy="9" r="1" fill="#e2e8e6" />
      <circle cx="27" cy="10.4" r="1" fill="#e2e8e6" />
      </svg>
    </span>
  );
}

export function ChristmasRafflePopup() {
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);
  const contentRef = useRef<HTMLDivElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);
  // Mobile only: bulbs on the top/bottom strings, so they sit as far apart as the side bulbs.
  const [lightsAcross, setLightsAcross] = useState<number | undefined>(undefined);

  // Desktop never scrolls: on a short screen the whole popup scales down to fit (mobile scrolls).
  useLayoutEffect(() => {
    if (!open) return;
    const fit = () => {
      const card = cardRef.current;
      if (!card) return;
      if (window.innerWidth < DESKTOP_MIN_WIDTH) {
        setScale(1);
        const sideSpacing = (card.offsetHeight - 2 * LIGHTS_CORNER_INSET) / LIGHTS_DOWN;
        setLightsAcross(Math.max(3, Math.round((card.offsetWidth - 2 * LIGHTS_CORNER_INSET) / sideSpacing)));
        return;
      }
      setLightsAcross(undefined);
      const available = window.innerHeight - VIEWPORT_MARGIN;
      setScale(Math.max(MIN_SCALE, Math.min(1, available / card.offsetHeight)));
    };
    // The card may mount a frame after `open` flips (portal), so measure on the next frame too.
    fit();
    const raf = window.requestAnimationFrame(fit);
    window.addEventListener('resize', fit);
    return () => {
      window.cancelAnimationFrame(raf);
      window.removeEventListener('resize', fit);
    };
  }, [open]);

  useEffect(() => {
    if (!isRaffleActive() || (recentlyDismissed() && !isPageReload())) return;
    const id = window.setTimeout(() => {
      setOpen(true);
      trackGa4Event('raffle_popup_shown');
    }, OPEN_DELAY_MS);
    return () => window.clearTimeout(id);
  }, []);

  const handleOpenChange = (next: boolean) => {
    if (next) return;
    setOpen(false);
    rememberDismissal();
    trackGa4Event('raffle_popup_closed');
  };

  return (
    <Dialog.Root open={open} onOpenChange={handleOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="raffle-overlay fixed inset-0 z-[120] overflow-hidden bg-[#021a17]/75 backdrop-blur-[3px]">
          <div className="raffle-snow" aria-hidden="true">
            {SNOWFLAKES.map((flake, i) => (
              <span
                key={i}
                className="raffle-snow__flake"
                style={
                  {
                    left: `${flake.left}%`,
                    width: flake.size,
                    height: flake.size,
                    animationDuration: `${flake.duration}s`,
                    animationDelay: `${flake.delay}s`,
                    '--raffle-drift': `${flake.drift}px`,
                  } as CSSProperties
                }
              />
            ))}
          </div>
        </Dialog.Overlay>

        <Dialog.Content
          ref={contentRef}
          aria-describedby="raffle-popup-description"
          // Focus the dialog itself, not the X, so no focus ring shows on open (Tab still reaches the X).
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            contentRef.current?.focus();
          }}
          className="raffle-popup fixed left-1/2 top-1/2 z-[121] w-[calc(100%-1.75rem)] max-w-[480px] -translate-x-1/2 -translate-y-1/2 outline-none sm:w-[calc(100%-3rem)] sm:max-w-[760px]"
        >
          <div style={scale < 1 ? { transform: `scale(${scale})` } : undefined}>
          <div className="raffle-popup__inner relative">
            {/* Animated frame: rotating festive gradient ring + its glow */}
            <div className="raffle-glow" aria-hidden="true" />
            <div className="raffle-frame relative rounded-[26px] p-[3px]">
              <div
                ref={cardRef}
                className="relative max-h-[calc(100dvh-2.5rem)] overflow-y-auto overscroll-contain rounded-[23px] sm:max-h-none sm:overflow-visible bg-[linear-gradient(165deg,#0c4640_0%,#06302b_45%,#031d1a_100%)]"
              >
                <div className="pointer-events-none absolute inset-0 overflow-hidden rounded-[23px]" aria-hidden="true">
                  {BOKEH.map((dot, i) => (
                    <span
                      key={i}
                      className="raffle-bokeh absolute rounded-full blur-2xl"
                      style={{
                        top: dot.top,
                        left: dot.left,
                        width: dot.size,
                        height: dot.size,
                        background: dot.color,
                        opacity: dot.opacity,
                        animationDelay: `${i * -1.3}s`,
                      }}
                    />
                  ))}
                </div>

                <Dialog.Close
                  className="absolute right-3 top-4 z-20 inline-flex h-9 w-9 sm:right-5 sm:top-6 sm:h-10 sm:w-10 cursor-pointer items-center justify-center rounded-full text-white transition-[background-color,box-shadow] duration-200 hover:bg-white/15 hover:shadow-[0_0_0_1px_rgba(255,255,255,0.25),0_4px_16px_rgba(0,0,0,0.35)] focus-visible:bg-white/15 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FFD600]"
                  aria-label={t('raffle.close')}
                >
                  <X className="h-5 w-5 sm:h-6 sm:w-6 drop-shadow-[0_1px_3px_rgba(0,0,0,0.4)]" strokeWidth={2.5} aria-hidden="true" />
                </Dialog.Close>

                <div className="relative z-10 px-4 pb-7 pt-8 text-center sm:px-10 sm:pb-9 sm:pt-10">
                  <Dialog.Title className="text-white">
                    <span className="raffle-script block text-[40px] font-bold italic leading-none sm:text-[54px]">
                      {t('raffle.titleScript')}
                    </span>
                    <span className="mt-2 flex items-center justify-center gap-3 text-[20px] font-extrabold uppercase tracking-[0.32em] text-[#FFD600] sm:text-[24px]">
                      <span className="h-px w-8 bg-[#FFD600]/70 sm:w-12" aria-hidden="true" />
                      <span className="-mr-[0.32em]">{t('raffle.titleCaps')}</span>
                      <span className="h-px w-8 bg-[#FFD600]/70 sm:w-12" aria-hidden="true" />
                    </span>
                  </Dialog.Title>

                  {/* Key dates: two separate pills */}
                  <div className="mt-4 flex flex-nowrap items-center justify-center gap-2 sm:mt-5 sm:flex-wrap sm:gap-3">
                    {(
                      [
                        ['raffle.joinBy', 'raffle.joinByDate'],
                        ['raffle.drawing', 'raffle.drawingDate'],
                      ] as const
                    ).map(([label, date]) => (
                      <p
                        key={label}
                        className="inline-flex min-w-0 flex-col items-center whitespace-nowrap rounded-2xl border border-[#FFD600]/70 bg-black/25 px-4 py-1 text-white sm:flex-row sm:gap-2 sm:rounded-full sm:px-5 sm:py-1.5"
                      >
                        <span className="text-[8.5px] font-bold uppercase tracking-[0.1em] text-[#FFD600] sm:text-[10px] sm:tracking-[0.14em]">{t(label)}</span>
                        <span className="text-[12px] font-semibold sm:text-[15px]">{t(date)}</span>
                      </p>
                    ))}
                  </div>

                  {/* 2 x 2 prize grid; each card has a stocking hung inside its top-left corner. */}
                  <ol className="mt-5 grid grid-cols-1 gap-2.5 sm:mt-7 sm:grid-cols-2 sm:gap-5">
                    {PRIZES.map((prize) => (
                      <li
                        key={prize.key}
                        className="relative flex flex-col items-center justify-center rounded-xl bg-white/95 px-3 py-2.5 text-[#0b2b28] sm:rounded-2xl sm:pb-7 sm:pt-10 shadow-[0_8px_24px_rgba(0,0,0,0.28)]"
                      >
                        <Stocking />
                        <p className="flex flex-wrap items-center justify-center gap-x-1.5 gap-y-1 text-xs font-semibold text-[#00857c]">
                          <span className={cn('rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-[0.12em]', prize.badgeClass)}>
                            {t(`raffle.badge.${prize.key}`)}
                          </span>
                          <span aria-hidden="true">•</span>
                          {t('raffle.winners')}
                        </p>
                        {prize.amazon ? (
                          <p className="mt-1 text-[15px] font-semibold leading-snug sm:mt-2 sm:text-[17px]">
                            <span className="text-lg font-bold sm:text-2xl">{prize.amazon}</span> {t('raffle.amazonCard')}
                          </p>
                        ) : (
                          <>
                            <p className="mt-1 text-sm font-semibold leading-snug sm:mt-2 sm:text-base">
                              {t('raffle.bundle.title')}
                              {/* Mobile cards are compact, so the trailing "including:" is desktop-only. */}
                              <span className="hidden sm:inline">{t('raffle.bundle.titleSuffix')}</span>
                            </p>
                            <p className="mt-0.5 text-balance text-[11px] leading-snug text-gray-600 sm:text-xs">{t('raffle.bundle.items')}</p>
                          </>
                        )}
                        <p className="mt-0.5 text-[15px] font-bold text-[#00857c] sm:mt-1 sm:text-[17px]">
                          + <span className="text-lg sm:text-2xl">{prize.maytag}</span> {t('raffle.maytagCard')}
                        </p>
                      </li>
                    ))}
                  </ol>

                  <p className="mt-8 inline-flex text-balance rounded-full bg-[#e6007e] px-4 py-1.5 text-[11px] font-bold uppercase tracking-[0.1em] text-white shadow-[0_4px_14px_rgba(230,0,126,0.35)] sm:text-xs">
                    {t('raffle.loyaltyOnly')}
                  </p>

                  <Dialog.Description id="raffle-popup-description" className="mx-auto mt-3 text-balance text-sm font-semibold text-[#d9fffb] sm:text-[15px]">
                    {t('raffle.signupPrompt')}{' '}
                    <a
                      href={MAYTAG_SCHEDULE_PICKUP_PORTAL_URL}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => trackGa4Event('raffle_popup_signup_click')}
                      className="font-bold text-[#FFD600] underline decoration-2 underline-offset-4 transition-colors hover:text-white focus-visible:rounded-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FFD600]"
                    >
                      {t('raffle.signupLink')}
                    </a>
                  </Dialog.Description>
                  <p className="mx-auto mt-1 text-balance text-[11px] text-white/75 sm:text-xs">{t('raffle.finePrint')}</p>
                </div>
              </div>
            </div>

            {/* String lights draped all the way around the frame */}
            <LightString edge="top" count={lightsAcross} />
            <LightString edge="right" />
            <LightString edge="bottom" count={lightsAcross} />
            <LightString edge="left" />
          </div>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
