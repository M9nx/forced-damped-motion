# License and provenance inventory

Research recorded 2026-12-03. This laboratory is an original implementation. No PhET source, HTML build, artwork, or branding is copied. No myPhysicsLab file is vendored or adapted line-for-line. Nothing in `packages/` or `apps/` is taken from those repositories, so no GPL notice and no Apache NOTICE is added to the source tree.

The notes below are a provenance record of what was read and rejected as a code source. They are not a claim that those projects describe this apparatus.

## PhET `masses-and-springs-basics`

- Repository: <https://github.com/phetsims/masses-and-springs-basics>
- Commit inspected as the parent of the sunset history: `43b0f049` (the tree that still contained simulation source, before `24ec5769` on 2026-10-09). That tree carries a GPL-3.0 `LICENSE`.
- Current `main` no longer contains the simulation source. It is not a usable upstream for this project.
- PhET HTML5 software agreement: <https://phet-dev.colorado.edu/license.html>. Simulation-specific source is GPL-3.0. Common libraries are MIT. Distributed HTML files are CC BY 4.0.
- A 2026 PhET notice moves the distributed library toward CC BY-NC. Confirm the notice on the artifact itself before redistributing any PhET build. This project does not redistribute one.
- Public licensing summary: <https://phet.colorado.edu/en/licensing>. Source-code policy: <https://phet.colorado.edu/en/about/source-code>.
- Shared model note: <https://github.com/phetsims/masses-and-springs/blob/main/doc/model.md>. That document describes a fixed-end spring. This lab is support-driven. The model note is reference only.
- `phet-info` on GitHub no longer contains `doc/phet-software-design-patterns.md`. The old URL is not a living dependency.
- PhET Resonance (<https://phet.colorado.edu/en/simulations/resonance>) was not confirmed as a modern HTML5 source tree and is not used.

Decision: reference only. No PhET code, assets, or names are copied into this tree. Commit `baa8be74` of [masses-and-springs](https://github.com/phetsims/masses-and-springs) (the parent of the source-removal commit, GPL-3.0) was cloned and read. `Spring.step` is a fixed-end spring with gravity. That equation is not this lab’s driven support, so it was not ported. `OscillatingSpringNode` and `DraggableRulerNode` were used only as interaction notes: a sine coil whose loop count follows length, and a graduated ruler. `MassNode.js` in that same GPL tree draws the cylinder weights. That file was not copied. The hanging weight in this lab is an original SVG cylinder, hook, and gram label. The published HTML file is licensed separately (CC BY-NC on the [Masses and Springs](https://phet.colorado.edu/en/simulations/masses-and-springs) page) and is not vendored.

## myPhysicsLab

- Repository: <https://github.com/myphysicslab/myphysicslab>
- Commit: `4b0bb8e1` (2024-11-25).
- License: Apache-2.0. Copyright Erik Neumann.
- Architecture note: <https://github.com/myphysicslab/myphysicslab/blob/master/src/docs/Architecture.md>
- Files that were useful as ideas, and that were not copied:
  - `src/lab/model/RungeKutta.ts` — fixed-step classical RK4.
  - `src/sims/springs/SingleSpringSim.ts` — fixed-end spring. Its acceleration is `v' = -(k/m)x - (b/m)v`, which is not support motion.
- Ideas retained only as design constraints: the model does not import the view; a derivative function maps state to rates; the integrator takes fixed steps.
- Because no file is copied, the Apache-2.0 NOTICE requirement is not triggered. The license is still recorded here.

Decision: original RK4 and original experiment code. Do not import the myPhysicsLab framework.

## Penn State resonance notes

- <https://www.acs.psu.edu/drussell/Demos/Resonance-Regions/Resonance.html>
- Force-driven theory and figures. Not evidence for this apparatus. Not a code source.
- The steady-amplitude numerator in this lab stays `k*Y` for support motion. It is not replaced by the force-driven numerator from those notes.

## Dependencies pinned for this slice

All of these are permissive. Exact versions are pinned in the workspace manifests. They are libraries, not copied physics code.

| Package | Version | License | Role in this slice |
| --- | --- | --- | --- |
| React | 19.3.1 | MIT | UI |
| React DOM | 19.3.1 | MIT | UI mount |
| Vite | 8.4.1 | MIT | Dev server and web build |
| Zustand | 5.1.0 | MIT | Low-rate controls and status |
| Zod | 4.6.7 | MIT | Command and event envelopes |
| Vitest | 5.1.2 | MIT | Unit tests |
| TypeScript | 5.9.3 | Apache-2.0 | Compiler |
| uPlot | 1.6.32 | MIT | Time series and resonance charts |
| scenery-phet `ParametricSpringNode.ts` | commit `13a8f59` | MIT, University of Colorado Boulder | Coil geometry adapted in `apps/web/src/scene/parametricSpring.ts`. The MIT notice is in that file. |

`typescript@7.0.2` is the current `latest` on npm and is also Apache-2.0. This workspace pins classic TypeScript 5.9.3 so Vite project references stay on the compiler line the workspace was scaffolded against.

Not installed yet, even though the long-term spec allows them later: Konva (MIT), Playwright, Fastify, `@fastify/websocket`.

## Original work

The RK4 step, the forced-damped derivative, the protocol schemas, and the session scheduler are written for this repository. The coil geometry in `parametricSpring.ts` is the adapted MIT spring named above. Everything else in the scene is original.
