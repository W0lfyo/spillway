/**
 * A small two-dimensional liquid (the FLIP method): thousands of particles
 * carry the speed, a coarse grid keeps their volume. Lengths are CSS pixels
 * with y downwards, times are seconds. Nothing here draws or touches the page.
 */

/** The walls around the liquid. */
export interface Basin {
  left: number;
  right: number;
  floor: number;
  /** On a narrow screen the liquid falls off `lip` onto a second floor. */
  lower?: { lip: number; floor: number };
  /** The obstacle in the middle. It moves up to let the liquid through. */
  gate: { left: number; right: number; top: number; bottom: number };
}

/** The visitor's pointer, which pushes the liquid around it. */
export interface Pointer {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  /** From 1 just after a move to 0 at rest. */
  strength: number;
}

const LIQUID = 0;
const AIR = 1;
const SOLID = 2;

/** Particles in a full cell. */
const REST = 3.9;
/** Share of its own speed a particle keeps: more is livelier, less is calmer. */
const FLIP = 0.87;
/** How fast every move dies out, per second. */
const DAMPING = 0.7;
/** Over-relaxation of the pressure solver, for fewer passes. */
const RELAXATION = 1.88;

// Reads inside the bounds of an array: every index below is clamped to its grid or lower than `count`.
const at = (a: Float32Array, i: number): number => a[i] as number;
const int = (a: Int32Array | Uint8Array, i: number): number => a[i] as number;
const add = (a: Float32Array, i: number, value: number): void => {
  a[i] = at(a, i) + value;
};
const clamp = (value: number, low: number, high: number): number => Math.max(low, Math.min(high, value));

/** A point of the grid: its cell and how much each of the four corners counts. */
interface Spot {
  k: number;
  a: number;
  b: number;
  c: number;
  d: number;
}

export class Fluid {
  readonly x: Float32Array;
  readonly y: Float32Array;
  readonly u: Float32Array;
  readonly v: Float32Array;
  /** 0 for fund shares, 1 for cash. */
  readonly tint: Float32Array;
  count = 0;
  /** Side of a grid cell. */
  cell = 14;
  gravity = 2_300;
  /** Passes of the pressure solver in a step. */
  passes = 20;
  /** Whether the liquid turns into cash past the gate. */
  turns = true;
  /** Set when the gate moved. */
  moved = true;
  /** Speed of the fastest particle in the last step. */
  fastest = 0;
  basin: Basin = { left: 0, right: 1, floor: 1, gate: { left: 0, right: 0, top: 0, bottom: 0 } };
  readonly pointer: Pointer = { x: -1e4, y: -1e4, vx: 0, vy: 0, radius: 60, strength: 0 };

  private readonly fromX: Float32Array;
  private readonly fromY: Float32Array;
  private readonly spot: Spot = { k: 0, a: 0, b: 0, c: 0, d: 0 };

  // The grid: speeds on the sides of the cells, before and after the pressure, with the weights they were averaged with.
  private columns = 0;
  private rows = 0;
  private originX = 0;
  private originY = 0;
  private gu = new Float32Array(0);
  private gv = new Float32Array(0);
  private beforeU = new Float32Array(0);
  private beforeV = new Float32Array(0);
  private weightU = new Float32Array(0);
  private weightV = new Float32Array(0);
  private density = new Float32Array(0);
  private solid = new Uint8Array(0);
  private kind = new Uint8Array(0);
  private wet = new Int32Array(0);

  // A finer grid that finds the neighbours of a particle.
  private bin = 1;
  private binColumns = 0;
  private binRows = 0;
  private binStart = new Int32Array(0);
  private readonly binned: Int32Array;

  constructor(readonly capacity: number) {
    const array = (): Float32Array => new Float32Array(capacity);
    this.x = array();
    this.y = array();
    this.u = array();
    this.v = array();
    this.tint = array();
    this.fromX = array();
    this.fromY = array();
    this.binned = new Int32Array(capacity);
  }

  /** Fits the grid to a basin whose liquid never rises above `top`. */
  setUp(basin: Basin, cell: number, top: number): void {
    this.basin = basin;
    this.cell = cell;
    this.originX = basin.left - cell;
    this.originY = top;
    this.columns = Math.ceil((basin.right - basin.left) / cell) + 3;
    this.rows = Math.ceil(((basin.lower?.floor ?? basin.floor) - top) / cell) + 2;
    const size = this.columns * this.rows;
    this.gu = new Float32Array(size);
    this.gv = new Float32Array(size);
    this.beforeU = new Float32Array(size);
    this.beforeV = new Float32Array(size);
    this.weightU = new Float32Array(size);
    this.weightV = new Float32Array(size);
    this.density = new Float32Array(size);
    this.solid = new Uint8Array(size);
    this.kind = new Uint8Array(size);
    this.wet = new Int32Array(size);
    this.bin = cell * 0.56;
    this.binColumns = Math.ceil((this.columns * cell) / this.bin) + 1;
    this.binRows = Math.ceil((this.rows * cell) / this.bin) + 1;
    this.binStart = new Int32Array(this.binColumns * this.binRows + 1);
    this.moved = true;
  }

  /** Adds a particle, unless there are `capacity` already. */
  add(x: number, y: number, tint = 0, u = 0, v = 0): boolean {
    if (this.count >= this.capacity) return false;
    const i = this.count++;
    this.x[i] = x;
    this.y[i] = y;
    this.u[i] = u;
    this.v[i] = v;
    this.tint[i] = tint;
    return true;
  }

  /** Removes particle `i`: the last one takes its place, so walk the particles backwards when removing. */
  remove(i: number): void {
    const last = --this.count;
    for (const a of [this.x, this.y, this.u, this.v, this.tint]) a[i] = at(a, last);
  }

  /** Advances the liquid by `dt`. */
  step(dt: number): void {
    this.move(dt);
    this.separate();
    for (let i = 0; i < this.count; i++) this.collide(i);
    if (this.moved) {
      this.markSolids();
      this.moved = false;
    }
    this.toGrid();
    this.solve();
    this.fromGrid(dt);
  }

  /** Gravity, the pointer and the path of each particle. */
  private move(dt: number): void {
    const { x, y, u, v, pointer, cell } = this;
    const keep = Math.exp(-dt * DAMPING);
    const limit = (cell * 1.6) / dt;
    let fastest = 0;
    for (let i = 0; i < this.count; i++) {
      let vx = at(u, i) * keep;
      let vy = at(v, i) * keep + this.gravity * dt;
      const dx = at(x, i) - pointer.x;
      const dy = at(y, i) - pointer.y;
      const away = dx * dx + dy * dy;
      if (away < pointer.radius * pointer.radius) {
        const push = (1 - Math.sqrt(away) / pointer.radius) * Math.min(1, dt * 16) * pointer.strength;
        vx += (pointer.vx - vx) * push;
        vy += (pointer.vy - vy) * push;
      }
      const speed = Math.sqrt(vx * vx + vy * vy);
      if (speed > limit) {
        vx *= limit / speed;
        vy *= limit / speed;
      }
      if (speed > fastest) fastest = speed;
      this.fromX[i] = at(x, i);
      this.fromY[i] = at(y, i);
      u[i] = vx;
      v[i] = vy;
      add(x, i, vx * dt);
      add(y, i, vy * dt);
    }
    this.fastest = fastest;
  }

  private binOf(i: number): number {
    const column = clamp(((at(this.x, i) - this.originX) / this.bin) | 0, 0, this.binColumns - 1);
    const row = clamp(((at(this.y, i) - this.originY) / this.bin) | 0, 0, this.binRows - 1);
    return column + row * this.binColumns;
  }

  /** Pushes apart the particles that overlap, and blends their colours a little. */
  private separate(): void {
    const { x, y, tint, count, binStart, binned, binColumns, binRows } = this;
    const reach = this.cell * 0.5;
    // A counting sort of the particles by bin.
    binStart.fill(0);
    for (let i = 0; i < count; i++) {
      const bin = this.binOf(i);
      binStart[bin] = int(binStart, bin) + 1;
    }
    let total = 0;
    for (let k = 0; k < binStart.length; k++) {
      total += int(binStart, k);
      binStart[k] = total;
    }
    for (let i = 0; i < count; i++) {
      const bin = this.binOf(i);
      const place = int(binStart, bin) - 1;
      binStart[bin] = place;
      binned[place] = i;
    }
    for (let i = 0; i < count; i++) {
      const bin = this.binOf(i);
      const column = bin % binColumns;
      const row = (bin - column) / binColumns;
      for (let r = Math.max(0, row - 1); r <= Math.min(binRows - 1, row + 1); r++) {
        const end = int(binStart, Math.min(binColumns - 1, column + 1) + r * binColumns + 1);
        for (let k = int(binStart, Math.max(0, column - 1) + r * binColumns); k < end; k++) {
          const j = int(binned, k);
          if (j <= i) continue;
          const dx = at(x, j) - at(x, i);
          const dy = at(y, j) - at(y, i);
          const away = dx * dx + dy * dy;
          if (away >= reach * reach || away < 1e-9) continue;
          const distance = Math.sqrt(away);
          const push = (0.5 * (reach - distance)) / distance;
          add(x, i, -dx * push);
          add(y, i, -dy * push);
          add(x, j, dx * push);
          add(y, j, dy * push);
          const gap = at(tint, j) - at(tint, i);
          if (gap !== 0) {
            add(tint, i, gap * 0.005);
            add(tint, j, -gap * 0.005);
          }
        }
      }
    }
  }

  /** Keeps particle `i` out of the gate, the floors and the walls. */
  private collide(i: number): void {
    const { basin, cell } = this;
    const { gate, lower } = basin;
    const r = cell * 0.27;
    let x = at(this.x, i);
    let y = at(this.y, i);
    let u = at(this.u, i);
    let v = at(this.v, i);
    if (y < gate.bottom + r && y > gate.top - r && x > gate.left - r && x < gate.right + r) {
      // Back to the side it came from.
      const cameX = at(this.fromX, i);
      const cameY = at(this.fromY, i);
      const nearLeft = cameX < (gate.left + gate.right) / 2;
      if (cameX <= gate.left - r + 0.01) {
        x = gate.left - r;
        u = Math.min(u, 0);
      } else if (cameX >= gate.right + r - 0.01) {
        x = gate.right + r;
        u = Math.max(u, 0);
      } else if (cameY >= gate.bottom) {
        y = gate.bottom + r;
        v = Math.max(v, 0);
      } else if (cameY <= gate.top) {
        // On top of the gate: it slides off.
        y = gate.top - r;
        v = Math.min(v, 0);
        u += (nearLeft ? -1 : 1) * cell * 1.4;
      } else {
        x = nearLeft ? gate.left - r : gate.right + r;
      }
    }
    let floor = basin.floor;
    if (lower) {
      const slab = cell * 1.55;
      const above = at(this.fromY, i) <= basin.floor + slab * 0.5;
      if (x >= lower.lip || !above) {
        floor = lower.floor;
        if (x < lower.lip && y < basin.floor + slab + r) {
          y = basin.floor + slab + r;
          v = Math.max(v, 0);
        }
      }
    }
    if (y > floor - r) {
      y = floor - r;
      v = Math.min(v, 0);
    }
    if (x < basin.left + r) {
      x = basin.left + r;
      u = Math.max(u, 0);
    }
    if (x > basin.right - r) {
      x = basin.right - r;
      u = Math.min(u, 0);
    }
    this.x[i] = x;
    this.y[i] = y;
    this.u[i] = u;
    this.v[i] = v;
  }

  private markSolids(): void {
    const { basin, cell, columns, rows } = this;
    const { gate, lower } = basin;
    for (let row = 0; row < rows; row++) {
      for (let column = 0; column < columns; column++) {
        const x = this.originX + (column + 0.5) * cell;
        const y = this.originY + (row + 0.5) * cell;
        const under = lower
          ? y > lower.floor || (x < lower.lip && y > basin.floor && y < basin.floor + cell * 1.55)
          : y > basin.floor;
        const inGate = x > gate.left && x < gate.right && y > gate.top && y < gate.bottom;
        this.solid[column + row * columns] = x < basin.left || x > basin.right || under || inGate ? 1 : 0;
      }
    }
  }

  /** Where a point falls on the grid of samples shifted by (`shiftX`, `shiftY`) cells. */
  private locate(x: number, y: number, shiftX: number, shiftY: number): Spot {
    const { spot, cell, columns, rows } = this;
    const gx = clamp((x - this.originX) / cell - shiftX, 0, columns - 2.001);
    const gy = clamp((y - this.originY) / cell - shiftY, 0, rows - 2.001);
    const column = gx | 0;
    const row = gy | 0;
    const tx = gx - column;
    const ty = gy - row;
    spot.k = column + row * columns;
    spot.a = (1 - tx) * (1 - ty);
    spot.b = tx * (1 - ty);
    spot.c = (1 - tx) * ty;
    spot.d = tx * ty;
    return spot;
  }

  /** Adds `value` times the weights of a spot to a grid. */
  private spread(grid: Float32Array, { k, a, b, c, d }: Spot, value: number): void {
    add(grid, k, value * a);
    add(grid, k + 1, value * b);
    add(grid, k + this.columns, value * c);
    add(grid, k + this.columns + 1, value * d);
  }

  /** Averages the particles' speeds onto the grid, and marks the cells that hold liquid. */
  private toGrid(): void {
    const { x, y, u, v, gu, gv, weightU, weightV, density, solid, kind, columns, rows, cell } = this;
    for (const grid of [gu, gv, weightU, weightV, density]) grid.fill(0);
    for (let k = 0; k < kind.length; k++) kind[k] = int(solid, k) ? SOLID : AIR;
    for (let i = 0; i < this.count; i++) {
      const px = at(x, i);
      const py = at(y, i);
      this.locate(px, py, 0, 0.5);
      this.spread(gu, this.spot, at(u, i));
      this.spread(weightU, this.spot, 1);
      this.locate(px, py, 0.5, 0);
      this.spread(gv, this.spot, at(v, i));
      this.spread(weightV, this.spot, 1);
      this.locate(px, py, 0.5, 0.5);
      this.spread(density, this.spot, 1);
      const column = ((px - this.originX) / cell) | 0;
      const row = ((py - this.originY) / cell) | 0;
      if (column < 0 || row < 0 || column >= columns || row >= rows) continue;
      if (int(kind, column + row * columns) === AIR) kind[column + row * columns] = LIQUID;
    }
    for (let k = 0; k < kind.length; k++) {
      const wallLeft = int(solid, k) || (k % columns > 0 && int(solid, k - 1));
      const wallAbove = int(solid, k) || (k >= columns && int(solid, k - columns));
      gu[k] = wallLeft || at(weightU, k) === 0 ? 0 : at(gu, k) / at(weightU, k);
      gv[k] = wallAbove || at(weightV, k) === 0 ? 0 : at(gv, k) / at(weightV, k);
    }
    this.beforeU.set(gu);
    this.beforeV.set(gv);
  }

  /** The pressure: as much liquid leaves a cell as enters it, and crowded cells push out. */
  private solve(): void {
    const { gu, gv, density, solid, kind, wet, columns, rows, cell } = this;
    let cells = 0;
    for (let row = 1; row < rows - 1; row++) {
      for (let column = 1; column < columns - 1; column++) {
        if (int(kind, column + row * columns) === LIQUID) wet[cells++] = column + row * columns;
      }
    }
    for (let pass = 0; pass < this.passes; pass++) {
      for (let c = 0; c < cells; c++) {
        const k = int(wet, c);
        const left = 1 - int(solid, k - 1);
        const right = 1 - int(solid, k + 1);
        const above = 1 - int(solid, k - columns);
        const below = 1 - int(solid, k + columns);
        const open = left + right + above + below;
        if (open === 0) continue;
        let outflow = at(gu, k + 1) - at(gu, k) + at(gv, k + columns) - at(gv, k);
        const crowd = at(density, k) - REST;
        if (crowd > 0) outflow -= crowd * cell * 0.9;
        const pressure = (-outflow / open) * RELAXATION;
        add(gu, k, -left * pressure);
        add(gu, k + 1, right * pressure);
        add(gv, k, -above * pressure);
        add(gv, k + columns, below * pressure);
      }
    }
  }

  /** The speed of a particle from the grid: the change since `before`, softened by the grid's own speed. */
  private pick(now: Float32Array, before: Float32Array, weights: Float32Array, own: number): number {
    const { k, a, b, c, d } = this.spot;
    const under = k + this.columns;
    const wa = at(weights, k) > 0 ? a : 0;
    const wb = at(weights, k + 1) > 0 ? b : 0;
    const wc = at(weights, under) > 0 ? c : 0;
    const wd = at(weights, under + 1) > 0 ? d : 0;
    const sum = wa + wb + wc + wd;
    if (sum === 0) return own;
    const after = (wa * at(now, k) + wb * at(now, k + 1) + wc * at(now, under) + wd * at(now, under + 1)) / sum;
    const was = (wa * at(before, k) + wb * at(before, k + 1) + wc * at(before, under) + wd * at(before, under + 1)) / sum;
    return after + FLIP * (own - was);
  }

  private fromGrid(dt: number): void {
    const { x, y, u, v, tint, basin } = this;
    for (let i = 0; i < this.count; i++) {
      const px = at(x, i);
      const py = at(y, i);
      this.locate(px, py, 0, 0.5);
      u[i] = this.pick(this.gu, this.beforeU, this.weightU, at(u, i));
      this.locate(px, py, 0.5, 0);
      v[i] = this.pick(this.gv, this.beforeV, this.weightV, at(v, i));
      if (!this.turns) tint[i] = Math.max(0, at(tint, i) - dt * 7);
      else if (px > basin.gate.right) tint[i] = Math.min(1, at(tint, i) + dt * 9);
    }
  }
}
