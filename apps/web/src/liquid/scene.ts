/**
 * The moving picture of Spillway: fund shares wait behind the gate, and turn
 * into cash when it opens. On the home page the gate stays ajar and can be
 * pulled by hand. On a page with a transaction it opens once the network
 * confirmed it, never before.
 *
 * One scene lives as long as the app, so the liquid carries on from one page
 * to the next. It keeps still for visitors who asked for less motion, and on
 * a machine too slow to draw it.
 */
import { Fluid } from "./fluid.ts";
import { liquidPainter, type Painter, stillPainter } from "./painter.ts";
import { BAR, drawWord, FONT } from "./word.ts";

/** Where the visitor is in a transaction. `done` means confirmed by the network. */
export type Phase = "idle" | "creating" | "ready" | "sending" | "done";
export type StageKind = "home" | "action";

/** How far the gate opens, as a share of the word's size. */
const AJAR = 0.17;
const OPEN = 0.3;
/** Height of the flood when there is none. */
const DRY = 1e5;
/** The flood covers the whole picture, waves included. */
const FULL = -60;
const CAPACITY = 5_200;
/** Where the liquid comes from, left of the picture. */
const SOURCE = -130;

/** Watches the time between frames. */
class Pace {
  private frames: number[] = [];
  private smooth = 0;
  private slow = 0;

  /** What to do about the last half second or so: nothing, draw less, or stop. */
  judge(milliseconds: number, canDrawLess: boolean): "fine" | "draw less" | "stop" {
    if (this.smooth >= 6) return "fine";
    this.frames.push(milliseconds);
    if (this.frames.length < 6 || this.frames.reduce((sum, ms) => sum + ms, 0) < 700) return "fine";
    const middle = this.frames.sort((a, b) => a - b)[this.frames.length >> 1] ?? 0;
    this.frames = [];
    if (middle <= 21) {
      this.smooth++;
      this.slow = 0;
      return "fine";
    }
    if (canDrawLess) return "draw less";
    this.slow = middle > 45 ? this.slow + 1 : 0;
    return this.slow > 2 ? "stop" : "fine";
  }
}

class Scene {
  private readonly fluid = new Fluid(CAPACITY);
  private readonly word = document.createElement("canvas");
  private readonly lessMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  private readonly started = performance.now();
  private canvas = this.newCanvas();
  private painter: Painter;
  private pace = new Pace();
  private quality = 1;

  private stage?: HTMLElement;
  private kind: StageKind = "home";
  private phase: Phase = "idle";
  private fontReady = false;
  private homeSeen = false;
  private placed = "";

  // The picture, in CSS pixels.
  private width = 1;
  private height = 1;
  private size = 300;
  private twoLines = false;

  // The gate: where it is, where it goes and how fast, in shares of the word's size.
  private lift = 0;
  private goal = 0;
  private speed = 0;
  private held?: { y: number; from: number; to: number };
  /** When the home page's gate opens, after the first wave. */
  private opensAt = 0;

  private flood = DRY;
  /** Whether the flood rises or goes down. */
  private covered = false;
  /** Particles still to come from the source. */
  private coming = 0;
  private flowed = 0;
  /** The liquid of the page before is on its way out. */
  private draining = false;

  private frame = 0;
  private last = 0;
  private quiet = 0;
  private pointerSeen = { x: 0, y: 0, at: 0 };

  constructor() {
    this.painter = this.newPainter();
    window.addEventListener("resize", this.refit);
    window.addEventListener("pointermove", this.onPointerMove);
    window.addEventListener("pointerdown", this.onPointerDown);
    window.addEventListener("pointerup", this.onPointerUp);
    // The theme changes the colours of a picture that nothing else draws again: a still one, or a liquid at rest.
    new MutationObserver(() => this.stage && this.fontReady && this.paint()).observe(document.documentElement, { attributeFilter: ["class"] });
    new ResizeObserver(this.refit).observe(document.body);
    void document.fonts.load(`600 200px ${FONT}`).finally(() => {
      this.fontReady = true;
      if (this.stage) this.begin();
    });
  }

  /** Shows the scene on a page. */
  enter(stage: HTMLElement, kind: StageKind, phase: Phase): void {
    this.stage = stage;
    this.kind = kind;
    this.phase = phase;
    if (this.fontReady) this.begin();
  }

  /** The page is gone. The liquid waits for the next one until the next frame. */
  leave(stage: HTMLElement): void {
    if (this.stage === stage) this.stage = undefined;
  }

  /** Follows the transaction. */
  setPhase(phase: Phase): void {
    const before = this.phase;
    if (phase === before) return;
    this.phase = phase;
    if (this.kind === "home" || !this.stage || !this.fontReady) return;
    this.quiet = 0;
    this.fluid.turns = phase === "done";
    this.covered = phase === "done";
    if (phase === "done") {
      this.goal = OPEN;
    } else if (phase === "ready" && before !== "sending") {
      this.goal = 0;
      if (this.still) this.fill();
      else this.pour();
    } else if (phase === "idle" && this.fluid.count > 0) {
      this.goal = OPEN;
      this.draining = true;
    }
    if (this.still) this.settle();
  }

  /** Whether nothing moves: by choice of the visitor, or because the machine cannot. */
  private get still(): boolean {
    return this.painter.still || this.lessMotion.matches;
  }

  private get home(): boolean {
    return this.kind === "home";
  }

  private get holding(): boolean {
    return this.phase !== "idle" && this.phase !== "creating";
  }

  private newCanvas(): HTMLCanvasElement {
    const canvas = document.createElement("canvas");
    canvas.setAttribute("aria-hidden", "true");
    return canvas;
  }

  private newPainter(): Painter {
    const painter = liquidPainter(this.canvas, CAPACITY);
    if (painter) {
      this.canvas.addEventListener("webglcontextlost", this.stopMoving);
      return painter;
    }
    // A canvas that was asked for WebGL cannot always draw in 2D afterwards.
    this.canvas = this.newCanvas();
    return stillPainter(this.canvas);
  }

  /** Takes over the page: goes on with the liquid of the one before, or starts afresh. */
  private begin(): void {
    const { stage, fluid } = this;
    if (!stage) return;
    const flowing = this.frame !== 0 && fluid.count > 200 && !this.still;
    const goesOn = flowing && (this.home || !this.holding);
    const [oldFloor, oldSize] = [fluid.basin.floor, this.size];
    stage.prepend(this.canvas);
    this.coming = 0;
    this.opensAt = 0;
    this.speed = 0;
    this.held = undefined;
    this.draining = false;
    fluid.turns = this.home || this.phase === "done";
    if (goesOn) {
      this.fit();
      this.rescale(oldFloor, oldSize);
      if (this.home) {
        this.goal = AJAR;
        this.coming = Math.max(0, this.particlesFor(this.volume()) - fluid.count);
        this.covered = false;
      } else {
        this.goal = OPEN;
        this.draining = true;
        this.covered = false;
        this.flood = DRY;
      }
    } else {
      fluid.count = 0;
      this.covered = this.phase === "done" && !this.home;
    this.flood = this.covered ? FULL : DRY;
      const firstVisit = this.home && !this.homeSeen && !this.still;
      this.lift = this.goal = firstVisit ? 0 : this.home ? AJAR : this.phase === "done" ? OPEN : 0;
      this.fit();
      if (firstVisit) this.pour();
      else if (this.home || this.holding) this.fill();
    }
    if (this.still) this.settle();
    else if (this.frame === 0) {
      this.last = performance.now();
      this.frame = requestAnimationFrame(this.tick);
    }
  }

  /** Draws the scene as it will stand once everything came to rest. */
  private settle(): void {
    if (this.draining) {
      this.draining = false;
      this.fluid.count = 0;
      this.goal = 0;
    }
    this.lift = this.goal;
    this.covered = this.phase === "done" && !this.home;
    this.flood = this.covered ? FULL : DRY;
    this.fit();
    if (!this.painter.still) for (let i = 0; i < 120; i++) this.fluid.step(1 / 60);
    if (this.stage) this.stage.dataset.still = "";
    this.paint();
  }

  /** Gives up the liquid and keeps the word. */
  private readonly stopMoving = (): void => {
    cancelAnimationFrame(this.frame);
    this.frame = 0;
    this.coming = 0;
    this.fluid.count = 0;
    this.quality = 1;
    const canvas = this.newCanvas();
    this.canvas.replaceWith(canvas);
    this.canvas = canvas;
    this.painter = stillPainter(canvas);
    if (this.home) this.goal = AJAR;
    this.settle();
  };

  /** Measures the page and places the word, the floors and the gate in it. */
  private fit(): void {
    const { stage, fluid } = this;
    const machine = stage?.querySelector<HTMLElement>(".machine");
    const text = stage?.querySelector<HTMLElement>(".air");
    if (!stage || !machine || !text) return;
    const page = stage.getBoundingClientRect();
    const space = machine.getBoundingClientRect();
    // The picture goes up behind the header, for the flood to cover the whole screen.
    const above = page.top + window.scrollY;
    this.placed = this.placeOf(page, space);
    this.width = page.width;
    this.height = Math.ceil(page.height + above);
    this.canvas.style.top = `${-above}px`;
    this.canvas.style.height = `${this.height}px`;
    const { size, floor, lowerFloor, gate } = drawWord(this.word, {
      width: this.width,
      height: this.height,
      ratio: this.ratio,
      left: parseFloat(getComputedStyle(text).paddingLeft),
      top: space.top - page.top + above,
      bottom: space.bottom - page.top + above,
      headroom: this.home ? AJAR : 0.21,
    });
    this.size = size;
    this.twoLines = lowerFloor !== undefined;
    this.painter.setWord(this.word);
    // The captions stand under what they name.
    stage.style.setProperty("--gate", `${(gate.left + gate.right) / 2}px`);
    stage.toggleAttribute("data-one-line", !this.twoLines);

    fluid.gravity = 2_300 * Math.max(0.62, size / 330);
    fluid.pointer.radius = Math.max(44, size * 0.24);
    fluid.setUp(
      {
        left: SOURCE,
        right: this.twoLines ? this.width : this.width + 190,
        floor,
        lower: lowerFloor === undefined ? undefined : { lip: gate.right + 4, floor: lowerFloor },
        gate: { ...gate, top: 0, bottom: 0 },
      },
      size / (this.twoLines ? 17 : 23),
      floor - (this.twoLines ? 2.4 : 2.3) * size,
    );
    this.moveGate();
    this.quiet = 0;
  }

  private placeOf(page: DOMRect, space: DOMRect): string {
    return [page.width, page.height, page.top + window.scrollY, space.top - page.top, space.bottom - page.top].map(Math.round).join();
  }

  private get ratio(): number {
    return Math.min(2, window.devicePixelRatio || 1) * this.quality;
  }

  /** Fits again when the page changed around the word. */
  private readonly refit = (): void => {
    const { stage, fluid } = this;
    const machine = stage?.querySelector(".machine");
    if (!stage || !machine || !this.fontReady) return;
    if (this.placeOf(stage.getBoundingClientRect(), machine.getBoundingClientRect()) === this.placed) return;
    const [oldFloor, oldSize, twoLines] = [fluid.basin.floor, this.size, this.twoLines];
    this.fit();
    // From one line to two, what is behind the gate would end up in front of it.
    if (this.twoLines !== twoLines && fluid.count > 0) this.fill();
    else this.rescale(oldFloor, oldSize);
    if (this.still) this.paint();
  };

  /** Moves the liquid with the word when its size or place changed. */
  private rescale(oldFloor: number, oldSize: number): void {
    const { fluid, size } = this;
    const scale = size / oldSize;
    for (let i = 0; i < fluid.count; i++) {
      const x = fluid.x[i] ?? 0;
      fluid.x[i] = x > 0 ? x * scale : x;
      fluid.y[i] = fluid.basin.floor + ((fluid.y[i] ?? 0) - oldFloor) * scale;
    }
  }

  private moveGate(): void {
    const { basin } = this.fluid;
    const lift = Math.max(0, this.lift) * this.size;
    basin.gate.bottom = basin.floor - lift;
    // On a page with a transaction nothing passes over the gate either.
    basin.gate.top = this.home ? basin.floor - BAR.height * this.size - lift : -DRY;
    this.fluid.moved = true;
  }

  private particlesFor(area: number): number {
    return Math.min(CAPACITY, Math.round(area / (this.fluid.cell / 2) ** 2));
  }

  /** The area of liquid a page needs. */
  private volume(): number {
    const { size, width, fluid } = this;
    const tank = fluid.basin.gate.left - SOURCE;
    if (!this.home) return tank * 0.6 * size;
    if (this.twoLines) return tank * 0.58 * size + width * 0.24 * size;
    return tank * 0.68 * size + (width - SOURCE - fluid.basin.gate.right) * 0.18 * size;
  }

  /** Lets a wave come in from the left. */
  private pour(): void {
    this.draining = false;
    this.fluid.count = 0;
    this.coming = this.particlesFor(this.volume());
    this.flowed = 0;
    this.opensAt = this.home ? Infinity : 0;
  }

  /** Fills the tank at once, and on the home page some of the other side. */
  private fill(): void {
    const { fluid, size, width } = this;
    if (this.painter.still) return;
    const { floor, gate } = fluid.basin;
    const gap = fluid.cell / 2;
    const tank = gate.left - SOURCE;
    const across = Math.floor(tank / gap);
    fluid.count = 0;
    this.draining = false;
    for (let i = 0; i < this.particlesFor(tank * (this.home ? 0.5 : 0.6) * size); i++) {
      fluid.add(SOURCE + gap * (0.5 + (i % across)), floor - gap * (0.5 + Math.floor(i / across)));
    }
    if (this.home && !this.twoLines) {
      const beyond = width + 130 - gate.right;
      for (let i = this.particlesFor(beyond * 0.22 * size); i > 0; i--) {
        fluid.add(gate.right + Math.random() * (beyond - 30), floor - Math.random() * 0.22 * size, 1);
      }
    }
    for (let i = 0; i < 40; i++) fluid.step(1 / 60);
  }

  private readonly tick = (now: number): void => {
    if (!this.stage) {
      this.frame = 0;
      return;
    }
    this.frame = requestAnimationFrame(this.tick);
    const passed = now - this.last;
    const dt = Math.min(0.033, passed / 1_000);
    this.last = now;
    if (document.hidden || this.canvas.getBoundingClientRect().bottom < 0) return;
    this.homeSeen ||= this.home;
    // Once at rest on a page with a transaction, there is nothing new to draw.
    if (!this.home && this.quiet > 50 && this.phase !== "sending") return;
    if (now - this.started > 400) {
      const verdict = this.pace.judge(passed, this.quality > 0.6);
      if (verdict === "stop") {
        this.stopMoving();
        return;
      }
      if (verdict === "draw less") {
        this.quality = this.quality > 0.9 ? 0.75 : 0.58;
        this.fluid.passes = 14;
        this.fit();
      }
    }
    if (!this.home && this.phase !== "done") this.keepApart(dt);
    if (this.coming > 0 && (this.home || this.lift < 0.015)) this.pourMore(now, dt);
    if (this.home && now > this.opensAt && this.opensAt > 0) {
      this.goal = AJAR;
      this.opensAt = 0;
    }
    this.followGate(dt);
    this.followFlood(dt);
    const steps = this.fluid.fastest > this.fluid.cell * 70 ? 2 : 1;
    for (let i = 0; i < steps; i++) this.fluid.step(dt / steps);
    if (this.home) this.recycle();
    this.paint();
    this.quiet = this.fluid.fastest < this.fluid.cell * 3.2 && this.coming === 0 ? this.quiet + 1 : 0;
    this.fluid.pointer.strength *= 0.9;
  };

  /** Before a confirmation nothing may stay past the gate: a current carries it away. */
  private keepApart(dt: number): void {
    const { fluid, size, width, draining } = this;
    const { gate, floor, lower } = fluid.basin;
    const push = size * 11 * dt;
    let left = 0;
    for (let i = fluid.count - 1; i >= 0; i--) {
      const x = fluid.x[i] ?? 0;
      const y = fluid.y[i] ?? 0;
      const fell = lower !== undefined && y > floor + 8;
      if (fell ? x < -50 : x > width + 40) {
        fluid.remove(i);
        continue;
      }
      if (x < gate.right && y < floor) left++;
      if (draining || x > gate.right) fluid.u[i] = (fluid.u[i] ?? 0) + (fell ? -push : push);
    }
    if (!draining || left >= fluid.cell * 4) return;
    for (let i = fluid.count - 1; i >= 0; i--) {
      if ((fluid.x[i] ?? 0) < gate.right && (fluid.y[i] ?? 0) < floor) fluid.remove(i);
    }
    this.draining = false;
    this.goal = 0;
  }

  private pourMore(now: number, dt: number): void {
    const { fluid, size } = this;
    const gap = fluid.cell / 2;
    const speed = size * (this.home ? 3.1 : 2.2);
    this.flowed += speed * dt;
    while (this.flowed > gap && this.coming > 0) {
      this.flowed -= gap;
      for (let row = 0.5; row * gap < 0.74 * size && this.coming > 0; row++) {
        const added = fluid.add(SOURCE + 6 + this.flowed + Math.random(), fluid.basin.floor - row * gap, 0, speed);
        this.coming = added ? this.coming - 1 : 0;
      }
    }
    if (this.coming === 0 && this.opensAt > 0) this.opensAt = now + 850;
  }

  /** The gate moves like a weight on a spring, or follows the hand that holds it. */
  private followGate(dt: number): void {
    const before = this.lift;
    if (this.held) {
      this.goal = this.lift = this.held.to;
      this.speed = 0;
    } else {
      const [pull, brake] = this.home ? [120, 17] : [190, 19];
      this.speed += ((this.goal - this.lift) * pull - this.speed * brake) * dt;
      this.lift += this.speed * dt;
    }
    if (Math.abs(this.lift - before) < 1e-5) return;
    this.moveGate();
    this.quiet = 0;
  }

  /** The flood rises once the gate is half open, and goes down when the next transaction starts. */
  private followFlood(dt: number): void {
    if (this.flood === (this.covered ? FULL : DRY) || (this.covered && this.lift < 0.14)) return;
    // The page may have changed height with the phase: both ends follow it.
    if (this.covered) this.flood = Math.min(this.flood, this.height + 40);
    const gap = (this.covered ? FULL : this.height + 60) - this.flood;
    const move = Math.max(3, Math.abs(gap) * dt * 4.6, this.height * dt * 0.35);
    this.flood += Math.sign(gap) * Math.min(Math.abs(gap), move);
    if (!this.covered && this.flood > this.height + 50) this.flood = DRY;
    this.quiet = 0;
  }

  /** On the home page, what flowed out comes back in as fund shares. */
  private recycle(): void {
    const { fluid, size, width } = this;
    const { floor, lower } = fluid.basin;
    for (let i = 0; i < fluid.count; i++) {
      const x = fluid.x[i] ?? 0;
      if (lower ? !((fluid.y[i] ?? 0) > floor + 20 && x < -50) : x <= width + 110) continue;
      fluid.x[i] = SOURCE + 2 + Math.random() * 70;
      fluid.y[i] = floor - Math.random() * 0.6 * size;
      fluid.u[i] = size * 0.8;
      fluid.v[i] = 0;
      fluid.tint[i] = 0;
    }
  }

  private paint(): void {
    const { width, height, ratio, size, flood } = this;
    const now = performance.now();
    // While the network works, the gate trembles but stays shut.
    const tremble = this.phase === "sending" && !this.still ? Math.sin(now * 0.055) * 1.3 : 0;
    this.painter.draw(this.fluid, {
      width,
      height,
      ratio,
      unit: size * 0.72,
      lift: this.lift * size + tremble,
      time: this.still ? 0 : (now - this.started) / 1_000,
      dark: document.documentElement.classList.contains("dark"),
      flood,
    });
  }

  private onGate(event: PointerEvent): boolean {
    if (!this.home || !this.stage || this.still) return false;
    if (event.target instanceof Element && event.target.closest("a, button, input, summary")) return false;
    const box = this.canvas.getBoundingClientRect();
    const [x, y] = [event.clientX - box.left, event.clientY - box.top];
    const { gate, floor } = this.fluid.basin;
    return x > gate.left - 10 && x < gate.right + 10 && y > gate.top - 10 && y < floor;
  }

  private readonly onPointerDown = (event: PointerEvent): void => {
    if (!this.onGate(event)) return;
    if (event.pointerType === "mouse") {
      event.preventDefault();
      this.held = { y: event.clientY, from: this.lift, to: this.lift };
      return;
    }
    // A finger scrolls the page: a tap opens the gate for a moment instead.
    this.goal = 0.5;
    setTimeout(() => {
      if (this.home && this.goal === 0.5) this.goal = AJAR;
    }, 900);
  };

  private readonly onPointerUp = (): void => {
    if (!this.held) return;
    this.held = undefined;
    this.goal = AJAR;
  };

  private readonly onPointerMove = (event: PointerEvent): void => {
    if (this.held) this.held.to = Math.max(0, Math.min(0.62, this.held.from + (this.held.y - event.clientY) / this.size));
    if (!this.stage || this.still) return;
    if (event.pointerType === "mouse") this.stage.style.cursor = this.held ? "grabbing" : this.onGate(event) ? "grab" : "";
    const box = this.canvas.getBoundingClientRect();
    const seen = this.pointerSeen;
    const seconds = Math.max(8, event.timeStamp - seen.at) / 1_000;
    const limited = (speed: number): number => Math.max(-1_500, Math.min(1_500, speed));
    const { pointer, basin } = this.fluid;
    pointer.x = event.clientX - box.left;
    pointer.y = event.clientY - box.top;
    pointer.vx = limited((event.clientX - seen.x) / seconds);
    pointer.vy = limited((event.clientY - seen.y) / seconds);
    pointer.strength = 1;
    this.pointerSeen = { x: event.clientX, y: event.clientY, at: event.timeStamp };
    if (Math.abs(pointer.y - basin.floor) < this.size) this.quiet = 0;
  };
}

let scene: Scene | undefined;

/** The one scene of the app, made the first time a page shows it. */
export const theScene = (): Scene => (scene ??= new Scene());
