// Share button of the detail view, in the gallery panel and on the photo page
// (docs/share-button-plan.md, PR 1), and copy-only buttons such as the RSS
// button (PR 2, decision 6). One module, one delegated listener for every
// button of the page (decision 11).
//
// A click opens the browser's share menu with the link only (decisions 4, 7);
// where there is none, or it fails for another reason than the visitor
// cancelling (decision 13), the link is copied and the status next to the
// button says so for 2 seconds (decisions 8, 9).

const STATUS_MS = 2000;
const timers = new WeakMap<HTMLElement, number>();

// Script-side strings come from the #i18n-strings JSON block of Page.astro (plan F7).
function i18nString(key: string, fallback: string): string {
  const el = document.getElementById("i18n-strings");
  if (!el?.textContent) return fallback;
  try { return JSON.parse(el.textContent)[key] ?? fallback; } catch { return fallback; }
}

/** Shows `text` in the role="status" element that follows `button`, then clears it. */
export function showStatus(button: HTMLElement, text: string): void {
  const status = button.nextElementSibling;
  if (!(status instanceof HTMLElement) || status.getAttribute("role") !== "status") return;
  status.textContent = text;
  clearTimeout(timers.get(status));
  timers.set(status, window.setTimeout(() => { status.textContent = ""; }, STATUS_MS));
}

/** Copies `url` and says whether it worked, next to `button`. */
export async function copyLink(button: HTMLElement, url: string, copiedText: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(url);
    showStatus(button, copiedText);
  } catch {
    // No clipboard (insecure context) or permission refused (decision 9).
    showStatus(button, i18nString("detail.share.failed", "Couldn't copy the link"));
  }
}

/** A copy-only button: `data-copy-url`, and `data-copied-key` for its status text. */
async function onCopyClick(button: HTMLElement): Promise<void> {
  const url = button.dataset.copyUrl;
  if (!url) return;
  await copyLink(button, url, i18nString(button.dataset.copiedKey ?? "detail.share.copied", "Link copied"));
}

async function onClick(event: MouseEvent): Promise<void> {
  const target = event.target as Element | null;
  const copyButton = target?.closest<HTMLElement>("[data-copy-url]");
  if (copyButton) return onCopyClick(copyButton);
  const button = target?.closest<HTMLElement>(".share-button");
  const url = button?.dataset.shareUrl;
  if (!button || !url) return;
  if (typeof navigator.share === "function") {
    try {
      await navigator.share({ url });
      return;
    } catch (error) {
      // The visitor closed the menu: nothing to say (decision 13).
      if (error instanceof DOMException && error.name === "AbortError") return;
    }
  }
  await copyLink(button, url, i18nString("detail.share.copied", "Link copied"));
}

// The buttons are rendered hidden: without JavaScript they would do nothing (decision 12).
for (const button of document.querySelectorAll<HTMLElement>(".share-button[hidden], [data-copy-url][hidden]")) button.hidden = false;
document.addEventListener("click", (event) => { void onClick(event); });
