import { describe, expect, it } from "vitest";
import { type Basin, Fluid } from "./fluid.ts";

const CELL = 14;
const SIZE = 200;
const GATE = { left: 400, right: 440 };
const FLOOR = 400;

/** Fund shares behind a shut gate, as before a transaction. */
function tank(basin: Partial<Basin> = {}): Fluid {
  const fluid = new Fluid(4_000);
  fluid.setUp({ left: 0, right: 900, floor: FLOOR, gate: { ...GATE, top: -1e4, bottom: FLOOR }, ...basin }, CELL, FLOOR - 2 * SIZE);
  for (let y = FLOOR - CELL / 4; y > FLOOR - SIZE; y -= CELL / 2) {
    for (let x = CELL / 4; x < GATE.left; x += CELL / 2) fluid.add(x, y);
  }
  return fluid;
}

const run = (fluid: Fluid, seconds: number): void => {
  for (let i = 0; i < seconds * 60; i++) fluid.step(1 / 60);
};
const lift = (fluid: Fluid): void => {
  fluid.basin.gate.bottom = FLOOR - SIZE / 2;
  fluid.moved = true;
};
const particles = (fluid: Fluid): { x: number; y: number; tint: number }[] =>
  Array.from({ length: fluid.count }, (_, i) => ({ x: fluid.x[i] ?? NaN, y: fluid.y[i] ?? NaN, tint: fluid.tint[i] ?? NaN }));

describe("Fluid", () => {
  it("lets nothing through a shut gate, even when it is pushed", () => {
    const fluid = tank();
    const before = fluid.count;
    fluid.u.fill(1_200);
    run(fluid, 2);
    expect(fluid.count).toBe(before);
    expect(particles(fluid).filter(({ x }) => !(x <= GATE.left))).toEqual([]);
    expect(particles(fluid).filter(({ tint }) => tint > 0)).toEqual([]);
  });
  it("turns fund shares into cash past an open gate only", () => {
    const fluid = tank();
    lift(fluid);
    run(fluid, 2);
    const out = particles(fluid).filter(({ x }) => x > GATE.right + 100);
    expect(out.length).toBeGreaterThan(100);
    expect(out.reduce((sum, { tint }) => sum + tint, 0) / out.length).toBeGreaterThan(0.8);
  });
  it("shows no cash past the gate while it must not turn", () => {
    const fluid = tank();
    fluid.turns = false;
    lift(fluid);
    run(fluid, 1);
    expect(particles(fluid).some(({ x }) => x > GATE.right)).toBe(true);
    expect(particles(fluid).filter(({ tint }) => tint > 0)).toEqual([]);
  });
  it("stays on its floors, the second one on a narrow screen", () => {
    const lower = { lip: 445, floor: FLOOR + 150 };
    const fluid = tank({ right: 600, lower });
    lift(fluid);
    run(fluid, 2);
    const all = particles(fluid);
    expect(all.filter(({ x, y }) => !(x >= 0 && x <= 600 && y <= lower.floor))).toEqual([]);
    expect(all.some(({ y }) => y > FLOOR + 50)).toBe(true);
  });
  it("refuses more particles than it has room for", () => {
    const fluid = new Fluid(2);
    expect([fluid.add(1, 1), fluid.add(2, 2), fluid.add(3, 3)]).toEqual([true, true, false]);
    fluid.remove(0);
    expect(fluid.count).toBe(1);
    expect(fluid.x[0]).toBe(2);
  });
});
