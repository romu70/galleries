// Browser side of the artist map (docs/artist-map-plan.md, PR 2). Loaded with
// the page, but maplibre-gl, its CSS, its worker, the style and the tiles are
// only fetched when initArtistMap() runs (D6). Loading is shared with the map
// of every photo (src/lib/map-loader.ts, docs/map-plan.md D11).

import { loadMapLibre, panToFit, type MapLibre, type MapStyle } from "./map-loader";

export interface ArtistMapPhoto {
  id: string;
  date: string;
  dateText: string;
  thumb: string;
}

export interface ArtistMapPin {
  lat: number;
  lon: number;
  label: string;
  photos: ArtistMapPhoto[];
}

export interface ArtistMapData {
  bounds: [[number, number], [number, number]] | null;
  galleryUrl: string;
  seeInGallery: string;
  maplibreLocale: Record<string, string>;
  pins: ArtistMapPin[];
}

const MAX_ZOOM_ON_OPEN = 16;

export async function initArtistMap(section: HTMLElement, data: ArtistMapData): Promise<void> {
  const container = section.querySelector<HTMLElement>(".artist-map-canvas");
  if (!container || !data.bounds || data.pins.length === 0) {
    section.hidden = true;
    return;
  }

  // D15: only a style load failure or a failed map init hides the section.
  const hide = (reason: unknown) => {
    console.warn("[artist-map] map hidden:", reason);
    section.hidden = true;
  };

  let maplibregl: MapLibre;
  let style: MapStyle;
  try {
    ({ maplibregl, style } = await loadMapLibre());
  } catch (error) {
    hide(error);
    return;
  }

  let map: InstanceType<typeof maplibregl.Map>;
  try {
    map = new maplibregl.Map({
      container,
      style: style as never,
      bounds: data.bounds,
      fitBoundsOptions: { padding: 48, maxZoom: MAX_ZOOM_ON_OPEN },
      // D5: one finger / plain wheel scroll the page.
      cooperativeGestures: true,
      locale: data.maplibreLocale,
      attributionControl: { compact: false },
    });
  } catch (error) {
    hide(error);
    return;
  }

  // D15: tile, glyph or sprite errors leave a working map with gaps. Handling
  // the event keeps MapLibre from logging each one as an uncaught error.
  map.on("error", (event) => console.debug("[artist-map]", event.error?.message));

  for (const pin of data.pins) {
    const marker = new maplibregl.Marker({ color: "#f5c24c" }).setLngLat([pin.lon, pin.lat]);
    const element = marker.getElement();
    // D12: "3 photos"; set before addTo() so MapLibre keeps it. With a popup,
    // MapLibre makes the marker a focusable button that Enter/Space toggles.
    element.setAttribute("aria-label", pin.label);
    const content = popupContent(pin, data);
    // focusAfterOpen would focus the first link and skip the photo list: the
    // group is focused instead, so a screen reader reads "3 photos" and the list.
    const popup = new maplibregl.Popup({ offset: 30, maxWidth: "280px", className: "artist-map-popup", focusAfterOpen: false }).setDOMContent(
      content,
    );
    // MapLibre has no Escape handling: close, and give the focus back to the marker.
    const onKeydown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      popup.remove();
      element.focus();
    };
    popup.on("open", () => {
      document.addEventListener("keydown", onKeydown);
      content.focus({ preventScroll: true });
      requestAnimationFrame(() => panToFit(map, popup.getElement()));
    });
    popup.on("close", () => document.removeEventListener("keydown", onKeydown));
    // addTo() before setPopup(): in maplibre-gl 6.22, addTo() calls remove(),
    // which drops the keypress listener setPopup() adds, so markers set up in
    // the other order do not open with Enter or Space.
    marker.addTo(map).setPopup(popup);
  }
}

// D3, D12: photos newest first (thumbnail and date), one link to the gallery
// filtered on the artist. No place name.
function popupContent(pin: ArtistMapPin, data: ArtistMapData): HTMLElement {
  const root = document.createElement("div");
  root.setAttribute("role", "group");
  root.setAttribute("aria-label", pin.label);
  root.className = "popup-body";
  root.tabIndex = -1;

  const title = document.createElement("p");
  title.className = "popup-title";
  title.textContent = pin.label;

  const list = document.createElement("ul");
  list.className = "popup-photos";
  for (const photo of pin.photos) {
    const item = document.createElement("li");
    const image = document.createElement("img");
    image.src = photo.thumb;
    image.alt = ""; // the date next to it says what it is
    image.width = 64;
    image.height = 48;
    image.loading = "lazy";
    image.decoding = "async";
    const time = document.createElement("time");
    time.dateTime = photo.date;
    time.textContent = photo.dateText;
    item.append(image, time);
    list.append(item);
  }

  const link = document.createElement("a");
  link.className = "popup-link";
  link.href = data.galleryUrl;
  link.textContent = data.seeInGallery;

  root.append(title, list, link);
  return root;
}
