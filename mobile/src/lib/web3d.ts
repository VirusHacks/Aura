/**
 * The 3D tab shows the website's own 3D map (the same page as the mobile
 * website), so the 3D city is never re-implemented or allowed to drift. These
 * helpers decide which page to open and keep the app and the page in step.
 */
import { CITIES, type CityId } from "@aura/lib/cities/registry";

const trim = (u: string) => u.replace(/\/+$/, "");

/** The city's 3D map page. */
export function mapUrl(base: string, city: CityId): string {
  return `${trim(base)}${CITIES[city].mapPath}`;
}

/** The city a website path shows, or null for any other page. */
export function cityFromPath(pathname: string): CityId | null {
  const p = trim(pathname) || "/";
  for (const id of Object.keys(CITIES) as CityId[]) if (CITIES[id].mapPath === p) return id;
  return null;
}

/** Website pages stay in the screen; any other link opens in the browser. */
export function isInsideSite(url: string, base: string): boolean {
  if (url.startsWith("about:") || url.startsWith("data:") || url.startsWith("blob:")) return true;
  try {
    return new URL(url).origin === new URL(base).origin;
  } catch {
    return false;
  }
}

/**
 * The website for the current API server (`webUrl` from /v1/client-config),
 * with localhost rewritten for the Android emulator; the production site otherwise.
 */
export function webBase(webUrl: string | null | undefined, fallback: string): string {
  if (!webUrl) return fallback;
  try {
    const u = new URL(webUrl);
    if (u.hostname === "localhost" || u.hostname === "127.0.0.1") u.hostname = "10.0.2.2";
    return trim(u.toString());
  } catch {
    return fallback;
  }
}

/**
 * Injected into the page: reports the path whenever it changes, including the
 * website's in-page navigation (its city menu uses history.pushState).
 */
export const PATH_REPORTER = `(() => {
  const send = () => window.ReactNativeWebView && window.ReactNativeWebView.postMessage(JSON.stringify({ type: "path", path: location.pathname }));
  for (const name of ["pushState", "replaceState"]) {
    const original = history[name];
    history[name] = function () { const r = original.apply(this, arguments); setTimeout(send, 0); return r; };
  }
  addEventListener("popstate", send);
  send();
})(); true;`;
