// Hit-testing and "make room" helpers shared by the Dock and the desktop drag
// targets. Everything works in client (viewport) coordinates because that is
// what GSAP's Draggable exposes as `pointerX` / `pointerY`.
//
// Two gap modes:
//  * external — a desktop app icon is dragged over the Dock. The Dock grows by
//    one slot and the icons split symmetrically around the insertion point
//    (left half moves left, right half moves right). The glass itself stays
//    horizontally centered: paddings grow on both sides, so the extra slot is
//    shared and the container never shifts net-left or net-right.
//  * internal — an icon owned by the Dock is dragged to a new position. The
//    Dock keeps its size (no icon is added) and the icons between the origin
//    and the drop point shift by exactly one slot, opening the hole where the
//    icon will land.
//
// Both modes are predictive: after the store commits the new order, the
// resulting layout is pixel-identical to the gap preview, so releasing never
// needs a "collapse" tween (and can never leave a residual offset behind).

const HIT_MARGIN = 28;
const GAP_DURATION = 0.18;

const getDock = () => document.getElementById('dock');

/**
 * Insertion index measured against the untouched geometry captured when the
 * drag started. Using the original rects instead of the live ones is
 * mandatory: once the dock opens a gap, the icons around it are shifted, so
 * live coordinates would feed the shift back into the index and make the gap
 * jitter between two positions.
 */
const indexFromRects = (rects, x) => {
  let index = 0;
  for (const rect of rects) {
    if (rect.center < x) index += 1;
  }
  return index;
};

export const isOverDock = (x, y) => {
  const dock = getDock();
  if (!dock) return false;

  const rect = dock.getBoundingClientRect();
  return (
    x >= rect.left
    && x <= rect.right
    && y >= rect.top - HIT_MARGIN
    && y <= rect.bottom + HIT_MARGIN
  );
};

// Active "make room" session. Holds the cached geometry and the elements GSAP
// is currently shifting.
let gapSession = null;
// A session whose gap is animating back closed (pointer left the Dock, Esc).
// Kept separate so a fresh drag can always wipe it without surprises.
let activeClose = null;

/**
 * Drops the last inline declaration the gap mechanics wrote. When nothing else
 * is left on the element, the empty `style` attribute goes away too so the
 * settled Dock is byte-for-byte the resting one.
 */
const clearContainerInline = (container) => {
  container.style.transition = '';
  if (container.getAttribute('style') === '') container.removeAttribute('style');
};

const clearVisualsNow = (session) => {
  const { gsap, items, container, baseLeft, baseRight, mode } = session;
  gsap.killTweensOf(items);
  gsap.killTweensOf(container);

  gsap.set(items, { x: 0, clearProps: 'transform' });

  if (mode === 'external') {
    gsap.set(container, {
      paddingLeft: baseLeft,
      paddingRight: baseRight,
      clearProps: 'transform,paddingLeft,paddingRight',
    });
    clearContainerInline(container);
  }
};

const cancelClose = () => {
  const session = activeClose;
  if (!session) return;
  activeClose = null;
  clearVisualsNow(session);
};

/**
 * Symmetric collapse: every icon and both paddings go back to zero at the same
 * time, so no edge or icon ends up offset. The session is detached first by the
 * caller, which keeps a new drag from ever reading a half-closed geometry.
 */
const settleVisuals = (session) => {
  const { gsap, items, container, baseLeft, baseRight, mode } = session;
  activeClose = session;
  gsap.killTweensOf(items);
  gsap.killTweensOf(container);

  const finish = () => {
    gsap.set(items, { clearProps: 'transform' });
    if (mode === 'external') {
      gsap.set(container, { clearProps: 'paddingLeft,paddingRight,transform' });
      clearContainerInline(container);
    }
    if (activeClose === session) activeClose = null;
  };

  gsap.to(items, {
    x: 0,
    duration: GAP_DURATION,
    ease: 'power2.out',
    overwrite: 'auto',
  });

  if (mode === 'external') {
    gsap.to(container, {
      paddingLeft: baseLeft,
      paddingRight: baseRight,
      duration: GAP_DURATION,
      ease: 'power2.out',
      overwrite: 'auto',
      onComplete: finish,
    });
  } else {
    gsap.delayedCall(GAP_DURATION, finish);
  }
};

const closeGap = () => {
  const session = gapSession;
  if (!session || session.index === -1) return;

  session.index = -1;
  session.closing = true;
  settleVisuals(session);
};

const applyGap = (session, index) => {
  const {
    gsap, items, slot, container, baseLeft, baseRight, mode, originIndex,
  } = session;
  const half = slot / 2;

  items.forEach((el, i) => {
    let shift = 0;

    if (mode === 'external') {
      // Half a slot each way: the hole in the middle is one full slot, while
      // the container's left and right edges each grow by half a slot.
      shift = i < index ? -half : half;
    } else if (index > originIndex && i >= originIndex && i < index) {
      // Dragged right: the icons it passes over move one slot left.
      shift = -slot;
    } else if (index < originIndex && i >= index && i < originIndex) {
      // Dragged left: the icons it passes over move one slot right.
      shift = slot;
    }

    gsap.to(el, {
      x: shift,
      duration: GAP_DURATION,
      ease: 'power2.out',
      overwrite: 'auto',
    });
  });

  if (mode === 'external') {
    gsap.to(container, {
      paddingLeft: baseLeft + half,
      paddingRight: baseRight + half,
      duration: GAP_DURATION,
      ease: 'power2.out',
      overwrite: 'auto',
    });
  }
};

/**
 * Called when a drag starts: caches every relevant dock item's original rect,
 * the slot pitch and the container paddings, so later shifts can be animated
 * without ever re-reading shifted coordinates.
 *
 * `excludeId` switches to internal mode (the dragged Dock icon never takes part
 * in its own gap) and records its original index.
 */
export const beginDockGap = (gsap, { excludeId = null } = {}) => {
  endDockGap({ immediate: true });

  const dock = getDock();
  const container = dock?.querySelector('.dock-container');
  const allItems = dock ? Array.from(dock.querySelectorAll('[data-dock-app-id]')) : [];
  if (!dock || !container || !allItems.length) return null;

  const mode = excludeId ? 'internal' : 'external';
  const foundIndex = excludeId
    ? allItems.findIndex((el) => el.dataset.dockAppId === excludeId)
    : -1;
  const items = excludeId
    ? allItems.filter((el) => el.dataset.dockAppId !== excludeId)
    : allItems;

  const rects = items.map((el) => {
    const rect = el.getBoundingClientRect();
    return { left: rect.left, width: rect.width, center: rect.left + rect.width / 2 };
  });

  const computed = getComputedStyle(container);
  const baseLeft = Number.parseFloat(computed.paddingLeft) || 0;
  const baseRight = Number.parseFloat(computed.paddingRight) || 0;

  // One slot = icon width + flex gap. Measuring it from the distance between
  // neighbours is wrong in internal mode: the dragged item was filtered out,
  // so the two icons on either side of its hole are two slots apart. Use the
  // real element width plus the container's column gap instead, falling back
  // to the median step (which shrugs off the single double-width hole).
  const flexGap = Number.parseFloat(computed.columnGap) || 0;
  let slot = (rects[0]?.width || 0) + flexGap;
  if (!slot) {
    const steps = [];
    for (let i = 1; i < rects.length; i += 1) {
      const step = rects[i].left - rects[i - 1].left;
      if (step > 0) steps.push(step);
    }
    steps.sort((a, b) => a - b);
    slot = steps[Math.floor((steps.length - 1) / 2)] || 0;
  }
  // Nothing measurable (dock hidden): skip the preview entirely rather than
  // guessing a slot pitch that would no longer match the real layout.
  if (!slot) return null;

  // The container transitions its background on hover; a CSS transition on
  // padding would smear every GSAP tick during an external drag.
  if (mode === 'external') container.style.transition = 'none';

  gapSession = {
    gsap,
    container,
    items,
    rects,
    slot,
    baseLeft,
    baseRight,
    mode,
    originIndex: foundIndex < 0 ? 0 : foundIndex,
    index: -1,
    closing: false,
  };

  return gapSession;
};

/**
 * Opens / moves / closes the dock gap for the current pointer position.
 * Re-layouts only when the insertion index actually changed. Returns the
 * current index (or -1 when the pointer is not over the dock).
 */
export const updateDockGap = (x, overDock) => {
  const session = gapSession;
  if (!session) return -1;

  if (!overDock) {
    closeGap();
    return -1;
  }

  // Re-entering while the gap is still collapsing re-opens it from wherever
  // the tween currently is instead of waiting for the collapse to finish.
  if (session.closing) {
    session.closing = false;
    if (activeClose === session) activeClose = null;
  }

  const index = indexFromRects(session.rects, x);
  if (index === session.index) return index;

  session.index = index;
  applyGap(session, index);

  return index;
};

/**
 * Release path for a real drop. Clears every preview transform right away —
 * callers commit the new order in the same task (flushSync), so the final
 * layout lands before the next paint and is identical to the preview. Returns
 * the cached session info (slot / origin index) for the release animation.
 */
export const releaseDockGap = () => {
  const session = gapSession;
  if (!session) return null;

  gapSession = null;
  if (activeClose === session) activeClose = null;
  clearVisualsNow(session);

  return {
    index: session.index,
    slot: session.slot,
    originIndex: session.originIndex,
    mode: session.mode,
  };
};

/**
 * Ends the session and wipes every transform / padding it wrote. With
 * `immediate: false` it animates the symmetric collapse instead of snapping.
 */
export const endDockGap = ({ immediate = true } = {}) => {
  const session = gapSession;
  gapSession = null;

  if (!session) {
    cancelClose();
    return;
  }

  activeClose = null;
  if (immediate) {
    clearVisualsNow(session);
  } else {
    settleVisuals(session);
  }
};

/** How many dock items sit left of the pointer — the insertion index. */
export const getDockInsertIndex = (x) => {
  if (gapSession) return indexFromRects(gapSession.rects, x);

  const dock = getDock();
  if (!dock) return 0;

  const items = dock.querySelectorAll('[data-dock-app-id]');
  let index = 0;

  items.forEach((item) => {
    const rect = item.getBoundingClientRect();
    if (rect.left + rect.width / 2 < x) index += 1;
  });

  return index;
};
