import { useEffect, useState } from "react";

const PREFIX = "#/docs";

export interface DocsRoute {
  /** Page id, "" for the docs home. */
  page: string;
  /** Heading id inside the page, "" for the top. */
  section: string;
}

/** Reads `#/docs`, `#/docs/<page>`, or `#/docs/<page>/<section>`. Null for any other hash. */
export function parseDocsHash(hash: string): DocsRoute | null {
  if (hash !== PREFIX && !hash.startsWith(`${PREFIX}/`)) {
    return null;
  }
  const [page = "", section = ""] = hash
    .slice(PREFIX.length + 1)
    .split("/")
    .map((part) => {
      try {
        return decodeURIComponent(part);
      } catch {
        return "";
      }
    });
  return { page, section };
}

export function docsHref(page = "", section = ""): string {
  if (!page) {
    return PREFIX;
  }
  return section
    ? `${PREFIX}/${encodeURIComponent(page)}/${encodeURIComponent(section)}`
    : `${PREFIX}/${encodeURIComponent(page)}`;
}

export function openDocs(page = ""): void {
  window.location.hash = docsHref(page);
}

/** Back to the bench: drops the hash without reloading the page. */
export function closeDocs(): void {
  history.pushState(null, "", window.location.pathname + window.location.search);
  window.dispatchEvent(new HashChangeEvent("hashchange"));
}

/** Follows the URL so links, Back, and Forward all work, and a docs page can be shared. */
export function useDocsRoute(): DocsRoute | null {
  const [route, setRoute] = useState(() => parseDocsHash(window.location.hash));
  useEffect(() => {
    const update = () => setRoute(parseDocsHash(window.location.hash));
    window.addEventListener("hashchange", update);
    window.addEventListener("popstate", update);
    return () => {
      window.removeEventListener("hashchange", update);
      window.removeEventListener("popstate", update);
    };
  }, []);
  return route;
}
