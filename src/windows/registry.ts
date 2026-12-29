import type { ComponentType } from 'react';

// Render order matters: it mirrors the previous hand-written order in App.jsx.
// Do NOT switch these to static imports — each entry must stay a dynamic
// import so every window keeps its own lazy chunk.
export const WINDOW_KEYS = [
  'terminal',
  'safari',
  'image',
  'text',
  'finder',
  'portfolio',
  'about',
  'sucai',
  'photos',
  'music',
  'game',
  'vscode',
  'wallpaper',
] as const;

export type WindowKey = (typeof WINDOW_KEYS)[number];

export interface WindowState {
  isOpen: boolean;
  isMinimized: boolean;
  isMaximized: boolean;
  zIndex: number;
  data: unknown;
  width: number | null;
  height: number | null;
}

export type WindowStateDefaults = Partial<
  Pick<WindowState, 'isOpen' | 'isMinimized' | 'isMaximized' | 'width' | 'height' | 'data'>
>;

export interface WindowDefinition {
  key: WindowKey;
  /** Used by the lazy-loading skeleton; the window header keeps its own display text. */
  title: string;
  /** Must be a dynamic import, never `import ... from`. */
  component: () => Promise<{ default: ComponentType<any> }>;
  /**
   * Optional per-window overrides of the initial store state.
   * Size is `null` today, which means "use the size defined by the window's CSS".
   * Positions also stay in CSS for now to avoid changing current behavior.
   */
  defaultState?: WindowStateDefaults;
}

export const INITIAL_Z_INDEX = 1000;

// Window modules are loaded through one shared cache. Both the hover prefetch
// and the render path call `loadWindowModule`, so a chunk is requested at most
// once and a prefetched window can render on the first frame it opens.
type WindowModule = { default: ComponentType<any> };

const loadedModules = new Map<WindowKey, WindowModule>();
const pendingModules = new Map<WindowKey, Promise<WindowModule>>();

export function loadWindowModule(windowKey: WindowKey): Promise<WindowModule> {
  const loaded = loadedModules.get(windowKey);
  if (loaded) return Promise.resolve(loaded);

  let pending = pendingModules.get(windowKey);
  if (!pending) {
    pending = WINDOWS[windowKey]
      .component()
      .then((module) => {
        loadedModules.set(windowKey, module);
        pendingModules.delete(windowKey);
        return module;
      })
      .catch((error) => {
        // Let a later hover/click retry after a network failure.
        pendingModules.delete(windowKey);
        throw error;
      });
    pendingModules.set(windowKey, pending);
  }
  return pending;
}

export function getLoadedWindowModule(windowKey: WindowKey): WindowModule | undefined {
  return loadedModules.get(windowKey);
}

export function prefetchWindow(key: string | null | undefined): void {
  if (!key) return;
  if (!(WINDOW_KEYS as readonly string[]).includes(key)) return;

  loadWindowModule(key as WindowKey).catch(() => {});
}

export const WINDOWS: Record<WindowKey, WindowDefinition> = {
  terminal: {
    key: 'terminal',
    title: 'Terminal',
    component: () => import('./Terminal.jsx'),
  },
  safari: {
    key: 'safari',
    title: 'Safari',
    component: () => import('./Safari.jsx'),
  },
  image: {
    key: 'image',
    title: 'Image',
    component: () => import('./Image.jsx'),
  },
  text: {
    key: 'text',
    title: 'Text',
    component: () => import('./Text.jsx'),
  },
  finder: {
    key: 'finder',
    title: 'Finder',
    component: () => import('./Finder.jsx'),
  },
  portfolio: {
    key: 'portfolio',
    title: 'Portfolio',
    component: () => import('./Portfolio.jsx'),
  },
  about: {
    key: 'about',
    title: 'About',
    component: () => import('./About.jsx'),
  },
  sucai: {
    key: 'sucai',
    title: 'Sucai',
    component: () => import('./Sucai.jsx'),
  },
  photos: {
    key: 'photos',
    title: 'Photos',
    component: () => import('./Photos.jsx'),
  },
  music: {
    key: 'music',
    title: 'Music',
    component: () => import('./Music.jsx'),
  },
  game: {
    key: 'game',
    title: 'Game',
    component: () => import('./Game.jsx'),
  },
  vscode: {
    key: 'vscode',
    title: 'VS Code Web IDE',
    component: () => import('./VSCode.jsx'),
  },
  wallpaper: {
    key: 'wallpaper',
    title: 'Wallpaper',
    component: () => import('./Wallpaper.jsx'),
  },
};

export const WINDOW_CONFIG: Record<WindowKey, WindowState> = Object.fromEntries(
  WINDOW_KEYS.map((key): [WindowKey, WindowState] => [
    key,
    {
      isOpen: false,
      isMinimized: false,
      isMaximized: false,
      zIndex: INITIAL_Z_INDEX,
      data: null,
      width: null,
      height: null,
      ...WINDOWS[key].defaultState,
    },
  ]),
) as Record<WindowKey, WindowState>;

