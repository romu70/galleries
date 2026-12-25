// A photo in a sheet over the screen (docs/route-plan.md, D11, PR 4). Its
// content is read from the photo's own page. It has one way to close: leaving
// the history step that opening added, as the phone's back gesture does.

import type { PopupPhoto } from "./site-map-client";

// How long after closing a tap is ignored: the second one of a double tap would
// land on what was under the sheet, such as a link of the header.
const QUIET_MS = 400;

const marked = () => Boolean((history.state as { photoSheet?: boolean } | null)?.photoSheet);

let hide: (() => void) | undefined; // set while the sheet is open

// A marked step with no open sheet, reached by "forward" or by a reload, would
// show nothing: it is left at once.
const onStep = () => {
  if (!marked()) hide?.();
  else if (!hide) history.back();
};
window.addEventListener("popstate", onStep);
onStep();

/** What the photo's page says of it (Detail.astro, `variant="page"`). */
async function readPhotoPage(url: string, signal: AbortSignal) {
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const detail = new DOMParser().parseFromString(await response.text(), "text/html").querySelector(".detail.page");
  const text = (selector: string) => detail?.querySelector(selector)?.textContent?.trim() ?? "";
  const image = detail?.querySelector<HTMLImageElement>(".detail-left img");
  if (!detail || !image) throw new Error("no photo in the page");
  const names = [...detail.querySelectorAll(".artist-link, .artist-text")].map((element) => element.textContent?.trim());
  return {
    src: image.getAttribute("src") ?? "",
    srcset: image.getAttribute("srcset") ?? "",
    alt: image.alt,
    place: text(".title"),
    label: text(".artists-label"),
    who: names.join(", ") || text(".unknown"),
    date: text("time"),
  };
}

/** The sheet of the screen; the returned function opens it on a photo. */
export function createPhotoSheet() {
  const layer = document.querySelector<HTMLElement>(".photo-sheet");
  if (!layer) throw new Error("no .photo-sheet");
  const find = <E extends HTMLElement = HTMLElement>(selector: string) => layer.querySelector<E>(selector)!;
  const close = find<HTMLButtonElement>(".photo-sheet-close");
  const image = find<HTMLImageElement>(".photo-sheet-image");
  const strip = find(".photo-sheet-strip");
  const place = find(".photo-sheet-place");
  const label = find(".photo-sheet-label");
  const who = find(".photo-sheet-who");
  const dated = find(".photo-sheet-dated");
  const date = find(".photo-sheet-date");
  // Beside the rest of the screen, which is made inert while it is open.
  document.body.append(layer);

  // Only the first request counts, until the step is left: a second one would
  // leave the map.
  let closing = false;
  const requestClose = () => {
    if (!hide || closing) return;
    closing = true;
    history.back();
  };
  close.addEventListener("click", requestClose);
  // Above the sheet, or beside it on a wide screen; not a drag that started in
  // the sheet.
  const outside = (event: Event) => event.target === layer || event.target === strip;
  let pressedOutside = false;
  layer.addEventListener("pointerdown", (event) => {
    pressedOutside = outside(event);
  });
  layer.addEventListener("click", (event) => {
    if (pressedOutside && outside(event)) requestClose();
  });
  let quietUntil = 0;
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
  // The screen behind does not scroll; ctrl + wheel is the browser's zoom.
  layer.addEventListener(
    "wheel",
    (event) => {
      if (!event.ctrlKey) event.preventDefault();
    },
    { passive: false },
  );
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") requestClose();
  });

  /**
   * `name`: who made it, as the screen says it. It stays when `known`: a photo's
   * page can spell an artist otherwise.
   */
  return (photo: PopupPhoto, { name, known }: { name: string; known: boolean }, opener: HTMLElement) => {
    if (hide) return;
    image.removeAttribute("srcset");
    image.src = photo.thumb;
    image.alt = "";
    place.textContent = label.textContent = date.textContent = "";
    who.textContent = name;
    dated.hidden = true;

    const others = [...document.body.children].filter((element) => element !== layer && !element.hasAttribute("inert"));
    for (const element of others) element.setAttribute("inert", "");
    layer.hidden = false;
    close.focus();
    // With a "#…" in the address, the browser moves the focus and the scroll to
    // it when the step is left.
    history.replaceState(history.state, "", location.pathname + location.search);
    history.pushState({ photoSheet: true }, "");

    const reading = new AbortController();
    hide = () => {
      hide = undefined;
      closing = false;
      quietUntil = performance.now() + QUIET_MS;
      reading.abort();
      layer.hidden = true;
      for (const element of others) element.removeAttribute("inert");
      opener.focus({ preventScroll: true });
    };

    readPhotoPage(photo.url, reading.signal)
      .then(async (page) => {
        place.textContent = page.place;
        label.textContent = page.label;
        if (!known) who.textContent = page.who;
        date.textContent = page.date;
        dated.hidden = false;
        image.alt = page.alt;
        // The small photo stays until the large one can be drawn.
        const large = new Image();
        large.sizes = image.sizes;
        large.srcset = page.srcset;
        large.src = page.src;
        await large.decode();
        if (reading.signal.aborted) return;
        image.srcset = page.srcset;
        image.src = page.src;
      })
      .catch((error: unknown) => {
        // The small photo and the name stay.
        if (!reading.signal.aborted) console.warn("[photo sheet] photo page not read:", error);
      });
  };
}
