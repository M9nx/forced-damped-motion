import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { TOUR_STEPS } from "./tourSteps";

function sources(directory: string): string {
  let text = "";
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const full = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      text += sources(full);
    } else if (entry.name.endsWith(".tsx") && !entry.name.endsWith(".test.tsx")) {
      text += readFileSync(full, "utf8");
    }
  }
  return text;
}

describe("guided tour script", () => {
  it("opens and closes with a card that points at nothing", () => {
    expect(TOUR_STEPS[0]?.target).toBeUndefined();
    expect(TOUR_STEPS.at(-1)?.target).toBeUndefined();
  });

  it("points every middle step at a tagged element that exists in the app", () => {
    const appSource = sources(path.resolve(path.dirname(fileURLToPath(import.meta.url)), ".."));
    const targets = TOUR_STEPS.slice(1, -1).map((step) => step.target);
    expect(targets.every((target) => typeof target === "string")).toBe(true);
    expect(new Set(targets).size).toBe(targets.length);
    for (const target of targets) {
      expect(appSource, `data-tour="${target}"`).toContain(`data-tour="${target}"`);
    }
  });

  it("keeps each step short enough to read at a glance", () => {
    for (const step of TOUR_STEPS) {
      const words = step.body.join(" ").split(/\s+/).length;
      expect(words, step.title).toBeLessThanOrEqual(90);
    }
  });
});
