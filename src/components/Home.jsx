import { locations } from "#constants"
import useDockStore from "#store/dock";
import useLocationStore from "#store/location";
import useWindowStore from "#store/window";
import { getDockApp, openDockApp } from "../lib/appLauncher";
import { beginDockGap, endDockGap, getDockInsertIndex, isOverDock, releaseDockGap, updateDockGap } from "../lib/dockDrop";
import { prefetchWindow } from "#windows/registry";
import clsx from "clsx";
import React, { useCallback, useEffect, useLayoutEffect } from "react";
import { flushSync } from "react-dom";
import { loadGsapWhenIdle } from "../lib/gsap";

const projects = locations.work?.children ?? [];

const FOLDER_POSITIONS_KEY = 'desktop-folder-positions';
const PROJECT_IDS = new Set(projects.map((project) => String(project.id)));

/**
 * Reads persisted folder offsets. Anything missing, malformed, out of range or
 * no longer attached to a known folder id is ignored so a bad entry can never
 * break the desktop. Returns `{ [folderId]: { x, y } }`.
 */
const readFolderPositions = () => {
  try {
    const raw = window.localStorage.getItem(FOLDER_POSITIONS_KEY);
    if (!raw) return {};

    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};

    const positions = {};
    for (const [id, value] of Object.entries(parsed)) {
      if (!PROJECT_IDS.has(id)) continue;
      if (!value || typeof value !== 'object') continue;

      const { x, y } = value;
      if (!Number.isFinite(x) || !Number.isFinite(y)) continue;

      positions[id] = { x, y };
    }
    return positions;
  } catch {
    // Corrupted JSON (e.g. "{bad"), disabled storage or quota errors: use defaults.
    return {};
  }
};

const writeFolderPosition = (id, x, y) => {
  const key = String(id);
  if (!PROJECT_IDS.has(key)) return;
  if (!Number.isFinite(x) || !Number.isFinite(y)) return;

  try {
    const positions = readFolderPositions();
    positions[key] = { x: Math.round(x), y: Math.round(y) };
    window.localStorage.setItem(FOLDER_POSITIONS_KEY, JSON.stringify(positions));
  } catch {
    // Storage write failures must never break dragging.
  }
};

const folderTransform = (position) =>
  position ? `translate(${position.x}px, ${position.y}px)` : undefined;

const Home = React.memo(() => {

  const setActiveLocation = useLocationStore(state => state.setActiveLocation);
  const openWindow = useWindowStore(state => state.openWindow);

  const desktopApps = useDockStore(state => state.desktopApps);
  const moveToDock = useDockStore(state => state.moveToDock);
  const setDesktopAppPosition = useDockStore(state => state.setDesktopAppPosition);
  const setDragState = useDockStore(state => state.setDragState);
  const lastAppDragRef = React.useRef(0);

  const handleOpenProjectFinder = useCallback((project) => {
    setActiveLocation(project);
    openWindow("finder");
  }, [setActiveLocation, openWindow]);

  // Read once on mount so the persisted offsets are part of the very first
  // render (inline transform below), instead of snapping after a paint.
  const positionsRef = React.useRef(null);
  if (positionsRef.current === null) {
    positionsRef.current = readFolderPositions();
  }

  // Clamp restored offsets into the viewport before the first paint. If a
  // folder was saved on a larger screen, it comes back inside the visible area
  // instead of being dragged off-screen.
  useLayoutEffect(() => {
    if (window.innerWidth <= 640) return; // mobile layout forces `transform: none`

    const positions = positionsRef.current;
    const margin = 8;
    const maxX = window.innerWidth - margin;
    const maxY = window.innerHeight - margin;

    document.querySelectorAll('#home .folder').forEach((folder) => {
      const id = folder.dataset.folderId;
      const position = positions[id];
      if (!position) return;

      const rect = folder.getBoundingClientRect();
      // Clamp the persisted offset (the source of truth) instead of the live
      // rect: React StrictMode replays this layout effect in dev, and re-using
      // the already-shifted rect would apply the same correction twice. The
      // live translate is subtracted first, so `left/top` is the untransformed
      // resting position (folder positions also carry static top/left classes).
      const matrix = new DOMMatrixReadOnly(getComputedStyle(folder).transform === 'none' ? undefined : getComputedStyle(folder).transform);
      const left = rect.left - matrix.m41 + position.x;
      const top = rect.top - matrix.m42 + position.y;
      let dx = 0;
      let dy = 0;

      if (left < margin) dx = margin - left;
      else if (left + rect.width > maxX) dx = maxX - (left + rect.width);

      if (top < margin) dy = margin - top;
      else if (top + rect.height > maxY) dy = maxY - (top + rect.height);

      if (!dx && !dy) return;

      const next = { x: position.x + dx, y: position.y + dy };
      positions[id] = next;
      folder.style.transform = folderTransform(next);
      writeFolderPosition(id, next.x, next.y);
    });

    // Desktop app icons restored from another (larger) viewport get the same
    // clamp, otherwise they could come back outside the screen.
    document.querySelectorAll('#home .desktop-app-icon').forEach((icon) => {
      const id = icon.dataset.appId;
      const position = useDockStore.getState().desktopApps[id];
      if (!position) return;

      const rect = icon.getBoundingClientRect();
      const matrix = new DOMMatrixReadOnly(getComputedStyle(icon).transform === 'none' ? undefined : getComputedStyle(icon).transform);
      const left = rect.left - matrix.m41 + position.x;
      const top = rect.top - matrix.m42 + position.y;
      let dx = 0;
      let dy = 0;

      if (left < margin) dx = margin - left;
      else if (left + rect.width > maxX) dx = maxX - (left + rect.width);

      if (top < margin) dy = margin - top;
      else if (top + rect.height > maxY) dy = maxY - (top + rect.height);

      if (!dx && !dy) return;

      setDesktopAppPosition(id, position.x + dx, position.y + dy);
    });
  }, [setDesktopAppPosition]);

  useEffect(() => {
    // Skip GSAP animations on mobile for better performance
    if (window.innerWidth <= 640) return;

    let instances = [];
    let cancelled = false;

    loadGsapWhenIdle().then(({ gsap, Draggable }) => {
      // register before create (guarantees no white-screen race)
      gsap.registerPlugin(Draggable);
      if (cancelled) return;
      instances = Draggable.create('.folder', {
        onDragStart() {
          this._originX = gsap.getProperty(this.target, 'x');
          this._originY = gsap.getProperty(this.target, 'y');
          this.target.style.zIndex = '20';
          // Lift the desktop layer above the Dock for the duration of the
          // drag so the folder stays visible while hovering the Dock.
          const home = document.getElementById('home');
          if (home) home.style.zIndex = '60';
          setDragState({ kind: 'folder' });
        },
        onDrag() {
          // The Dock only accepts apps, so a folder hovering it gets an
          // explicit "not allowed" state (no highlight, no cursor drop cue).
          const overDock = isOverDock(this.pointerX, this.pointerY);
          this.target.style.cursor = overDock ? 'not-allowed' : '';
          setDragState({ kind: 'folder', overDock });
        },
        onDragEnd() {
          const id = this.target?.dataset?.folderId;
          const rejected = isOverDock(this.pointerX, this.pointerY);
          this.target.style.zIndex = '';
          this.target.style.cursor = '';
          const home = document.getElementById('home');
          if (home) home.style.zIndex = '';
          setDragState({ kind: null });

          if (rejected) {
            // Snap back to where it started and write nothing at all.
            gsap.to(this.target, {
              x: this._originX,
              y: this._originY,
              duration: 0.25,
              ease: 'power2.out',
              onComplete: () => this.update(),
            });
            return;
          }

          if (id) writeFolderPosition(id, this.x, this.y);
        },
      });
    });

    return () => {
      cancelled = true;
      instances.forEach((instance) => instance.kill());
      const home = document.getElementById('home');
      if (home) home.style.zIndex = '';
    };
  }, [setDragState]);

  // Desktop app icons (Dock items dragged onto the desktop). Re-created when
  // ownership changes so the new icon is immediately draggable.
  useEffect(() => {
    if (window.innerWidth <= 640) return;

    let instances = [];
    let cancelled = false;

    loadGsapWhenIdle().then(({ gsap, Draggable }) => {
      gsap.registerPlugin(Draggable);
      if (cancelled) return;

      let activeDrag = null;

      const handleDragKeyDown = (e) => {
        if (e.key !== 'Escape' || !activeDrag) return;
        // Esc cancels the pending drop: collapse the gap symmetrically and keep
        // the icon on the desktop. The final snap-back happens in onDragEnd,
        // which is always reached when the pointer is released.
        activeDrag.cancelled = true;
        e.stopPropagation();
        endDockGap({ immediate: false });
        setDragState({ kind: null });
      };

      const detachKeyDown = () => {
        window.removeEventListener('keydown', handleDragKeyDown, true);
      };

      instances = Draggable.create(document.querySelectorAll('.desktop-app-icon'), {
        dragClickables: true,
        allowContextMenu: true,
        onDragStart() {
          const appId = this.target.dataset.appId;
          if (!appId) return;
          lastAppDragRef.current = performance.now();
          this.target.style.zIndex = '20';
          const home = document.getElementById('home');
          if (home) home.style.zIndex = '60';

          // Cache the untouched dock geometry before anything shifts.
          beginDockGap(gsap);
          activeDrag = {
            appId,
            target: this.target,
            originX: gsap.getProperty(this.target, 'x'),
            originY: gsap.getProperty(this.target, 'y'),
            cancelled: false,
          };
          window.addEventListener('keydown', handleDragKeyDown, true);
          setDragState({ kind: 'desktop-app', appId });
        },
        onDrag() {
          const overDock = isOverDock(this.pointerX, this.pointerY);
          updateDockGap(this.pointerX, overDock);
          this.target.style.cursor = overDock ? 'copy' : 'grabbing';
          setDragState({
            kind: 'desktop-app',
            appId: this.target.dataset.appId,
            overDock,
          });
        },
        onDragEnd() {
          const drag = activeDrag;
          activeDrag = null;
          detachKeyDown();
          // A drop can end with the pointer on top of the (re-rendered) icon;
          // suppress the synthetic click so the drag never also opens it.
          lastAppDragRef.current = performance.now();

          const appId = this.target.dataset.appId;
          this.target.style.zIndex = '';
          this.target.style.cursor = '';
          const home = document.getElementById('home');
          if (home) home.style.zIndex = '';
          setDragState({ kind: null });

          // Resolve the insertion index from the cached pre-gap rects. On a
          // real drop the gap hands over to real layout; otherwise every shift
          // is wiped so the Dock snaps back cleanly.
          const overDock = isOverDock(this.pointerX, this.pointerY);
          const insertAt = overDock ? getDockInsertIndex(this.pointerX) : -1;

          if (!appId) {
            endDockGap({ immediate: false });
            return;
          }

          if (drag?.cancelled) {
            // Esc already collapsed the gap; only the icon has to fly home.
            gsap.to(this.target, {
              x: drag.originX,
              y: drag.originY,
              duration: 0.2,
              ease: 'power2.out',
              onComplete: () => this.update(),
            });
            return;
          }

          if (overDock) {
            // The symmetric gap already shows exactly where the icon lands:
            // clear the preview and commit the order in the same task so the
            // final layout is on screen before anything can flash.
            releaseDockGap();
            flushSync(() => moveToDock(appId, insertAt));
            return;
          }

          // Off the Dock: collapse symmetrically instead of snapping the
          // half-open gap shut.
          endDockGap({ immediate: false });
          setDesktopAppPosition(appId, this.x, this.y);
        },
      });
    });

    return () => {
      cancelled = true;
      instances.forEach((instance) => instance.kill());
      // No endDockGap here: a successful drop already cleared the gap before
      // committing the new order, and a cancel is animating its collapse.
      const home = document.getElementById('home');
      if (home) home.style.zIndex = '';
    };
  }, [desktopApps, moveToDock, setDesktopAppPosition, setDragState]);


  return (
    <section id="home">

      <ul>
        {projects.map((project) => (
          <li 
            key={project.id} 
            className={clsx("group folder", project.windowPosition)}
            data-folder-id={project.id}
            style={{ transform: folderTransform(positionsRef.current[String(project.id)]) }}
            onClick={() => handleOpenProjectFinder(project)}
            onPointerEnter={() => prefetchWindow("finder")}
          >
            <img 
              src="/images/folder.svg"
              alt={project.name}
              loading='lazy'
            />
            <p>{project.name}</p>
          </li>
        ))}
      </ul>

      {Object.keys(desktopApps).length > 0 && (
        <div className="desktop-apps">
          {Object.entries(desktopApps).map(([id, position]) => {
            const app = getDockApp(id);
            if (!app) return null;

            return (
              <button
                key={id}
                type="button"
                className="desktop-app-icon"
                data-app-id={id}
                style={{ transform: folderTransform(position) }}
                onClick={(e) => {
                  e.stopPropagation();
                  if (performance.now() - lastAppDragRef.current < 300) return;
                  openDockApp(app);
                }}
                onPointerEnter={() => prefetchWindow(app.action === 'trash' ? 'finder' : app.id)}
                onFocus={() => prefetchWindow(app.action === 'trash' ? 'finder' : app.id)}
              >
                <img src={`/images/${app.icon}`} alt={app.name} loading="lazy" draggable={false} />
                <p>{app.name}</p>
              </button>
            );
          })}
        </div>
      )}
    </section>
  )
});

Home.displayName = 'Home';

export default Home
