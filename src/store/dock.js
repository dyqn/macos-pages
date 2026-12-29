import { dockApps } from '#constants';
import { create } from 'zustand';

// Dock ownership and order, kept apart from `desktop-folder-positions` so the
// two desktop drag systems can never overwrite each other.
export const DOCK_LAYOUT_KEY = 'dock-layout';
export const DESKTOP_APPS_KEY = 'desktop-app-icons';

const APP_IDS = dockApps.map((app) => app.id);
const APP_ID_SET = new Set(APP_IDS);
const DEFAULT_ORDER = APP_IDS.slice();

const isNumber = (value) => typeof value === 'number' && Number.isFinite(value);

/**
 * Reads `{ [appId]: { x, y } }`. Unknown ids, malformed entries and broken
 * JSON are ignored so a bad storage value can never break the desktop.
 */
const readDesktopApps = () => {
  try {
    const raw = window.localStorage.getItem(DESKTOP_APPS_KEY);
    if (!raw) return {};

    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};

    const apps = {};
    for (const [id, value] of Object.entries(parsed)) {
      if (!APP_ID_SET.has(id)) continue;
      if (!value || typeof value !== 'object') continue;
      if (!isNumber(value.x) || !isNumber(value.y)) continue;

      apps[id] = { x: Math.round(value.x), y: Math.round(value.y) };
    }
    return apps;
  } catch {
    return {};
  }
};

/**
 * Reads the persisted Dock order (array of app ids) and reconciles it with the
 * apps that live in the Dock right now: unknown ids are dropped, duplicated
 * ids are removed, apps on the desktop are excluded, and app ids that were
 * added to `dockApps` later are appended once.
 */
const readDockOrder = (desktopApps) => {
  let order;

  try {
    const raw = window.localStorage.getItem(DOCK_LAYOUT_KEY);
    const parsed = raw ? JSON.parse(raw) : null;

    if (Array.isArray(parsed)) {
      order = [];
      const seen = new Set();
      for (const id of parsed) {
        if (typeof id !== 'string' || !APP_ID_SET.has(id) || seen.has(id)) continue;
        seen.add(id);
        order.push(id);
      }
    }
  } catch {
    order = undefined;
  }

  if (!order) order = DEFAULT_ORDER.slice();

  for (const id of DEFAULT_ORDER) {
    if (desktopApps[id] || order.includes(id)) continue;
    order.push(id);
  }

  return order.filter((id) => !desktopApps[id]);
};

const persist = (key, value) => {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage failures must never break dragging.
  }
};

const initialDesktopApps = typeof window === 'undefined' ? {} : readDesktopApps();
const initialDockOrder = typeof window === 'undefined' ? DEFAULT_ORDER.slice() : readDockOrder(initialDesktopApps);

const useDockStore = create((set) => ({
  /** App ids currently in the Dock, in visual order. */
  dockOrder: initialDockOrder,
  /** App ids that live on the desktop, with their persisted offsets. */
  desktopApps: initialDesktopApps,

  // Transient drag feedback shared by Dock and Home. Never persisted.
  dragKind: null,
  draggingAppId: null,
  dockHover: false,

  setDragState: (next) => set((state) => {
    const dragKind = next?.kind ?? null;
    const draggingAppId = next?.appId ?? null;
    const dockHover = Boolean(next?.overDock);

    if (
      state.dragKind === dragKind
      && state.draggingAppId === draggingAppId
      && state.dockHover === dockHover
    ) return {};

    return { dragKind, draggingAppId, dockHover };
  }),

  moveToDesktop: (id, x, y) => set((state) => {
    if (!APP_ID_SET.has(id) || !isNumber(x) || !isNumber(y)) return {};

    const desktopApps = { ...state.desktopApps, [id]: { x: Math.round(x), y: Math.round(y) } };
    const dockOrder = state.dockOrder.filter((appId) => appId !== id);

    persist(DESKTOP_APPS_KEY, desktopApps);
    persist(DOCK_LAYOUT_KEY, dockOrder);
    return { desktopApps, dockOrder };
  }),

  moveToDock: (id, index) => set((state) => {
    if (!APP_ID_SET.has(id)) return {};

    const desktopApps = { ...state.desktopApps };
    delete desktopApps[id];

    const dockOrder = state.dockOrder.filter((appId) => appId !== id);
    const target = Math.max(0, Math.min(Math.round(index), dockOrder.length));
    dockOrder.splice(target, 0, id);

    persist(DESKTOP_APPS_KEY, desktopApps);
    persist(DOCK_LAYOUT_KEY, dockOrder);
    return { desktopApps, dockOrder };
  }),

  setDesktopAppPosition: (id, x, y) => set((state) => {
    if (!APP_ID_SET.has(id) || !state.desktopApps[id]) return {};
    if (!isNumber(x) || !isNumber(y)) return {};

    const desktopApps = { ...state.desktopApps, [id]: { x: Math.round(x), y: Math.round(y) } };
    persist(DESKTOP_APPS_KEY, desktopApps);
    return { desktopApps };
  }),
}));

export default useDockStore;
