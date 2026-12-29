// @ts-check
import React, { Suspense, lazy, useEffect, useState } from 'react'
import useWindowStore from '#store/window'
import { WINDOW_KEYS, WINDOWS, getLoadedWindowModule, loadWindowModule } from '#windows/registry'

const NavBar = lazy(() => import('./components/NavBar.jsx'))
const Dock = lazy(() => import('./components/Dock.jsx'))
const Home = lazy(() => import('./components/Home.jsx'))
const ControlPanel = lazy(() => import('./components/ControlPanel.jsx'))

// Shown only while a window chunk is being fetched. Compact spinner only:
// a window-shaped panel reads as a second window during the hand-off.
// It stays hidden for the first 350ms, so a normal local open never shows it.
/**
 * @param {{ title: string }} props
 */
const WindowSkeleton = ({ title }) => (
  <div className="window-skeleton" role="status" aria-label={`${title} loading`}>
    <span className="window-skeleton__spinner" />
  </div>
)

// Windows load through an explicit module cache instead of React.lazy.
// Lazy's first render always suspends, and React then throttles the retry for
// ~300ms after a fallback was committed — even when the chunk is already in
// memory. Resolving the module up front lets a prefetched window mount on the
// very frame it is opened.
/**
 * @param {{ windowKey: import('./windows/registry').WindowKey }} props
 */
const WindowSlot = ({ windowKey }) => {
  const [module, setModule] = useState(() => getLoadedWindowModule(windowKey))

  useEffect(() => {
    if (module) return

    let alive = true
    loadWindowModule(windowKey)
      .then((loaded) => {
        if (alive) setModule(loaded)
      })
      .catch(() => {})

    return () => {
      alive = false
    }
  }, [windowKey, module])

  if (!module) return <WindowSkeleton title={WINDOWS[windowKey].title} />

  const WindowComponent = module.default
  return <WindowComponent />
}

const App = () => {
  const { windows, closeWindow } = useWindowStore();

  useEffect(() => {
    const saved = localStorage.getItem('wallpaperUrl');
    if (saved) {
      document.documentElement.style.setProperty(
        '--wallpaper-url', `url('${saved}')`
      );
    }
  }, []);

  useEffect(() => {
    /**
     * @param {KeyboardEvent} e
     */
    const handleKeyDown = (e) => {
      if (e.key !== 'Escape') return;
      
      const openWindows = Object.entries(windows)
        .filter((entry) => entry[1]?.isOpen && !entry[1]?.isMaximized);

      if (openWindows.length === 0) return;

      const topWindow = openWindows.reduce((top, current) => {
        return !top || current[1].zIndex > top[1].zIndex ? current : top;
      }, null);

      if (topWindow) {
        closeWindow(topWindow[0]);
        if (document.activeElement instanceof HTMLElement) {
          document.activeElement.blur();
        }
      }
    };
    
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [windows, closeWindow]);
  
  return (
    <>
      <main>
        <Suspense fallback={<div />}>
          <NavBar />
          <ControlPanel />
          <Dock />
        </Suspense>
        
        {WINDOW_KEYS.map((key) => (
          windows[key]?.isOpen && <WindowSlot key={key} windowKey={key} />
        ))}

        <Suspense fallback={null}><Home /></Suspense>
      </main>
      
    </>
  )
}

export default App
