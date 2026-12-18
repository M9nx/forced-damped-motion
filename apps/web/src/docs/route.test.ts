import { describe, expect, it } from "vitest";
import { docsHref, parseDocsHash } from "./route";

describe("docs route", () => {
  it("reads page and section from the hash and ignores other hashes", () => {
    expect(parseDocsHash("#/docs")).toEqual({ page: "", section: "" });
    expect(parseDocsHash("#/docs/readings")).toEqual({ page: "readings", section: "" });
    expect(parseDocsHash("#/docs/readings/find")).toEqual({ page: "readings", section: "find" });
    expect(parseDocsHash("")).toBeNull();
    expect(parseDocsHash("#/docsx")).toBeNull();
    expect(parseDocsHash("#top")).toBeNull();
    expect(parseDocsHash("#/docs/%E0%A4%A")).toEqual({ page: "", section: "" });
  });

  it("round-trips page and section ids", () => {
    expect(parseDocsHash(docsHref("invalid-model", "slack"))).toEqual({ page: "invalid-model", section: "slack" });
    expect(parseDocsHash(docsHref("benchmarks"))).toEqual({ page: "benchmarks", section: "" });
    expect(docsHref()).toBe("#/docs");
  });
});
