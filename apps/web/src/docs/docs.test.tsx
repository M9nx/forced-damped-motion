import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import bench from "./benchmarks.json";
import { DOC_PAGES, findPage, searchPages } from "./registry";
import { parseDocsHash } from "./route";

const rendered = DOC_PAGES.map((page) => ({ page, html: renderToStaticMarkup(createElement(page.Body)) }));

describe("lab handbook", () => {
  it("has unique page ids and renders every page", () => {
    expect(new Set(DOC_PAGES.map((page) => page.id)).size).toBe(DOC_PAGES.length);
    for (const { page, html } of rendered) {
      expect(html.length, page.id).toBeGreaterThan(500);
    }
  });

  it("links only to pages and sections that exist", () => {
    for (const { page, html } of rendered) {
      for (const [, href] of html.matchAll(/href="(#[^"]*)"/g)) {
        const route = parseDocsHash(href ?? "");
        expect(route, `${page.id}: ${href}`).not.toBeNull();
        const target = findPage(route?.page ?? "");
        expect(target, `${page.id}: ${href}`).toBeDefined();
        if (route?.section) {
          const targetHtml = rendered.find((entry) => entry.page.id === target?.id)?.html ?? "";
          expect(targetHtml, `${page.id}: ${href}`).toContain(`id="${route.section}"`);
        }
      }
    }
  });

  it("gives each page unique section ids for the contents list", () => {
    for (const { page, html } of rendered) {
      const ids = [...html.matchAll(/<h2 id="([^"]+)"/g)].map((match) => match[1]);
      expect(ids.length, page.id).toBeGreaterThan(0);
      expect(new Set(ids).size, page.id).toBe(ids.length);
    }
  });

  it("opens external links in a new tab without leaking the opener", () => {
    for (const { page, html } of rendered) {
      for (const [tag] of html.matchAll(/<a [^>]*href="https?:[^>]*>/g)) {
        expect(tag, page.id).toContain('rel="noreferrer noopener"');
      }
    }
  });

  it("finds pages by what people type", () => {
    expect(searchPages("slack")[0]?.id).toBe("invalid-model");
    expect(searchPages("present")[0]?.id).toBe("presenting");
    expect(searchPages("csv export").map((page) => page.id)).toContain("readings");
    expect(searchPages("benchmark")[0]?.id).toBe("benchmarks");
    expect(searchPages("   ")).toEqual([]);
    expect(searchPages("zzzz")).toEqual([]);
  });

  it("shows benchmark numbers that back the claims made in the text", () => {
    for (const row of bench.accuracy) {
      expect(row.settled, row.setup).toBe(row.points);
      for (const value of Object.values(row.sweepWorstRel)) {
        expect(value ?? 0, row.setup).toBeLessThan(1e-4);
      }
      expect(row.liveWorstRel, row.setup).toBeLessThan(0.01);
    }
    for (const row of bench.resonance.filter((entry) => entry.bracketed)) {
      expect(Math.abs(row.frErrorHz ?? 1), row.setup).toBeLessThan(1e-4);
      expect(Math.abs(row.amaxRel ?? 1), row.setup).toBeLessThan(1e-4);
    }
    expect(bench.numerics.order.every((order) => order > 3.7)).toBe(true);
  });
});
