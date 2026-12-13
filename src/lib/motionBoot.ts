/**
 * Runs before first paint: marks the document for scroll reveals only when motion is allowed and the tab is visible, so
 * content is never hidden without JS, under reduced motion, or in a background tab.
 */
export const MOTION_BOOT = `(function(){try{var d=document.documentElement;if(!matchMedia('(prefers-reduced-motion: reduce)').matches&&document.visibilityState==='visible'){d.classList.add('js-motion');}}catch(e){}})();`;
