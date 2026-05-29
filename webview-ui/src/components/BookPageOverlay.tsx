/**
 * Imperative DOM helpers for managing page boundary overlay in book view mode.
 *
 * The overlay is a div inserted as a child of the editor content's parent,
 * positioned absolutely and sized to match the scrollable content height.
 * It shows dashed horizontal lines at page break positions plus page numbers.
 */

let overlayElement: HTMLElement | null = null;
let currentPosition: PageNumberPosition = 'right';
let currentPageHeightPx = 0;
let currentMarginVerticalPx = 0;
let resizeObserver: ResizeObserver | null = null;
let mutationObserver: MutationObserver | null = null;

type PageNumberPosition = 'left' | 'center' | 'right';

/**
 * Converts a CSS dimension string to pixels.
 * Supports: px, in, cm, em, rem.
 */
function cssDimToPx(value: string): number {
  const match = value.trim().match(/^([\d.]+)\s*(px|in|cm|em|rem)?$/);
  if (!match) return parseFloat(value) || 0;
  const num = parseFloat(match[1]);
  const unit = match[2] || 'px';
  switch (unit) {
    case 'px': return num;
    case 'in': return num * 96;
    case 'cm': return (num / 2.54) * 96;
    case 'em':
    case 'rem': return num * 16;
    default: return num;
  }
}

function getEditorContent(): HTMLElement | null {
  return document.querySelector('.mdx-content[contenteditable="true"]') as HTMLElement | null;
}

/** Align overlay position and size with the editor content area */
function syncOverlayPosition(): void {
  if (!overlayElement) return;
  const content = getEditorContent();
  if (!content) return;
  const parent = content.parentElement;
  if (!parent) return;

  const contentRect = content.getBoundingClientRect();
  const parentRect = parent.getBoundingClientRect();
  overlayElement.style.left = `${contentRect.left - parentRect.left}px`;
  overlayElement.style.width = `${contentRect.width}px`;
}

function renderPageBreaks(): void {
  if (!overlayElement) return;
  const content = getEditorContent();
  if (!content) return;

  // Sync overlay position to content area before rendering breaks
  syncOverlayPosition();

  const scrollHeight = content.scrollHeight;
  const pageHeight = currentPageHeightPx || 1;

  // Update overlay height to match scrollable content
  overlayElement.style.height = `${scrollHeight}px`;

  // Effective content height per page = pageHeight minus top/bottom margins
  // Vertical margin is not visible as CSS padding — it only affects the page break calculation
  const effectivePageHeight = pageHeight - 2 * currentMarginVerticalPx;
  // Number of pages based on effective content area
  const numPages = Math.max(0, Math.ceil(scrollHeight / effectivePageHeight) - 1);
  let html = '';
  for (let i = 1; i <= numPages; i++) {
    // Page break at i * effectiveContentHeight (no offset — no CSS padding)
    const top = i * effectivePageHeight;
    const pageNum = i + 1;
    const posClass = `book-page-number-${currentPosition}`;
    html += `<div class="book-page-break" style="top:${top}px"><span class="book-page-number ${posClass}">${pageNum}</span></div>`;
  }
  overlayElement.innerHTML = html;
}

function setupObservers(): void {
  const content = getEditorContent();
  if (!content) return;

  // Clean old observers first
  if (resizeObserver) {
    resizeObserver.disconnect();
    resizeObserver = null;
  }
  if (mutationObserver) {
    mutationObserver.disconnect();
    mutationObserver = null;
  }

  resizeObserver = new ResizeObserver(() => renderPageBreaks());
  resizeObserver.observe(content);

  mutationObserver = new MutationObserver(() => renderPageBreaks());
  mutationObserver.observe(content, {
    childList: true,
    subtree: true,
    characterData: true,
  });
}

export function createPageOverlay(
  pageHeight?: string,
  position?: PageNumberPosition,
  marginVertical?: string,
): void {
  setPosition(position || 'right');
  if (pageHeight) {
    currentPageHeightPx = cssDimToPx(pageHeight);
  }
  if (marginVertical !== undefined) {
    currentMarginVerticalPx = cssDimToPx(marginVertical);
  }

  destroyPageOverlay();

  const content = getEditorContent();
  if (!content) return;

  const parent = content.parentElement;
  if (!parent) return;

  // Ensure the parent has position: relative for absolute positioning
  const origParentPos = parent.style.position;
  if (!origParentPos || origParentPos === 'static') {
    parent.style.position = 'relative';
  }

  const overlay = document.createElement('div');
  overlay.className = 'book-page-overlay';
  overlay.setAttribute('aria-hidden', 'true');
  parent.appendChild(overlay);
  overlayElement = overlay;

  renderPageBreaks();
  setupObservers();
}

/**
 * Update only the page number position without destroying/recreating the overlay.
 */
export function setPosition(position: PageNumberPosition): void {
  currentPosition = position;

  if (!overlayElement) return;

  // Update all existing page-number spans in-place
  const spans = overlayElement.querySelectorAll('.book-page-number');
  for (const span of spans) {
    span.className = `book-page-number book-page-number-${position}`;
  }
}

/**
 * Update the page height without destroying/recreating the overlay.
 */
export function setPageHeight(pageHeight: string): void {
  currentPageHeightPx = cssDimToPx(pageHeight);
  renderPageBreaks();
}

/**
 * Update margin values without destroying/recreating the overlay.
 */
export function setMargins(marginVertical: string): void {
  currentMarginVerticalPx = cssDimToPx(marginVertical);
  if (overlayElement) {
    renderPageBreaks();
  }
}

export function overlayExists(): boolean {
  return overlayElement !== null && overlayElement.parentElement !== null;
}

export function destroyPageOverlay(): void {
  if (resizeObserver) {
    resizeObserver.disconnect();
    resizeObserver = null;
  }
  if (mutationObserver) {
    mutationObserver.disconnect();
    mutationObserver = null;
  }
  if (overlayElement) {
    const parent = overlayElement.parentElement;
    if (parent) {
      parent.removeChild(overlayElement);
    }
    overlayElement = null;
  }
}
