/** Draws the word "Spillway", whose two l are the gate. */

export const FONT = '"Geist Variable", sans-serif';

/** Height, width and spacing of the two bars of the gate, in ems. */
export const BAR = { height: 0.735, width: 0.134, gap: 0.082 };
const TRACKING = -0.055;

export interface WordBox {
  /** Size of the picture in CSS pixels, and device pixels per CSS pixel. */
  width: number;
  height: number;
  ratio: number;
  /** Where the word may stand. */
  left: number;
  top: number;
  bottom: number;
  /** Room to leave above the word for the gate to rise, as a share of its size. */
  headroom: number;
}

export interface PlacedWord {
  /** Font size. */
  size: number;
  /** Baseline of the first line: the floor of the liquid. */
  floor: number;
  /** Baseline of the second line, when the word needs two. */
  lowerFloor?: number;
  gate: { left: number; right: number };
}

/** Fits the word in `box` and draws it on `canvas`: its letters in red, its gate in green. */
export function drawWord(canvas: HTMLCanvasElement, box: WordBox): PlacedWord {
  const context = canvas.getContext("2d");
  if (!context) throw new Error("no 2d canvas");
  const { width, height, ratio, left, top, bottom, headroom } = box;
  canvas.width = Math.round(width * ratio);
  canvas.height = Math.round(height * ratio);
  const gate = { left: Infinity, right: 0 };

  /** Writes `text` from `x`, or only measures it, and returns where its ink ends. */
  const write = (text: string, size: number, x: number, baseline?: number): number => {
    context.font = `600 ${size}px ${FONT}`;
    let ink = x;
    let pen = x;
    let previous = "";
    for (const letter of text) {
      if (letter === "l") {
        const bar = ink + BAR.gap * size;
        ink = bar + BAR.width * size;
        if (baseline !== undefined) {
          context.fillStyle = "#0f0";
          context.fillRect(bar, baseline - BAR.height * size, BAR.width * size, BAR.height * size);
          gate.left = Math.min(gate.left, bar);
          gate.right = Math.max(gate.right, ink);
        }
      } else {
        const glyph = context.measureText(letter);
        if (previous === "") pen = x + glyph.actualBoundingBoxLeft;
        else if (previous === "l") pen = ink + 0.03 * size + glyph.actualBoundingBoxLeft;
        else pen += context.measureText(previous + letter).width - glyph.width + TRACKING * size;
        if (baseline !== undefined) {
          context.fillStyle = "#f00";
          context.fillText(letter, pen, baseline);
        }
        ink = pen + glyph.actualBoundingBoxRight;
      }
      previous = letter;
    }
    return ink;
  };
  const ems = (text: string): number => write(text, 200, 0) / 200;

  const room = bottom - top;
  const twoLines = width < 761 || room > width * 0.6;
  const size = twoLines
    ? Math.min((width - 2 * left - 44) / ems("Spill"), (room - 14) / (1.93 + headroom))
    : Math.min((width - 2 * left) / ems("Spillway"), (room - 8) / (1.1 + headroom));

  context.setTransform(ratio, 0, 0, ratio, 0, 0);
  context.globalCompositeOperation = "lighter";
  if (!twoLines) {
    const floor = bottom - 0.215 * size;
    write("Spillway", size, left, floor);
    return { size, floor, gate };
  }
  const floor = bottom - 1.18 * size;
  const lowerFloor = bottom - 0.2 * size;
  write("Spill", size, left, floor);
  write("way", size, left, lowerFloor);
  return { size, floor, lowerFloor, gate };
}
