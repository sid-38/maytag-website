import { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import useEmblaCarousel from 'embla-carousel-react';
import { useLocation } from 'react-router';
import {
  HOLIDAY_SECTION_HASH,
  HOLIDAY_SECTION_ID,
  HOLIDAY_SLIDE_EVENT,
  useHolidayPeriodActive,
} from '../../lib/holiday-period';
import { cn, scrollIntoViewByElementId } from '../../lib/utils';
import { useLanguage } from '../context/LanguageContext';
import { HolidayScheduleSlide } from './HolidayScheduleSlide';
import {
  StudentDiscountContent,
  StudentDiscountSection,
} from './StudentDiscountSection';

const AUTOPLAY_MS = 8000;
const SLIDE_COUNT = 2;
/** Holiday schedule is the first (default) slide; the student discount follows. */
const HOLIDAY_SLIDE_INDEX = 0;

/**
 * Transparent round buttons that sit just outside the card (the card is 7/8 of the 1200px content width,
 * so there is a gutter on each side). Desktop only (lg+): on smaller screens people swipe or use the dots.
 */
const ARROW_CLASS =
  'pointer-events-auto absolute flex size-12 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full text-gray-700 transition-[background-color,color,scale] duration-200 hover:bg-[#00bfb3]/15 hover:text-[#00857c] active:scale-95 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#00bfb3]';

function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(
    () =>
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  );

  useEffect(() => {
    const query = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = () => setReduced(query.matches);
    query.addEventListener('change', onChange);
    return () => query.removeEventListener('change', onChange);
  }, []);

  return reduced;
}

/**
 * Homepage block under the hero.
 * - During the holiday window: a 2-slide autoplay slideshow (holiday schedule → student discount).
 * - Otherwise (after Jan 1, US Eastern): the plain student discount section.
 */
export function HomeHighlightsSlideshow() {
  const holidayActive = useHolidayPeriodActive();
  return holidayActive ? <HolidaySlideshow /> : <StudentDiscountSection />;
}

function HolidaySlideshow() {
  const { t } = useLanguage();
  const { hash } = useLocation();
  const reducedMotion = usePrefersReducedMotion();
  const [emblaRef, emblaApi] = useEmblaCarousel({ loop: true });
  const [selected, setSelected] = useState(0);
  const [focusWithin, setFocusWithin] = useState(false);
  const [hovered, setHovered] = useState(false);
  const slideRefs = useRef<Array<HTMLDivElement | null>>([]);
  // Height of the visible slide, so the section never keeps empty space under the shorter slide.
  const [slideHeight, setSlideHeight] = useState<number>();
  // Fixed vertical position of the arrows (px from the top of the slide): a line that crosses the card of
  // every slide, so the arrows never move when the slide changes.
  const [arrowTop, setArrowTop] = useState<number>();

  useEffect(() => {
    if (!emblaApi) return;
    const onSelect = () => setSelected(emblaApi.selectedScrollSnap());
    onSelect();
    emblaApi.on('select', onSelect).on('reInit', onSelect);
    return () => {
      emblaApi.off('select', onSelect).off('reInit', onSelect);
    };
  }, [emblaApi]);

  // Autoplay. Depending on `selected` restarts the timer after every change (including manual ones),
  // so a dot click never gets immediately followed by an auto-advance. Pauses while the mouse is over
  // the section or keyboard focus is inside it; the timer starts fresh when it resumes.
  useEffect(() => {
    if (!emblaApi || reducedMotion || focusWithin || hovered) return;
    const id = window.setInterval(() => emblaApi.scrollNext(), AUTOPLAY_MS);
    return () => window.clearInterval(id);
  }, [emblaApi, reducedMotion, focusWithin, hovered, selected]);

  // Keep links in the off-screen slide out of the tab order.
  useEffect(() => {
    slideRefs.current.forEach((el, index) => {
      el?.toggleAttribute('inert', index !== selected);
    });
  }, [selected]);

  // Follow the selected slide's height (also covers language switches and window resizes).
  useEffect(() => {
    const el = slideRefs.current[selected];
    if (!el) return;
    const observer = new ResizeObserver(() => setSlideHeight(el.offsetHeight));
    observer.observe(el);
    return () => observer.disconnect();
  }, [selected]);

  // Arrow position: the middle of the band that lies inside every slide's card, measured over all
  // slides so it is the same whichever one is showing.
  useEffect(() => {
    const slides = slideRefs.current.filter(
      (el): el is HTMLDivElement => el !== null,
    );
    if (!slides.length) return;
    const measure = () => {
      const bands = slides.flatMap((el) => {
        const card = el.querySelector('[data-slide-card]');
        if (!card) return [];
        const top =
          card.getBoundingClientRect().top - el.getBoundingClientRect().top;
        return [{ top, bottom: top + card.getBoundingClientRect().height }];
      });
      if (!bands.length) return;
      const top = Math.max(...bands.map((band) => band.top));
      const bottom = Math.min(...bands.map((band) => band.bottom));
      const centres = bands.map((band) => (band.top + band.bottom) / 2);
      setArrowTop(
        top < bottom
          ? (top + bottom) / 2
          : centres.reduce((sum, c) => sum + c, 0) / centres.length,
      );
    };
    const observer = new ResizeObserver(measure);
    slides.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, []);

  // Banner click (already on the homepage) asks for the holiday slide.
  useEffect(() => {
    if (!emblaApi) return;
    const show = () => emblaApi.scrollTo(HOLIDAY_SLIDE_INDEX);
    window.addEventListener(HOLIDAY_SLIDE_EVENT, show);
    return () => window.removeEventListener(HOLIDAY_SLIDE_EVENT, show);
  }, [emblaApi]);

  // Banner click from another page lands here with the hash.
  useEffect(() => {
    if (!emblaApi || hash !== HOLIDAY_SECTION_HASH) return;
    emblaApi.scrollTo(HOLIDAY_SLIDE_INDEX, true);
    const id = window.setTimeout(
      () => scrollIntoViewByElementId(HOLIDAY_SECTION_ID),
      0,
    );
    return () => window.clearTimeout(id);
  }, [emblaApi, hash]);

  const goTo = useCallback(
    (index: number) => emblaApi?.scrollTo(index),
    [emblaApi],
  );
  const goPrev = useCallback(() => emblaApi?.scrollPrev(), [emblaApi]);
  const goNext = useCallback(() => emblaApi?.scrollNext(), [emblaApi]);

  return (
    <section
      id={HOLIDAY_SECTION_ID}
      className="scroll-mt-20 bg-gray-50 py-16 sm:py-20"
      aria-roledescription="carousel"
      aria-label={t('home.slideshow.label')}
      // Mouse only: on touch screens a tap would leave "hover" stuck on and stop autoplay for good.
      onPointerEnter={(event) =>
        event.pointerType === 'mouse' && setHovered(true)
      }
      onPointerLeave={(event) =>
        event.pointerType === 'mouse' && setHovered(false)
      }
    >
      {/* Bottom padding / negative margin leaves room for the card shadow inside the clipped viewport */}
      <div
        className="relative -mb-12"
        onFocus={() => setFocusWithin(true)}
        onBlur={() => setFocusWithin(false)}
      >
        <div
          ref={emblaRef}
          className="home-slideshow__viewport overflow-hidden pb-12 transition-[height] duration-300"
          style={slideHeight ? { height: slideHeight + 48 } : undefined}
        >
          <div className="flex items-start" aria-live="off">
            {[
              <HolidayScheduleSlide key="holiday" />,
              <StudentDiscountContent key="student" />,
            ].map((slide, index) => (
              <div
                key={index}
                ref={(el) => {
                  slideRefs.current[index] = el;
                }}
                className="min-w-0 shrink-0 grow-0 basis-full"
                role="group"
                aria-roledescription="slide"
                aria-label={`${index + 1} / ${SLIDE_COUNT}`}
              >
                {slide}
              </div>
            ))}
          </div>
        </div>

        {/* Arrow layer (desktop only): same width as the page content (max 1200px), then the card's 7/8
            width, so the buttons hug the card. */}
        <div className="pointer-events-none absolute inset-x-0 top-0 z-20 mx-auto hidden max-w-[1200px] px-4 sm:px-6 lg:block">
          <div
            className="relative mx-auto w-7/8"
            style={{ top: arrowTop ?? 240 }}
          >
            <button
              type="button"
              onClick={goPrev}
              aria-label={t('home.slideshow.prev')}
              className={cn(ARROW_CLASS, 'right-full mr-[19px]')}
            >
              <ChevronLeft className="size-7" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={goNext}
              aria-label={t('home.slideshow.next')}
              className={cn(ARROW_CLASS, 'left-full ml-[19px]')}
            >
              <ChevronRight className="size-7" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>

      {/* Dots: the viewport height follows the visible slide, so this gap is identical on every slide. */}
      <div className="mt-8 flex justify-center">
        {Array.from({ length: SLIDE_COUNT }).map((_, index) => {
          const active = index === selected;
          return (
            <button
              key={index}
              type="button"
              onClick={() => goTo(index)}
              aria-label={`${t('home.slideshow.goTo')} ${index + 1}`}
              aria-current={active ? 'true' : undefined}
              className="group cursor-pointer p-2"
            >
              <span
                className={cn(
                  'block h-2.5 rounded-full transition-all duration-300',
                  active
                    ? 'w-8 bg-[#00bfb3]'
                    : 'w-2.5 bg-gray-300 group-hover:bg-gray-400',
                )}
              />
            </button>
          );
        })}
      </div>
    </section>
  );
}
