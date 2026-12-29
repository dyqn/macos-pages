import { immer } from "zustand/middleware/immer";
import { create } from "zustand";
import { INITIAL_Z_INDEX, WINDOW_CONFIG } from "#windows/registry";
import type { WindowKey, WindowState } from "#windows/registry";

export interface WindowStore {
  windows: Record<WindowKey, WindowState>;
  nextZIndex: number;
  openWindow: (windowKey: string, data?: unknown) => void;
  closeWindow: (windowKey: string) => void;
  focusWindow: (windowKey: string) => void;
  toggleMaximizeWindow: (windowKey: string) => void;
  resizeWindow: (windowKey: string, width: number, height: number) => void;
}

const useWindowStore = create<WindowStore>()(
  immer((set) => ({
    windows: WINDOW_CONFIG,
    nextZIndex: INITIAL_Z_INDEX + 1,
    openWindow: (windowKey, data = null) => set((state) => {
      const win = state.windows[windowKey as WindowKey];
      if (!win) return;
      win.isOpen = true;
      win.zIndex = state.nextZIndex++;
      win.data = data ?? win.data;
    }),
    closeWindow: (windowKey) => set((state) => {
      const win = state.windows[windowKey as WindowKey];
      if (!win) return;
      win.isOpen = false;
      win.isMaximized = false;
      win.zIndex = INITIAL_Z_INDEX;
      win.data = null;
    }),
    focusWindow: (windowKey) => set((state) => {
      const win = state.windows[windowKey as WindowKey];
      if (!win) return;
      win.zIndex = state.nextZIndex++;
    }),
    toggleMaximizeWindow: (windowKey) => set((state) => {
      const win = state.windows[windowKey as WindowKey];
      if (!win) return;
      win.isMaximized = !win.isMaximized;
      // bring to front when maximizing
      if (win.isMaximized) {
        win.zIndex = state.nextZIndex++;
      }
    }),
    resizeWindow: (windowKey, width, height) => set((state) => {
      const win = state.windows[windowKey as WindowKey];
      if (!win) return;
      win.width = width;
      win.height = height;
    }),
  }))
);

export default useWindowStore;
