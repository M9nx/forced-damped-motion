// Copyright 2015-2025, University of Colorado Boulder
// Copyright 2026, this repository, for the vertical SVG adapter.
//
// Adapted from scenery-phet ParametricSpringNode.ts
// https://github.com/phetsims/scenery-phet/blob/13a8f59bbd63c1d8aed1cfd9e9ddc73080117ec7/js/ParametricSpringNode.ts
// Authors there: Martin Veillette (Berea College), Chris Malley (PixelZoom, Inc.)
//
// Permission is hereby granted, free of charge, to any person obtaining a copy
// of this software and associated documentation files (the "Software"), to deal
// in the Software without restriction, including without limitation the rights
// to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
// copies of the Software, and to permit persons to whom the Software is
// furnished to do so, subject to the following conditions:
//
// The above copyright notice and this permission notice shall be included in all
// copies or substantial portions of the Software.
//
// THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
// IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
// FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
// AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
// LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
// OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
// SOFTWARE.

export interface SpringPaths {
  front: string;
  back: string;
}

const POINTS_PER_LOOP = 28;
const RADIUS = 6.5;
const ASPECT_RATIO = 4;
const PHASE = Math.PI;
const DELTA_PHASE = (3 * Math.PI) / 2;
const END_LENGTH = 8;

/**
 * Vertical wire between two points, using the scenery-phet prolate-cycloid coil.
 * The local x axis runs from the top point to the bottom point. Loop count follows length.
 */
export function verticalSpringPaths(centerX: number, yTop: number, yBottom: number): SpringPaths {
  const pixelLength = Math.max(24, yBottom - yTop);
  const loops = Math.max(4, Math.min(16, Math.round(pixelLength / 28)));
  const xScale = (pixelLength - 2 * END_LENGTH) / (loops * RADIUS);
  const count = loops * POINTS_PER_LOOP + 1;
  const front: string[] = [];
  const back: string[] = [];
  let wasFront = true;
  let previous: { x: number; y: number } | null = null;

  const place = (localX: number, localY: number) => ({
    x: centerX + localY,
    y: yTop + localX,
  });

  const add = (target: string[], point: { x: number; y: number }, move: boolean) => {
    target.push(`${move ? "M" : "L"} ${point.x.toFixed(2)} ${point.y.toFixed(2)}`);
  };

  for (let index = 0; index < count; index += 1) {
    const coilX = computeCoilX(index, RADIUS, POINTS_PER_LOOP, PHASE, xScale, END_LENGTH);
    const coilY = computeCoilY(index, RADIUS, POINTS_PER_LOOP, PHASE, DELTA_PHASE, ASPECT_RATIO);
    const point = place(coilX, coilY);
    const turns = (2 * Math.PI * index) / POINTS_PER_LOOP + PHASE + DELTA_PHASE;
    const wrapped = ((turns % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
    const isFront = wrapped > Math.PI;

    if (index === 0) {
      const start = place(0, coilY);
      add(isFront ? front : back, start, true);
      add(isFront ? front : back, point, false);
    } else if (previous) {
      if (isFront) {
        if (!wasFront) {
          add(front, previous, true);
        }
        add(front, point, false);
      } else {
        if (wasFront) {
          add(back, previous, true);
        }
        add(back, point, false);
      }
    }
    wasFront = isFront;
    previous = point;
  }

  const lastIndex = count - 1;
  const lastX = computeCoilX(lastIndex, RADIUS, POINTS_PER_LOOP, PHASE, xScale, END_LENGTH);
  const lastY = computeCoilY(lastIndex, RADIUS, POINTS_PER_LOOP, PHASE, DELTA_PHASE, ASPECT_RATIO);
  const end = place(lastX + END_LENGTH, lastY);
  if (previous) {
    add(wasFront ? front : back, end, false);
  }

  return {
    front: front.join(" "),
    back: back.join(" "),
  };
}

function computeCoilX(
  index: number,
  radius: number,
  pointsPerLoop: number,
  phase: number,
  xScale: number,
  leftEndLength: number,
): number {
  return (
    leftEndLength +
    radius +
    radius * Math.cos((2 * Math.PI * index) / pointsPerLoop + phase) +
    xScale * (index / pointsPerLoop) * radius
  );
}

function computeCoilY(
  index: number,
  radius: number,
  pointsPerLoop: number,
  phase: number,
  deltaPhase: number,
  aspectRatio: number,
): number {
  return aspectRatio * radius * Math.cos((2 * Math.PI * index) / pointsPerLoop + deltaPhase + phase);
}
