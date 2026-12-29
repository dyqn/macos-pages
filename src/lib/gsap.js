// Defer GSAP off the first-screen critical path.
// The shell (nav / dock / home / background) renders first; GSAP is fetched
// once the main thread is idle, or when a lazy window needs it (via its own
// static import). Every call site still awaits this promise and calls
// gsap.registerPlugin(Draggable) BEFORE creating any Draggable instance.
let modulesPromise = null;
let idlePromise = null;

const load = () => {
  if (!modulesPromise) {
    modulesPromise = Promise.all([
      import('gsap'),
      import('gsap/Draggable'),
    ]).then(([{ gsap }, { Draggable }]) => ({ gsap, Draggable }));
  }
  return modulesPromise;
};

export const loadGsapWhenIdle = () => {
  if (!idlePromise) {
    idlePromise = new Promise((resolve) => {
      const run = () => resolve(load());
      if (typeof window !== 'undefined' && 'requestIdleCallback' in window) {
        window.requestIdleCallback(run, { timeout: 2000 });
      } else {
        setTimeout(run, 800);
      }
    });
  }
  return idlePromise;
};
