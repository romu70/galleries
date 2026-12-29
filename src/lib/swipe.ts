// Swipe between photos (docs/swipe-plan.md, PR 1): on a touch screen, one finger
// moved left on the open photo opens the next one, moved right the previous one.
// The direction rule is the opposite of pull down to refresh's own, so that one
// gesture never does both (PullRefresh.astro).

const FAR = 60; // px to change photo (D5)
const START = 10; // px after which the direction is set
const EDGE = 20; // px at each side, left to the system's back and forward swipes
const SLIDE_MS = 200;
const QUIET_MS = 400; // how long a click after a swipe is ignored

export type Side = -1 | 1; // previous, next

interface Photos {
  /** The open photo's panel, if any. */
  current: () => HTMLElement | null | undefined;
  /** Whether there is a photo on that side. */
  has: (side: Side) => boolean;
  /** Opens it. */
  step: (side: Side) => void;
}

interface Swipe {
  panel: HTMLElement;
  x: number;
  y: number;
  dx: number;
  dy: number;
  sideways: boolean;
}

const zoomedIn = () => (window.visualViewport?.scale ?? 1) > 1;
/** Text selected in the open photo, not one left in a closed one. */
const selecting = (panel: HTMLElement) => {
  const selection = window.getSelection();
  return selection !== null && !selection.isCollapsed && panel.contains(selection.anchorNode);
};
const picture = (panel: HTMLElement) => panel.querySelector<HTMLElement>(".detail-left img");

export function addSwipe({ current, has, step }: Photos) {
  const still = window.matchMedia("(prefers-reduced-motion: reduce)");
  let swipe: Swipe | null = null;
  let quietUntil = 0;

  // Zoomed in, one finger moves the view in every direction (Detail.astro).
  const onZoom = () => document.documentElement.classList.toggle("zoomed-in", zoomedIn());
  window.visualViewport?.addEventListener("resize", onZoom);
  onZoom();

  /** Moves the picture with the finger, clipped to its box. */
  const follow = ({ panel, dx }: Swipe) => {
    const img = picture(panel);
    if (!img || still.matches) return;
    for (const animation of img.getAnimations()) animation.cancel();
    panel.classList.add("sliding");
    img.style.transform = `translateX(${has(dx < 0 ? 1 : -1) ? dx : dx / 3}px)`;
  };

  /** Brings a picture to its place, from `start`. */
  const settle = (panel: HTMLElement, start: string) => {
    const img = picture(panel);
    if (!img) return;
    img.style.transform = "";
    if (still.matches) return;
    panel.classList.add("sliding");
    const slide = img.animate([{ transform: start }, { transform: "none" }], { duration: SLIDE_MS, easing: "ease-out" });
    // Not when another swipe already moves this picture.
    slide.onfinish = () => {
      if (!img.style.transform) panel.classList.remove("sliding");
    };
  };

  const giveUp = () => {
    if (!swipe) return;
    const { panel, sideways } = swipe;
    swipe = null;
    const moved = picture(panel)?.style.transform;
    if (sideways && moved) settle(panel, moved);
  };

  // Passive: the browser keeps scrolling and zooming (`touch-action`).
  document.addEventListener("touchstart", (event) => {
    giveUp(); // a second finger
    quietUntil = 0;
    const panel = current();
    const { clientX: x, clientY: y } = event.touches[0];
    if (event.touches.length !== 1 || zoomedIn() || !panel?.contains(event.target as Node)) return;
    if (x < EDGE || x > window.innerWidth - EDGE) return;
    swipe = { panel, x, y, dx: 0, dy: 0, sideways: false };
  }, { passive: true });

  document.addEventListener("touchmove", (event) => {
    if (!swipe) return;
    // A key closed or changed the photo meanwhile.
    if (current() !== swipe.panel) return giveUp();
    swipe.dx = event.touches[0].clientX - swipe.x;
    swipe.dy = event.touches[0].clientY - swipe.y;
    const aside = Math.abs(swipe.dx);
    const along = Math.abs(swipe.dy);
    if (!swipe.sideways) {
      if (Math.max(aside, along) < START) return;
      // It scrolls, or selects text after a long press.
      if (aside <= along || selecting(swipe.panel)) return giveUp();
      swipe.sideways = true;
    }
    follow(swipe);
  }, { passive: true });

  document.addEventListener("touchcancel", giveUp);

  document.addEventListener("touchend", () => {
    if (!swipe?.sideways) {
      swipe = null;
      return;
    }
    const { panel, dx, dy } = swipe;
    const side: Side = dx < 0 ? 1 : -1;
    quietUntil = performance.now() + QUIET_MS;
    if (current() !== panel || Math.abs(dx) < FAR || Math.abs(dx) <= Math.abs(dy) || !has(side)) return giveUp();
    swipe = null;
    const img = picture(panel);
    if (img) img.style.transform = "";
    panel.classList.remove("sliding");
    step(side);
    const opened = current();
    if (opened) settle(opened, `translateX(${side * 100}%)`);
  });

  // A swipe that starts on a button or on the picture's link is not a tap.
  document.addEventListener("click", (event) => {
    if (performance.now() >= quietUntil) return;
    event.preventDefault();
    event.stopPropagation();
  }, true);
}
