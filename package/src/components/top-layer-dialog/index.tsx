"use client";

import { useEffect, useLayoutEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

/**
 * Renders its children inside a transparent, full-viewport modal <dialog>.
 *
 * `showModal()` puts the dialog in the browser top layer, above everything the
 * page opened before it (including the page's own modal dialogs), and makes the
 * rest of the page inert, so the page's focus traps can't pull focus out of it.
 * Children position themselves (e.g. `position: fixed`) as they would in the page.
 * Without <dialog> support, children render in place.
 */

const DIALOG_STYLE = [
  "display: block",
  "position: fixed",
  "inset: 0",
  "width: 100%",
  "height: 100%",
  "max-width: none",
  "max-height: none",
  "margin: 0",
  "padding: 0",
  "border: 0",
  "background: transparent",
  "overflow: visible",
  "color: inherit",
  "outline: none",
]
  .map((rule) => `${rule} !important;`)
  .join(" ");

const STYLE_ID = "agentation-top-layer-dialog-style";

function supportsModalDialog(): boolean {
  return typeof HTMLDialogElement !== "undefined" && "showModal" in HTMLDialogElement.prototype;
}

// ::backdrop can't be styled inline
function injectBackdropStyle(): void {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement("style");
  style.id = STYLE_ID;
  style.textContent = "dialog[data-agentation-top-layer]::backdrop { background: transparent !important; }";
  document.head.appendChild(style);
}

export type TopLayerDialogProps = {
  children: ReactNode;
  /** Theme and accent attributes, so color tokens resolve inside the dialog */
  theme: "dark" | "light";
  accent: string;
};

export function TopLayerDialog({ children, theme, accent }: TopLayerDialogProps) {
  const [supported] = useState(supportsModalDialog);
  const [dialog, setDialog] = useState<HTMLDialogElement | null>(null);
  const [container, setContainer] = useState<HTMLDivElement | null>(null);

  useLayoutEffect(() => {
    if (!supported) return;
    injectBackdropStyle();

    const element = document.createElement("dialog");
    element.setAttribute("data-agentation-top-layer", "");
    element.style.cssText = DIALOG_STYLE;
    // Portal target: React listens here, so its handlers run before the
    // propagation stop below
    const inner = document.createElement("div");
    inner.style.cssText = "display: contents;";
    element.appendChild(inner);
    // In body, not in the toolbar layer: that layer moves between dialogs,
    // and moving an open dialog closes it
    document.body.appendChild(element);

    // Keep clicks inside away from the page's "click outside" handlers, which
    // would otherwise close the page's own dialog or menu
    const stop = (e: Event) => e.stopPropagation();
    const events = ["mousedown", "click", "pointerdown"] as const;
    events.forEach((evt) => element.addEventListener(evt, stop));

    const show = () => {
      try {
        element.showModal();
      } catch (err) {
        console.warn("[Agentation] Could not show the feedback popup above the page:", err);
      }
    };

    // Escape is handled by the children (popup cancels with its exit animation)
    const preventClose = (e: Event) => e.preventDefault();
    element.addEventListener("cancel", preventClose);
    // The browser may close it anyway (e.g. repeated Escape): keep it up while mounted
    let mounted = true;
    const reopen = () => {
      if (mounted && element.isConnected && !element.open) show();
    };
    element.addEventListener("close", reopen);

    show();

    setDialog(element);
    setContainer(inner);
    return () => {
      mounted = false;
      events.forEach((evt) => element.removeEventListener(evt, stop));
      element.removeEventListener("cancel", preventClose);
      element.removeEventListener("close", reopen);
      if (element.open) element.close();
      element.remove();
    };
  }, [supported]);

  useEffect(() => {
    if (!dialog) return;
    dialog.setAttribute("data-agentation-theme", theme);
    dialog.setAttribute("data-agentation-accent", accent);
  }, [dialog, theme, accent]);

  if (!supported) return <>{children}</>;
  return container ? createPortal(children, container) : null;
}
