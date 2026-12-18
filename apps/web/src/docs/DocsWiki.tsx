import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { DOC_PAGES, findPage, searchPages } from "./registry";
import { closeDocs, docsHref, useDocsRoute } from "./route";

const GROUPS = [...new Set(DOC_PAGES.map((page) => page.group))];

interface Heading {
  id: string;
  text: string;
}

/** The lab handbook: a full-screen reader over the bench, driven by `#/docs/<page>/<section>`. */
export function DocsWiki() {
  const route = useDocsRoute();
  const open = route !== null;
  const page = (route && findPage(route.page)) ?? DOC_PAGES[0];
  const unknownPage = route !== null && route.page !== "" && !findPage(route.page);
  const index = page ? DOC_PAGES.indexOf(page) : 0;
  const previous = DOC_PAGES[index - 1];
  const next = DOC_PAGES[index + 1];

  const [query, setQuery] = useState("");
  const [headings, setHeadings] = useState<Heading[]>([]);
  const articleRef = useRef<HTMLElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const returnFocus = useRef<Element | null>(null);
  const results = useMemo(() => searchPages(query), [query]);

  // While open, the bench behind is inert and its shortcuts stand down. Focus returns on close.
  useEffect(() => {
    if (!open) {
      return;
    }
    returnFocus.current = document.activeElement;
    const root = document.getElementById("root");
    root?.setAttribute("inert", "");
    document.body.dataset.docs = "open";
    return () => {
      root?.removeAttribute("inert");
      delete document.body.dataset.docs;
      if (returnFocus.current instanceof HTMLElement && document.contains(returnFocus.current)) {
        returnFocus.current.focus();
      }
    };
  }, [open]);

  // New page: collect its headings, then go to the requested section or the top.
  const pageId = page?.id;
  const section = route?.section ?? "";
  useEffect(() => {
    if (!open || !articleRef.current) {
      return;
    }
    const article = articleRef.current;
    setHeadings(
      [...article.querySelectorAll<HTMLHeadingElement>("h2[id]")].map((heading) => ({
        id: heading.id,
        text: heading.textContent ?? "",
      })),
    );
    const target = section ? article.querySelector<HTMLElement>(`[id="${CSS.escape(section)}"]`) : null;
    if (target) {
      target.scrollIntoView({ block: "start" });
      target.setAttribute("tabindex", "-1");
      target.focus({ preventScroll: true });
    } else {
      article.scrollTop = 0;
      titleRef.current?.focus({ preventScroll: true });
    }
    // On a phone the page list is one scrolling row: keep the current page's chip visible.
    document
      .querySelector('.docs-nav a[aria-current="page"]')
      ?.scrollIntoView({ block: "nearest", inline: "center" });
  }, [open, pageId, section]);

  if (!open || !page) {
    return null;
  }

  const onKeyDown = (event: React.KeyboardEvent) => {
    if (event.key !== "Escape") {
      return;
    }
    event.preventDefault();
    if (query) {
      setQuery("");
    } else {
      closeDocs();
    }
  };

  const Body = page.Body;
  return createPortal(
    <div className="docs" role="dialog" aria-modal="true" aria-label="Lab handbook" onKeyDown={onKeyDown}>
      <header className="docs-top">
        <a className="docs-brand" href={docsHref()}>
          Lab handbook
        </a>
        <div className="docs-search">
          <input
            type="search"
            value={query}
            placeholder="Search the handbook"
            aria-label="Search the handbook"
            aria-controls="docs-results"
            onChange={(event) => setQuery(event.target.value)}
          />
          {query ? (
            <ul id="docs-results" className="docs-results" aria-live="polite">
              {results.length === 0 ? (
                <li className="muted">Nothing matches “{query}”.</li>
              ) : (
                results.map((hit) => (
                  <li key={hit.id}>
                    <a href={docsHref(hit.id)} onClick={() => setQuery("")}>
                      <b>{hit.title}</b>
                      <span>{hit.summary}</span>
                    </a>
                  </li>
                ))
              )}
            </ul>
          ) : null}
        </div>
        <button type="button" className="primary docs-close" onClick={closeDocs}>
          Back to the bench
        </button>
      </header>
      <nav className="docs-nav" aria-label="Handbook pages">
        {GROUPS.map((group) => (
          <div key={group}>
            <p className="docs-group">{group}</p>
            <ul>
              {DOC_PAGES.filter((entry) => entry.group === group).map((entry) => (
                <li key={entry.id}>
                  <a href={docsHref(entry.id)} aria-current={entry.id === page.id ? "page" : undefined}>
                    {entry.title}
                  </a>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </nav>
      <main className="docs-main" ref={articleRef}>
        <article className="docs-article">
          {unknownPage ? (
            <p className="docs-missing" role="status">
              There is no page called “{route?.page}”. Here is the start of the handbook instead.
            </p>
          ) : null}
          <p className="docs-crumb">{page.group}</p>
          <h1 ref={titleRef} tabIndex={-1}>
            {page.title}
          </h1>
          <Body />
          <nav className="docs-pager" aria-label="Previous and next page">
            {previous ? (
              <a href={docsHref(previous.id)} rel="prev">
                <span>Previous</span>
                {previous.title}
              </a>
            ) : (
              <span />
            )}
            {next ? (
              <a href={docsHref(next.id)} rel="next" className="docs-pager-next">
                <span>Next</span>
                {next.title}
              </a>
            ) : null}
          </nav>
        </article>
        {headings.length > 1 ? (
          <aside className="docs-toc" aria-label="On this page">
            <p className="docs-group">On this page</p>
            <ul>
              {headings.map((heading) => (
                <li key={heading.id}>
                  <a href={docsHref(page.id, heading.id)} aria-current={heading.id === section ? "location" : undefined}>
                    {heading.text}
                  </a>
                </li>
              ))}
            </ul>
          </aside>
        ) : null}
      </main>
    </div>,
    document.body,
  );
}
