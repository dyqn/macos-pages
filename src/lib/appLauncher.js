import { dockApps, locations } from '#constants';
import useLocationStore from '#store/location';
import useWindowStore from '#store/window';

const appById = new Map(dockApps.map((app) => [app.id, app]));

export const getDockApp = (id) => appById.get(id) ?? null;

/** Same window-opening rules as the Dock click, reused by desktop app icons. */
export const openDockApp = (app) => {
  if (!app || !app.canOpen) return;

  const openWindow = useWindowStore.getState().openWindow;
  const setActiveLocation = useLocationStore.getState().setActiveLocation;

  if (app.action === 'trash') {
    openWindow('finder');
    setActiveLocation(locations.trash);
    return;
  }

  if (app.id === 'portfolio') {
    openWindow('portfolio');
    return;
  }

  if (app.id === 'finder') {
    openWindow('finder');
    setActiveLocation(locations.work);
    return;
  }

  openWindow(app.id);
};
