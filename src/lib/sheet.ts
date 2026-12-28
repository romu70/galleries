// What every sheet over the screen shares (docs/visitor-upload-plan.md, PR 1):
// opening, and the one way to close, which is leaving the history step that
// opening added, as the phone's back gesture does. One sheet is open at a time.

// How long after closing a tap is ignored: the second one of a double tap would
// land on what was under the sheet, such as a link of the header.
const QUIET_MS = 400;
const SCROLL_KEYS = ["ArrowUp", "ArrowDown", "PageUp", "PageDown", "Home", "End"];

const marked = () => Boolean((history.state as { sheet?: boolean } | null)?.sheet);

let hide: (() => void) | undefined; // set while a sheet is open
let quietUntil = 0;

// Only the first request counts, until the step is left: a second one would
// leave the screen.
let closing = false;
const requestClose = () => {
  if (!hide || closing) return;
  closing = true;
  history.back();
};

// A marked step with no open sheet, reached by "forward" or by a reload, would
// show nothing: it is left at once.
const onStep = () => {
  if (!marked()) hide?.();
  else if (!hide) history.back();
};
window.addEventListener("popstate", onStep);
onStep();

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") requestClose();
});
// "mousedown" too: it would move the focus.
for (const type of ["mousedown", "click"]) {
  document.addEventListener(
    type,
    (event) => {
      if (performance.now() >= quietUntil) return;
      event.preventDefault();
      event.stopPropagation();
    },
    true,
  );
}

interface SheetParts {
  close: HTMLButtonElement;
  /** Where a tap closes the sheet: around its panel. */
  around: HTMLElement[];
  /** The part that scrolls when it does not fit; its CSS contains the scroll. */
  scroller?: HTMLElement;
}

/**
 * Prepares `layer`, which covers the screen. The returned function opens it, and
 * says whether it did; `onHide` runs once it is closed.
 */
export function createSheet(layer: HTMLElement, { close, around, scroller }: SheetParts) {
  // Beside the rest of the screen, which is made inert while it is open.
  document.body.append(layer);

  close.addEventListener("click", requestClose);
  // Not a drag that started in the panel.
  const outside = (event: Event) => around.includes(event.target as HTMLElement);
  let pressedOutside = false;
  layer.addEventListener("pointerdown", (event) => {
    pressedOutside = outside(event);
  });
  layer.addEventListener("click", (event) => {
    if (pressedOutside && outside(event)) requestClose();
  });

  // The screen behind does not scroll, by wheel, finger or key.
  const hold = (event: Event) => {
    const scrolls = scroller?.contains(event.target as Node) && scroller.scrollHeight > scroller.clientHeight;
    if (!scrolls && event.cancelable) event.preventDefault();
  };
  // Ctrl + wheel, and two fingers, are the browser's zoom; once zoomed in, one
  // finger moves the view.
  layer.addEventListener("wheel", (event) => { if (!event.ctrlKey) hold(event); }, { passive: false });
  layer.addEventListener("touchmove", (event) => { if (event.touches.length === 1 && (visualViewport?.scale ?? 1) <= 1) hold(event); }, { passive: false });
  layer.addEventListener("keydown", (event) => {
    if (SCROLL_KEYS.includes(event.key) || (event.key === " " && !(event.target instanceof HTMLButtonElement))) hold(event);
  });

  return (opener: HTMLElement, onHide?: () => void): boolean => {
    if (hide) return false;
    const others = [...document.body.children].filter((element) => element !== layer && !element.hasAttribute("inert"));
    for (const element of others) element.setAttribute("inert", "");
    layer.hidden = false;
    if (scroller) scroller.scrollTop = 0;
    close.focus();
    // With a "#…" in the address, the browser moves the focus and the scroll to
    // it when the step is left.
    history.replaceState(history.state, "", location.pathname + location.search);
    history.pushState({ sheet: true }, "");

    hide = () => {
      hide = undefined;
      closing = false;
      quietUntil = performance.now() + QUIET_MS;
      onHide?.();
      layer.hidden = true;
      for (const element of others) element.removeAttribute("inert");
      opener.focus({ preventScroll: true });
    };
    return true;
  };
}
