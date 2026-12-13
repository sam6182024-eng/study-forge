/**
 * A browser older than StudyForge supports (Next.js 16 needs Chrome/Edge 111, Firefox 111 or
 * Safari 16.4, all from early 2023) shows the page but its buttons may not work. The layout
 * always includes this message, hidden; this inline script, written in old JavaScript so any
 * browser can run it, shows it. (Unhiding, not adding, keeps React's page and the HTML in step.)
 * Typical cases: iPhone 6s and 7 (stuck on iOS 15) and school Chromebooks past their last update.
 *
 * The test: CSS color-mix() arrived in those same releases (Chrome 111, Safari 16.2, Firefox 113).
 */
export const OLD_BROWSER_MESSAGE =
  "Your browser is too old for StudyForge, so some buttons may not work. Please update it, or open StudyForge on another phone or computer.";

export const OLD_BROWSER_ID = "old-browser";

export const oldBrowserScript = `(function(){try{
var ok=window.CSS&&CSS.supports&&CSS.supports("color","color-mix(in srgb, red, blue)");
if(ok)return;
function show(){var d=document.getElementById("${OLD_BROWSER_ID}");if(d)d.removeAttribute("hidden")}
if(document.readyState!=="loading")show();else document.addEventListener("DOMContentLoaded",show)}catch(e){}})();`;
