export type Derivative = (t: number, y: readonly number[]) => readonly number[];

function combine(
  y: readonly number[],
  k1: readonly number[],
  k2: readonly number[],
  k3: readonly number[],
  k4: readonly number[],
  dt: number,
): number[] {
  const next = new Array<number>(y.length);
  const scale = dt / 6;
  for (let index = 0; index < y.length; index += 1) {
    const current = y[index];
    const a = k1[index];
    const b = k2[index];
    const c = k3[index];
    const d = k4[index];
    if (
      current === undefined ||
      a === undefined ||
      b === undefined ||
      c === undefined ||
      d === undefined
    ) {
      throw new Error("RK4 derivative length does not match the state");
    }
    next[index] = current + scale * (a + 2 * b + 2 * c + d);
  }
  return next;
}

function shift(y: readonly number[], slope: readonly number[], factor: number): number[] {
  const shifted = new Array<number>(y.length);
  for (let index = 0; index < y.length; index += 1) {
    const current = y[index];
    const rate = slope[index];
    if (current === undefined || rate === undefined) {
      throw new Error("RK4 derivative length does not match the state");
    }
    shifted[index] = current + rate * factor;
  }
  return shifted;
}

/** One fixed step of classical fourth-order Runge-Kutta. */
export function rk4Step(
  t: number,
  y: readonly number[],
  dt: number,
  derivative: Derivative,
): number[] {
  const k1 = derivative(t, y);
  const k2 = derivative(t + dt / 2, shift(y, k1, dt / 2));
  const k3 = derivative(t + dt / 2, shift(y, k2, dt / 2));
  const k4 = derivative(t + dt, shift(y, k3, dt));
  return combine(y, k1, k2, k3, k4, dt);
}
