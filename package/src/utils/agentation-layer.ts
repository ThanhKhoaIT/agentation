/**
 * Portal container that keeps Agentation above native modal dialogs.
 *
 * `dialog.showModal()` puts the dialog in the browser top layer (above any z-index)
 * and makes everything outside it inert. While a modal dialog is open, the layer
 * moves inside that dialog (so it stays interactive) and becomes a manual popover
 * shown after the dialog (so it renders above the dialog and its backdrop).
 * While only non-modal dialogs are open, the layer stays in body as a manual popover
 * (above the page's own overlay, whatever its z-index).
 * Without the Popover API, the layer stays in body with the old z-index behavior.
 */

const INLINE_STYLE = "display: contents !important;";

// Overrides the UA popover styles (centered, bordered, padded box)
const POPOVER_STYLE = [
  "display: block",
  "position: fixed",
  "inset: 0 auto auto 0",
  "width: 0",
  "height: 0",
  "margin: 0",
  "padding: 0",
  "border: 0",
  "background: transparent",
  "overflow: visible",
]
  .map((rule) => `${rule} !important;`)
  .join(" ");

function supportsPopover(): boolean {
  return typeof HTMLElement !== "undefined" && "showPopover" in HTMLElement.prototype;
}

function isModalDialog(dialog: HTMLDialogElement): boolean {
  try {
    return dialog.matches(":modal");
  } catch {
    return false;
  }
}

export function createAgentationLayer(): { element: HTMLDivElement; destroy: () => void } {
  const element = document.createElement("div");
  element.setAttribute("data-agentation-layer", "");
  // React Aria modals skip this element when making the rest of the page inert,
  // and don't treat interactions inside it as "interact outside"
  element.setAttribute("data-react-aria-top-layer", "");
  element.style.cssText = INLINE_STYLE;
  document.body.appendChild(element);

  // Keep toolbar clicks away from host "click outside" handlers (modals, dropdowns,
  // drawers). React listens on the portal container itself, so its handlers still run.
  const stop = (e: Event) => e.stopPropagation();
  const events = ["mousedown", "click", "pointerdown"] as const;
  events.forEach((evt) => element.addEventListener(evt, stop));

  // Other modal libraries hide everything outside the modal with inert/aria-hidden,
  // which would make the toolbar unclickable: undo it on the layer
  const BLOCKING_ATTRIBUTES = ["inert", "aria-hidden"];
  const unblock = () => {
    BLOCKING_ATTRIBUTES.forEach((attr) => {
      if (element.hasAttribute(attr)) element.removeAttribute(attr);
    });
  };
  const blockObserver = new MutationObserver(unblock);
  blockObserver.observe(element, { attributes: true, attributeFilter: BLOCKING_ATTRIBUTES });

  if (!supportsPopover()) {
    return {
      element,
      destroy: () => {
        blockObserver.disconnect();
        events.forEach((evt) => element.removeEventListener(evt, stop));
        element.remove();
      },
    };
  }

  // Modal dialogs in the order they opened; the last one is on top
  let modalStack: HTMLDialogElement[] = [];
  let host: HTMLElement = document.body;
  let raised = false;

  const placeLayer = () => {
    modalStack = modalStack.filter((d) => d.isConnected && d.open && isModalDialog(d));
    // Our own popup dialog (TopLayerDialog) is not a page dialog to follow
    const openDialogs = document.querySelectorAll("dialog[open]:not([data-agentation-top-layer])");
    openDialogs.forEach((d) => {
      const dialog = d as HTMLDialogElement;
      if (!modalStack.includes(dialog) && isModalDialog(dialog)) modalStack.push(dialog);
    });
    const target = modalStack[modalStack.length - 1] ?? document.body;
    // Non-modal dialogs (`open` attribute, show()) stay in the page stacking order,
    // usually with the page's own full-screen overlay: raise the layer from body
    const shouldRaise = target !== document.body || openDialogs.length > 0;
    if (target === host && shouldRaise === raised && element.parentElement === target) return;

    host = target;
    raised = shouldRaise;
    // Removing a showing popover from the DOM hides it, so re-show after the move
    if (element.parentElement !== target) target.appendChild(element);
    if (!shouldRaise) {
      element.removeAttribute("popover");
      element.style.cssText = INLINE_STYLE;
    } else {
      element.setAttribute("popover", "manual");
      element.style.cssText = POPOVER_STYLE;
      if (element.matches(":popover-open")) return;
      try {
        element.showPopover();
      } catch (err) {
        console.warn("[Agentation] Could not raise toolbar above dialog:", err);
      }
    }
  };

  // `open` toggles catch showModal()/close(); childList catches a dialog (and the
  // layer inside it) being removed from the DOM while still open
  const observer = new MutationObserver(placeLayer);
  observer.observe(document.documentElement, {
    subtree: true,
    childList: true,
    attributes: true,
    attributeFilter: ["open"],
  });
  placeLayer();

  return {
    element,
    destroy: () => {
      observer.disconnect();
      blockObserver.disconnect();
      events.forEach((evt) => element.removeEventListener(evt, stop));
      element.remove();
    },
  };
}
