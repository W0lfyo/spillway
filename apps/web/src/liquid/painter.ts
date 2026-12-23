/** Puts the word and the liquid on a canvas: with the graphics card, or as a still picture without one. */
import type { Basin, Fluid } from "./fluid.ts";
import { BLUR_FRAGMENT, DOT_FRAGMENT, DOT_VERTEX, FULL_VERTEX, PICTURE_FRAGMENT } from "./shaders.ts";

/** Everything a frame needs besides the particles, in CSS pixels. */
export interface Frame {
  width: number;
  height: number;
  /** Device pixels per CSS pixel. */
  ratio: number;
  /** Thickness over which the liquid gets darker. */
  unit: number;
  /** How far the gate is up. */
  lift: number;
  time: number;
  dark: boolean;
  /** Height of the surface of the flood: below the picture, there is none. */
  flood: number;
}

export interface Painter {
  /** Whether it can only show the word, without the liquid. */
  still: boolean;
  /** Takes the picture of the word: its letters in red, its gate in green. */
  setWord: (word: HTMLCanvasElement) => void;
  draw: (fluid: Fluid, frame: Frame) => void;
}

const PAPER = { light: "#ffffff", dark: "#070b09", cash: "#3ddc97" };
const INK = { light: "#07100c", dark: "#f5f9f7" };

/** Numbers per particle on the graphics card: position, speed, colour. */
const STRIDE = 5;

interface Program {
  program: WebGLProgram;
  uniform: (name: string) => WebGLUniformLocation | null;
}

interface Target {
  texture: WebGLTexture;
  buffer: WebGLFramebuffer;
  width: number;
  height: number;
}

function compile(gl: WebGL2RenderingContext, vertex: string, fragment: string): Program {
  const program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const) {
    const shader = gl.createShader(type);
    if (!shader) throw new Error("no shader");
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.bindAttribLocation(program, 0, "position");
  gl.bindAttribLocation(program, 1, "carried");
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) ?? "shaders do not link");
  const known = new Map<string, WebGLUniformLocation | null>();
  const uniform = (name: string): WebGLUniformLocation | null => {
    let location = known.get(name);
    if (location === undefined) known.set(name, (location = gl.getUniformLocation(program, name)));
    return location;
  };
  return { program, uniform };
}

/** The painter with the liquid, or undefined without a graphics card that can draw it fast. */
export function liquidPainter(canvas: HTMLCanvasElement, capacity: number): Painter | undefined {
  const gl = canvas.getContext("webgl2", { alpha: false, antialias: false, failIfMajorPerformanceCaveat: true });
  if (!gl || !(gl.getExtension("EXT_color_buffer_float") ?? gl.getExtension("EXT_color_buffer_half_float"))) return undefined;
  try {
    return webglPainter(canvas, gl, capacity);
  } catch {
    return undefined;
  }
}

function webglPainter(canvas: HTMLCanvasElement, gl: WebGL2RenderingContext, capacity: number): Painter {
  const dots = compile(gl, DOT_VERTEX, DOT_FRAGMENT);
  const blur = compile(gl, FULL_VERTEX, BLUR_FRAGMENT);
  const picture = compile(gl, FULL_VERTEX, PICTURE_FRAGMENT);

  const corners = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, corners);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  // A particle near a floor or the gate is drawn twice more, as its mirror images.
  const data = new Float32Array(STRIDE * capacity * 3);
  const points = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, points);
  gl.bufferData(gl.ARRAY_BUFFER, data.byteLength, gl.DYNAMIC_DRAW);

  const smooth = (): void => {
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  };
  const createTarget = (): Target => ({ texture: gl.createTexture(), buffer: gl.createFramebuffer(), width: 0, height: 0 });
  const resize = (target: Target, width: number, height: number): void => {
    if (target.width === width && target.height === height) return;
    target.width = width;
    target.height = height;
    gl.bindTexture(gl.TEXTURE_2D, target.texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, width, height, 0, gl.RGBA, gl.HALF_FLOAT, null);
    smooth();
    gl.bindFramebuffer(gl.FRAMEBUFFER, target.buffer);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, target.texture, 0);
  };
  const drawInto = (target: Target): void => {
    gl.bindFramebuffer(gl.FRAMEBUFFER, target.buffer);
    gl.viewport(0, 0, target.width, target.height);
  };
  const fill = (): void => {
    gl.bindBuffer(gl.ARRAY_BUFFER, corners);
    gl.enableVertexAttribArray(0);
    gl.disableVertexAttribArray(1);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  };

  const field = createTarget();
  const halfway = createTarget();
  const blurred = createTarget();
  const word = gl.createTexture();

  /** Packs the particles in view. The floors and the gate mirror what is near them, so the surface meets them cleanly. */
  const pack = (fluid: Fluid, width: number, radius: number): number => {
    const { floor, lower, gate } = fluid.basin;
    let used = 0;
    const put = (x: number, y: number, i: number): void => {
      data[used++] = x;
      data[used++] = y;
      data[used++] = fluid.u[i] ?? 0;
      data[used++] = fluid.v[i] ?? 0;
      data[used++] = fluid.tint[i] ?? 0;
    };
    for (let i = 0; i < fluid.count; i++) {
      const x = fluid.x[i] ?? 0;
      const y = fluid.y[i] ?? 0;
      if (x < -radius || x > width + radius || y < -radius) continue;
      put(x, y, i);
      const ground = lower && (x > lower.lip || y > floor) ? lower.floor : floor;
      if (ground - y < radius) put(x, 2 * ground - y, i);
      if (y >= gate.bottom || y <= gate.top) continue;
      if (x <= gate.left && gate.left - x < radius) put(2 * gate.left - x, y, i);
      else if (x >= gate.right && x - gate.right < radius) put(2 * gate.right - x, y, i);
    }
    return used;
  };

  return {
    still: false,
    setWord(source) {
      gl.bindTexture(gl.TEXTURE_2D, word);
      // Without this the soft edges of the letters would come out hard.
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
      smooth();
    },
    draw(fluid, { width, height, ratio, unit, lift, time, dark, flood }) {
      const pixels = [Math.round(width * ratio), Math.round(height * ratio)] as const;
      if (canvas.width !== pixels[0]) canvas.width = pixels[0];
      if (canvas.height !== pixels[1]) canvas.height = pixels[1];
      resize(field, Math.ceil(width / 2), Math.ceil(height / 2));
      resize(halfway, Math.ceil(width / 4), Math.ceil(height / 4));
      resize(blurred, Math.ceil(width / 4), Math.ceil(height / 4));

      const radius = fluid.cell * 1.3;
      const used = pack(fluid, width, radius);
      drawInto(field);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);
      gl.useProgram(dots.program);
      gl.uniform2f(dots.uniform("size"), width, height);
      gl.uniform1f(dots.uniform("radius"), radius);
      gl.uniform1f(dots.uniform("scale"), 0.5);
      gl.bindBuffer(gl.ARRAY_BUFFER, points);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, data, 0, used);
      gl.enableVertexAttribArray(0);
      gl.enableVertexAttribArray(1);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, STRIDE * 4, 0);
      gl.vertexAttribPointer(1, 3, gl.FLOAT, false, STRIDE * 4, 8);
      gl.drawArrays(gl.POINTS, 0, used / STRIDE);
      gl.disable(gl.BLEND);

      gl.useProgram(blur.program);
      gl.activeTexture(gl.TEXTURE0);
      gl.uniform1i(blur.uniform("field"), 0);
      const reach = Math.max(1, fluid.cell / 11);
      drawInto(halfway);
      gl.bindTexture(gl.TEXTURE_2D, field.texture);
      gl.uniform2f(blur.uniform("direction"), reach / halfway.width, 0);
      fill();
      drawInto(blurred);
      gl.bindTexture(gl.TEXTURE_2D, halfway.texture);
      gl.uniform2f(blur.uniform("direction"), 0, reach / halfway.height);
      fill();

      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.useProgram(picture.program);
      [field.texture, blurred.texture, word].forEach((texture, unitIndex) => {
        gl.activeTexture(gl.TEXTURE0 + unitIndex);
        gl.bindTexture(gl.TEXTURE_2D, texture);
      });
      gl.activeTexture(gl.TEXTURE0);
      const { uniform } = picture;
      gl.uniform1i(uniform("field"), 0);
      gl.uniform1i(uniform("blurred"), 1);
      gl.uniform1i(uniform("word"), 2);
      gl.uniform2f(uniform("size"), width, height);
      gl.uniform1f(uniform("ratio"), ratio);
      gl.uniform1f(uniform("lift"), lift);
      gl.uniform1f(uniform("time"), time);
      gl.uniform1f(uniform("dark"), dark ? 1 : 0);
      gl.uniform1f(uniform("flood"), flood);
      gl.uniform1f(uniform("unit"), unit);
      const { gate, floor, lower } = fluid.basin;
      gl.uniform4f(uniform("gate"), gate.left, gate.right, gate.top, gate.bottom);
      gl.uniform4f(uniform("floors"), floor, lower?.lip ?? 0, lower?.floor ?? 0, fluid.cell * 2.4);
      fill();
    },
  };
}

/** The word alone, for a browser without a fast graphics card: same place, same gate, same meaning. */
export function stillPainter(canvas: HTMLCanvasElement): Painter {
  let word: HTMLCanvasElement | undefined;
  const shape = document.createElement("canvas");
  return {
    still: true,
    setWord(source) {
      word = source;
    },
    draw({ basin }: { basin: Basin }, { width, height, ratio, lift, dark, flood }) {
      const target = canvas.getContext("2d");
      const mask = shape.getContext("2d");
      if (!word || !target || !mask) return;
      const { gate, floor, lower } = basin;
      canvas.width = shape.width = Math.round(width * ratio);
      canvas.height = shape.height = Math.round(height * ratio);
      const [left, across, ground, line] = [(gate.left - 2) * ratio, (gate.right - gate.left + 4) * ratio, (floor + 1) * ratio, 3 * ratio];
      mask.drawImage(word, 0, 0);
      mask.clearRect(left, 0, across, ground);
      mask.drawImage(word, left, 0, across, ground, left, -lift * ratio, across, ground);
      mask.fillRect(0, floor * ratio, (lower?.lip ?? width) * ratio, line);
      if (lower) mask.fillRect(0, lower.floor * ratio, canvas.width, line);

      const paid = flood < 0;
      const theme = dark && !paid ? "dark" : "light";
      target.fillStyle = INK[theme];
      target.fillRect(0, 0, canvas.width, canvas.height);
      target.globalCompositeOperation = "destination-in";
      target.drawImage(shape, 0, 0);
      target.globalCompositeOperation = "destination-over";
      target.fillStyle = paid ? PAPER.cash : PAPER[theme];
      target.fillRect(0, 0, canvas.width, canvas.height);
      target.globalCompositeOperation = "source-over";
    },
  };
}
