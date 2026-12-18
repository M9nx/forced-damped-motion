import { create } from "zustand";

const PREFERENCE_KEY = "forced-damped-lab.tour";

export type TourPreference = "show" | "hide";

/** Whether the tour opens by itself on page load. Defaults to showing it. */
export function readTourPreference(): TourPreference {
  try {
    return window.localStorage.getItem(PREFERENCE_KEY) === "hide" ? "hide" : "show";
  } catch {
    return "show";
  }
}

export function writeTourPreference(preference: TourPreference): void {
  try {
    window.localStorage.setItem(PREFERENCE_KEY, preference);
  } catch {
    // Private windows may refuse storage. The tour still works for this visit.
  }
}

interface TourState {
  open: boolean;
  step: number;
  start: () => void;
  goTo: (step: number) => void;
  close: () => void;
}

export const useTourStore = create<TourState>((set) => ({
  open: false,
  step: 0,
  start: () => set({ open: true, step: 0 }),
  goTo: (step) => set({ step }),
  close: () => set({ open: false }),
}));
