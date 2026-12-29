import { dockApps } from '#constants';
import React, { useRef, useEffect, useState } from 'react'
import { flushSync } from 'react-dom';
import useDockStore from '#store/dock';
import { prefetchWindow } from '#windows/registry';
import { getDockApp, openDockApp } from '../lib/appLauncher';
import {
  beginDockGap,
  endDockGap,
  getDockInsertIndex,
  isOverDock,
  releaseDockGap,
  updateDockGap,
} from '../lib/dockDrop';
import { loadGsapWhenIdle } from '../lib/gsap';

// Below this offset a press-release is treated as a plain click on the icon.
const CLICK_SLOP = 6;

// Magnifier. The peak applies to the icon under the pointer; the falloff is
// measured in pixels, so neighbours keep a clear in-between size while the far
// end of the row sits exactly at rest.
const MAG_PEAK_SCALE = 1.25;
const MAG_PEAK_LIFT = -20;
const MAG_RADIUS = 210;
const MAG_DURATION = 0.2;
// Gap between the tooltip and the Dock slot it labels.
const TOOLTIP_GAP = 28;

// Mirrors `.desktop-app-icon` in index.css. The drop point is the centre of the
// icon artwork, and the clamps keep the whole button (icon + label) inside the
// same 8px viewport margin the desktop uses when it restores positions.
const DESKTOP_ICON_IMG = 88;
const DESKTOP_ICON_WIDTH = 110;
const DESKTOP_ICON_HEIGHT = 109; // 88 icon + 2 gap + ~19 one-line label
const DESKTOP_ICON_MARGIN = 8;

const Dock = React.memo(() => {
  const [isMobile, setIsMobile] = useState(() => typeof window !== 'undefined' && window.innerWidth <= 640);
  const dockRef = useRef(null);
  const dockRootRef = useRef(null);
  const containerRef = useRef(null);
  const [tooltip, setTooltip] = useState({ show: false, text: '', x: 0, y: 0 });
  const draggingRef = useRef(false);
  const lastDragEndRef = useRef(0);
  const resetIconsRef = useRef(null);
  // State for the Dock-internal drag currently in flight (origin slot + Esc
  // cancellation flag).
  const activeDragRef = useRef(null);
  // External drags (desktop app icons) also freeze the magnifier; a ref keeps
  // the Draggable-creating effect from being torn down mid-drag.
  const dragKindRef = useRef(null);

  const dockOrder = useDockStore((state) => state.dockOrder);
  const dragKind = useDockStore((state) => state.dragKind);
  const dockHover = useDockStore((state) => state.dockHover);
  const setDragState = useDockStore((state) => state.setDragState);
  const moveToDesktop = useDockStore((state) => state.moveToDesktop);
  const moveToDock = useDockStore((state) => state.moveToDock);

  // Mobile keeps every app in the Dock (no desktop icons there) and never drags.
  const apps = isMobile ? dockApps : dockOrder.map(getDockApp).filter(Boolean);
  const dropClassName = isMobile
    ? ''
    : (dragKind === 'desktop-app' || dragKind === 'dock') && dockHover
      ? 'dock-drop-active'
      : dragKind === 'folder' && dockHover
        ? 'dock-drop-blocked'
        : '';
  const dockClassName = [isMobile ? 'mobile-dock-no-scrollbar' : '', dropClassName].filter(Boolean).join(' ');

  // Desktop drags never own the Dock tooltip, and the magnifier stays frozen
  // until the drop is resolved.
  useEffect(() => {
    dragKindRef.current = dragKind;
    if (!dragKind) return;
    setTooltip({ show: false, text: '', x: 0, y: 0 });
    // A drag is starting: drop the magnifier instantly so the drop gap reads
    // the Dock's resting padding as its base.
    resetIconsRef.current?.(true);
  }, [dragKind]);

  useEffect(() => {
    const checkMobile = () => {
      setIsMobile(window.innerWidth <= 640);
    };

    checkMobile();
    window.addEventListener('resize', checkMobile);
    return () => window.removeEventListener('resize', checkMobile);
  }, []);

  useEffect(() => {
    const dock = dockRef.current;
    if (!dock || isMobile) return;

    let cleanup = () => {};
    let cancelled = false;

    // Defer GSAP until the shell is painted
    loadGsapWhenIdle().then(({ gsap, Draggable }) => {
      if (cancelled) return;
      // register before create (guarantees no white-screen race)
      gsap.registerPlugin(Draggable);

      const icons = dock.querySelectorAll('.dock-icon');
      // Slot centres come from the wrappers: the magnifier only transforms the
      // inner `.dock-icon`, so their rects stay put while the row animates.
      const items = dock.querySelectorAll('.dock-item');
      const centers = () => Array.from(items).map((el) => {
        const r = el.getBoundingClientRect();
        return r.left + r.width / 2;
      });

      const animateIcons = (pointerX) => {
        const slots = centers();
        icons.forEach((icon, i) => {
          // Smoothstep falloff: reaches exactly 0 at MAG_RADIUS, so the far end
          // of the row never lifts. At rest every value collapses to 1 / 0.
          const t = Math.min(1, Math.abs(pointerX - slots[i]) / MAG_RADIUS);
          const intensity = 1 - t * t * (3 - 2 * t);
          gsap.to(icon, {
            scale: 1 + (MAG_PEAK_SCALE - 1) * intensity,
            y: MAG_PEAK_LIFT * intensity,
            duration: MAG_DURATION,
            ease: 'power1.out',
            overwrite: 'auto'
          })
        })
      }

      const handleMouseMove = (e) => {
        // The drag owns the wrapper transform; never let the magnifier write
        // to an icon while a drag is in flight (dock item or external).
        if (draggingRef.current || dragKindRef.current) return;
        animateIcons(e.clientX);
      }

      const resetIcons = (immediate = false) => {
        const icon = { y: 0, scale: 1 };
        // Kill a pending lift tween first: a leftover one would keep writing the
        // magnified values and fight the next pointer frame.
        gsap.killTweensOf(icons);
        if (immediate) {
          gsap.set(icons, icon);
        } else {
          gsap.to(icons, { ...icon, duration: 0.3, ease: 'power1.out' });
        }
      }

      const handleMouseLeave = () => {
        if (draggingRef.current || dragKindRef.current) return;
        resetIcons();
        setTooltip({ show: false, text: '', x: 0, y: 0 });
      }

      resetIconsRef.current = resetIcons;

      dock.addEventListener('mousemove', handleMouseMove);
      dock.addEventListener('mouseleave', handleMouseLeave);

      // Drag lives on the wrapper (`.dock-item`), so it can never fight the
      // magnifier writing scale/y on the inner `.dock-icon`.
      const dragInstances = [];

      // Animates an item back to its layout slot and repairs the Draggable's
      // cached x/y, which would otherwise start the next drag with an offset.
      const settleItem = (target, x, y, duration = 0.25) => {
        gsap.killTweensOf(target);
        gsap.to(target, {
          x,
          y,
          duration,
          ease: 'power2.out',
          onComplete: () => {
            gsap.set(target, { x: 0, y: 0, clearProps: 'transform' });
            const instance = Draggable.get(target);
            if (instance) {
              instance.x = 0;
              instance.y = 0;
            }
            target.style.zIndex = '';
          },
        });
      };

      const handleInternalKeyDown = (e) => {
        if (e.key !== 'Escape' || !activeDragRef.current) return;
        // Esc abandons the reorder: the icon and the Dock both go back home.
        activeDragRef.current.cancelled = true;
        e.stopPropagation();
        endDockGap({ immediate: false });
        setDragState({ kind: null });
      };

      dock.querySelectorAll('.dock-item').forEach((item) => {
        const trigger = item.querySelector('.dock-icon');
        const appId = item.dataset.dockAppId;
        if (!trigger || !appId) return;

        const [instance] = Draggable.create(item, {
          trigger,
          dragClickables: true,
          allowContextMenu: true,
          // Keep GSAP's own threshold identical to the click threshold below,
          // so a few pixels of jitter can never turn a tap into a drag.
          minimumMovement: CLICK_SLOP,
          onDragStart() {
            draggingRef.current = true;
            resetIconsRef.current?.(true);
            setTooltip({ show: false, text: '', x: 0, y: 0 });
            // Lift the dock while dragging so the icon stays visible above
            // any open window.
            if (dockRootRef.current) dockRootRef.current.style.zIndex = '99999';
            this.target.style.zIndex = '30';

            // Internal preview: the dragged item is excluded from its own gap
            // and remembers the slot it came from.
            const originIndex = useDockStore.getState().dockOrder.indexOf(appId);
            beginDockGap(gsap, { excludeId: appId });
            activeDragRef.current = { appId, originIndex, cancelled: false };

            window.addEventListener('keydown', handleInternalKeyDown, true);
            // Same drop feedback as an external drag: the Dock lights up while
            // the icon is over it.
            setDragState({ kind: 'dock', overDock: true });
          },
          onDrag() {
            const overDock = isOverDock(this.pointerX, this.pointerY);
            updateDockGap(this.pointerX, overDock);
            this.target.style.cursor = overDock ? 'grabbing' : 'copy';
            setDragState({ kind: 'dock', overDock });
          },
          onDragEnd() {
            const pointerX = this.pointerX;
            const pointerY = this.pointerY;
            const releaseX = this.x;
            const releaseY = this.y;
            const drag = activeDragRef.current;
            activeDragRef.current = null;
            window.removeEventListener('keydown', handleInternalKeyDown, true);
            setDragState({ kind: null });

            const moved = Math.abs(releaseX) > CLICK_SLOP || Math.abs(releaseY) > CLICK_SLOP;
            const overDock = isOverDock(pointerX, pointerY);
            const originIndex = drag?.originIndex
              ?? useDockStore.getState().dockOrder.indexOf(appId);

            draggingRef.current = false;
            if (dockRootRef.current) dockRootRef.current.style.zIndex = '';
            this.target.style.cursor = '';

            if (!moved) {
              // Inside the click threshold this is a tap, not a drag. GSAP
              // already swallowed the native click (it suppresses clicks as
              // soon as a drag starts), so open the window directly and use
              // the timestamp to reject the click if one does slip through.
              endDockGap({ immediate: true });
              lastDragEndRef.current = performance.now();
              settleItem(this.target, 0, 0);
              resetIconsRef.current?.(true);
              openDockApp(getDockApp(appId));
              return;
            }

            // A real drag must never also fire the icon's click handler.
            lastDragEndRef.current = performance.now();

            if (drag?.cancelled) {
              settleItem(this.target, 0, 0);
              resetIconsRef.current?.(true);
              return;
            }

            if (overDock) {
              const insertAt = getDockInsertIndex(pointerX);

              if (insertAt >= 0 && insertAt !== originIndex) {
                // The predicted gap is already where the icon has to land;
                // hand the shifts over to the real order in the same task so
                // nothing can flash in between.
                const released = releaseDockGap();
                const slot = released?.slot || 0;
                const delta = (insertAt - originIndex) * slot;

                flushSync(() => moveToDock(appId, insertAt));

                if (delta) {
                  // The flow slot moved by `delta`; pin the icon to the
                  // pointer first, then glide it into its new slot.
                  gsap.set(this.target, { x: releaseX - delta, y: releaseY });
                }
                settleItem(this.target, 0, 0, 0.24);
              } else {
                // Released over its own slot: no reorder, no storage write.
                endDockGap({ immediate: true });
                settleItem(this.target, 0, 0);
              }

              resetIconsRef.current?.(true);
              return;
            }

            // Dropped outside the Dock: move the icon onto the desktop.
            endDockGap({ immediate: true });
            const home = document.getElementById('home');
            const origin = home ? home.getBoundingClientRect() : { left: 0, top: 0 };
            // Positions are stored relative to #home, so the viewport clamps
            // also subtract its origin (the desktop starts below the top bar).
            const maxX = window.innerWidth - origin.left - DESKTOP_ICON_WIDTH - DESKTOP_ICON_MARGIN;
            const maxY = window.innerHeight - origin.top - DESKTOP_ICON_HEIGHT - DESKTOP_ICON_MARGIN;
            const x = Math.min(Math.max(pointerX - origin.left - DESKTOP_ICON_WIDTH / 2, DESKTOP_ICON_MARGIN), maxX);
            const y = Math.min(Math.max(pointerY - origin.top - DESKTOP_ICON_IMG / 2, DESKTOP_ICON_MARGIN), maxY);
            gsap.set(this.target, { x: 0, y: 0, clearProps: 'transform' });
            this.target.style.zIndex = '';
            moveToDesktop(appId, x, y);
            resetIconsRef.current?.(true);
          },
        });

        if (instance) dragInstances.push(instance);
      });

      cleanup = () => {
        dock.removeEventListener('mousemove', handleMouseMove);
        dock.removeEventListener('mouseleave', handleMouseLeave);
        gsap.set(icons, { y: 0, scale: 1 });
        dragInstances.forEach((instance) => instance.kill());
      };
    });

    return () => {
      cancelled = true;
      cleanup();
      draggingRef.current = false;
      activeDragRef.current = null;
      resetIconsRef.current = null;
      if (dockRootRef.current) dockRootRef.current.style.zIndex = '';
    };
  }, [isMobile, dockOrder, moveToDesktop, moveToDock]);

  useEffect(() => {
    if (!isMobile || !containerRef.current) return;

    const container = containerRef.current;
    let touchStartX = 0;
    let touchEndX = 0;
    let scrollLeft = 0;
    let isScrolling = false;

    const handleTouchStart = (e) => {
      touchStartX = e.touches[0].clientX;
      scrollLeft = container.scrollLeft;
      isScrolling = true;
    };

    const handleTouchMove = (e) => {
      if (!isScrolling) return;
      touchEndX = e.touches[0].clientX;
      const diff = touchStartX - touchEndX;
      container.scrollLeft = scrollLeft + diff;
    };

    const handleTouchEnd = () => {
      isScrolling = false;
    };

    container.addEventListener('touchstart', handleTouchStart, { passive: true });
    container.addEventListener('touchmove', handleTouchMove, { passive: true });
    container.addEventListener('touchend', handleTouchEnd);

    return () => {
      container.removeEventListener('touchstart', handleTouchStart);
      container.removeEventListener('touchmove', handleTouchMove);
      container.removeEventListener('touchend', handleTouchEnd);
    };
  }, [isMobile]);

  return (
    <>
      <section
        id='dock'
        ref={dockRootRef}
        className={dockClassName}
        style={isMobile ? {
          position: 'fixed !important',
          bottom: '24px !important',
          left: '50% !important',
          right: 'auto !important',
          top: 'auto !important',
          transform: 'translateX(-50%) !important',
          zIndex: 9999,
          width: '350px',
          maxWidth: '350px',
          minWidth: '350px',
          padding: '6px',
          margin: '0',
          background: 'rgba(255, 255, 255, 0.1)',
          backdropFilter: 'blur(20px)',
          WebkitBackdropFilter: 'blur(20px)',
          borderRadius: '20px',
          border: '1px solid rgba(255, 255, 255, 0.2)',
          overflowX: 'auto',
          overflowY: 'hidden',
          WebkitOverflowScrolling: 'touch',
          scrollSnapType: 'x mandatory',
          display: 'flex',
          flexDirection: 'row',
          justifyContent: 'flex-start',
          alignItems: 'center',
          flexWrap: 'nowrap',
          gap: '8px',
          scrollbarWidth: 'none',
          msOverflowStyle: 'none'
        } : {}}
      >
        <div
          ref={containerRef}
          className='dock-scroll-container'
          style={isMobile ? {
            width: 'auto',
            minWidth: 'fit-content',
            padding: '0',
            margin: '0',
            overflow: 'visible',
            display: 'flex',
            flexDirection: 'row',
            justifyContent: 'flex-start',
            alignItems: 'center',
            flexWrap: 'nowrap',
            gap: '6px',
            flex: 'none',
            background: 'transparent',
            borderRadius: '0',
            border: 'none'
          } : {}}
        >
          <div
            ref={dockRef}
            className='dock-container'
            style={isMobile ? {
              width: 'auto',
              minWidth: 'fit-content',
              padding: '0',
              margin: '0',
              overflow: 'visible',
              display: 'flex',
              flexDirection: 'row',
              justifyContent: 'flex-start',
              alignItems: 'center',
              flexWrap: 'nowrap',
              gap: '6px',
              flex: 'none',
              background: 'transparent',
              borderRadius: '0',
              border: 'none',
              backdropFilter: 'none',
              transition: 'none'
            } : {}}
          >
            {apps.map((app) => {
              const { id, name, icon, canOpen, action, tooltip: tooltipText } = app;

              return (
              <div
                key={id}
                data-dock-app-id={id}
                className='dock-item relative flex justify-center'
                onClick={(e) => {
                  // The magnifier lifts the icon off its slot, so the band it
                  // vacated still belongs to this app: a click there must open
                  // it too. Clicks on the icon itself are handled by the button.
                  if (e.target.closest('.dock-icon')) return;
                  if (performance.now() - lastDragEndRef.current < 300) return;
                  openDockApp(app);
                }}
                style={isMobile ? {
                  width: '64px',
                  height: '64px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: '0',
                  scrollSnapAlign: 'start'
                } : {}}
              >
                <button
                  type='button'
                  className='dock-icon'
                  aria-label={name}
                  disabled= {!canOpen}
                  onClick={(e) => {
                    e.stopPropagation();
                    // A drag that just finished must not also open the window.
                    if (performance.now() - lastDragEndRef.current < 300) return;
                    openDockApp(app);
                    e.currentTarget.blur();
                  }}
                  onMouseEnter={isMobile ? undefined : (e) => {
                    if (dragKind || draggingRef.current) return;
                    // Anchor on the slot, not the icon: the magnifier scales the
                    // icon in place, so the tooltip must not chase it.
                    const item = e.currentTarget.parentElement;
                    if (!item) return;
                    const r = item.getBoundingClientRect();
                    setTooltip({
                      show: true,
                      text: tooltipText || name,
                      x: r.left + r.width / 2,
                      y: r.top - TOOLTIP_GAP
                    });
                  }}
                  onPointerEnter={() => prefetchWindow(action === 'trash' ? 'finder' : id)}
                  onFocus={() => prefetchWindow(action === 'trash' ? 'finder' : id)}
                  style={isMobile ? {
                    width: '64px',
                    height: '64px',
                    padding: '0',
                    margin: '0',
                    background: 'transparent',
                    border: 'none',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    touchAction: 'manipulation'
                  } : {}}

                >
                  <img
                    src={`/images/${icon}`}
                    alt={name}
                    loading='lazy'
                    className={!canOpen ? 'opacity-60' : ''}
                    style={isMobile ? {
                      width: '70px',
                      height: '70px',
                      objectFit: 'cover',
                      objectPosition: 'center'
                    } : {}}
                  />
                </button>
              </div>
              );
            })}
          </div>
        </div>
      </section>
      {!isMobile && (
        <div
          style={{
            position: 'fixed',
            left: tooltip.show ? tooltip.x : -9999,
            top: tooltip.show ? tooltip.y : -9999,
            transform: 'translate(-50%, -100%)',
            fontSize: '12px',
            padding: '5px 12px',
            borderRadius: '20px',
            backgroundColor: 'rgba(255, 255, 255, 0.15)',
            backdropFilter: 'blur(20px)',
            WebkitBackdropFilter: 'blur(20px)',
            color: '#ffffff',
            whiteSpace: 'nowrap',
            lineHeight: '1.5',
            boxShadow: 'inset 0 1px 0 rgba(255, 255, 255, 0.2)',
            zIndex: 99999,
            pointerEvents: 'none',
            minWidth: '30px',
            textAlign: 'center',
            border: '1px solid rgba(255, 255, 255, 0.18)',
            // Only fade: left/top are set once per hover, so a positional
            // transition would leave the tooltip trailing.
            transition: 'opacity 0.15s ease',
            opacity: tooltip.show ? 1 : 0,
            visibility: tooltip.show ? 'visible' : 'hidden'
          }}
        >
          {tooltip.text}
        </div>
      )}
    </>
  )
});

Dock.displayName = 'Dock';

export default Dock