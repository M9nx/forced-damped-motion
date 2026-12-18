import type { ComponentType } from "react";
import { HowItWorksPage, BenchmarksPage } from "./pages/science";
import { GlossaryPage, PresentingPage, ReferencesPage } from "./pages/sharing";
import { OverviewPage, QuickStartPage } from "./pages/start";
import { InputsPage, InvalidModelPage, ReadingsPage } from "./pages/using";

export interface DocPage {
  id: string;
  title: string;
  group: string;
  /** One line under the title and in search results. */
  summary: string;
  /** Extra words people search for that may not be in the title. */
  keywords: string;
  Body: ComponentType;
}

export const DOC_PAGES: readonly DocPage[] = [
  {
    id: "overview",
    title: "Welcome to the bench",
    group: "Start here",
    summary: "What the lab is, who it is for, and what it is not.",
    keywords: "introduction about apparatus motor spring mass water purpose calibrated provisional",
    Body: OverviewPage,
  },
  {
    id: "quick-start",
    title: "Your first experiment",
    group: "Start here",
    summary: "From a blank page to a measured resonance curve in twenty minutes.",
    keywords: "procedure steps tutorial student report lab sheet beginner",
    Body: QuickStartPage,
  },
  {
    id: "inputs",
    title: "Setting inputs",
    group: "Using the lab",
    summary: "Every control, its range, and which changes restart the run.",
    keywords: "frequency mass stiffness stroke damping water level slider typed value keyboard shortcuts space speed reset motor",
    Body: InputsPage,
  },
  {
    id: "readings",
    title: "Taking readings",
    group: "Using the lab",
    summary: "Ruler, Measure A, formula points, sweeps, Find fr, and the logbook.",
    keywords: "measure amplitude ruler magnifier settled sweep resonance fr amax csv export png table manual",
    Body: ReadingsPage,
  },
  {
    id: "invalid-model",
    title: "When the model is invalid",
    group: "Using the lab",
    summary: "The red warnings, cases with no steady state, and refused inputs.",
    keywords: "warning invalid water slack string leaves out of water no peak zeta b = 0 error rejected limits",
    Body: InvalidModelPage,
  },
  {
    id: "how-it-works",
    title: "How it works",
    group: "Under the hood",
    summary: "The equation, the RK4 solver, the settling test, the peak search, and the code.",
    keywords: "physics equation model rk4 runge kutta solver time step architecture worker protocol zod engine",
    Body: HowItWorksPage,
  },
  {
    id: "benchmarks",
    title: "Benchmark matrix",
    group: "Under the hood",
    summary: "Accuracy against the exact solution, solver order, and speed.",
    keywords: "accuracy error performance speed convergence validation test results",
    Body: BenchmarksPage,
  },
  {
    id: "presenting",
    title: "Presenting the project",
    group: "Sharing the work",
    summary: "A demo script, a talk outline, expected questions, and claims to avoid.",
    keywords: "presentation talk demo slides discuss class teaching educator questions pitch audience",
    Body: PresentingPage,
  },
  {
    id: "references",
    title: "References",
    group: "Sharing the work",
    summary: "Textbooks, numerical methods, related simulations, and project files.",
    keywords: "books bibliography sources citations taylor french rao phet license",
    Body: ReferencesPage,
  },
  {
    id: "glossary",
    title: "Glossary and FAQ",
    group: "Sharing the work",
    summary: "The words on the bench and the questions people ask most.",
    keywords: "definitions terms faq help troubleshooting amplitude transient zeta",
    Body: GlossaryPage,
  },
];

export function findPage(id: string): DocPage | undefined {
  return DOC_PAGES.find((page) => page.id === id);
}

/** Pages matching every word of the query in title, summary, or keywords, best title matches first. */
export function searchPages(query: string): DocPage[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) {
    return [];
  }
  return DOC_PAGES.map((page) => {
    const title = page.title.toLowerCase();
    const text = `${title} ${page.summary.toLowerCase()} ${page.keywords.toLowerCase()}`;
    if (!words.every((word) => text.includes(word))) {
      return null;
    }
    return { page, score: words.filter((word) => title.includes(word)).length };
  })
    .filter((hit): hit is { page: DocPage; score: number } => hit !== null)
    .sort((a, b) => b.score - a.score)
    .map((hit) => hit.page);
}
