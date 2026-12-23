/**
 * The programs that draw the liquid on the graphics card, in three passes:
 * each particle adds a soft dot to a field, the field is blurred, then every
 * pixel of the picture is coloured from both. The edge of the field is the
 * surface of the liquid, and the blurred field gives its thickness.
 */

const HEAD = "#version 300 es\nprecision highp float;\nprecision highp sampler2D;\n";

/** One dot per particle: its weight, then its speed and its colour times that weight. */
export const DOT_VERTEX = `${HEAD}
in vec2 position;
in vec3 carried;
uniform vec2 size;
uniform float radius, scale;
out vec3 value;
void main() {
  value = carried;
  gl_Position = vec4(position / size * 2. - 1., 0., 1.);
  gl_PointSize = 2. * radius * scale;
}`;

export const DOT_FRAGMENT = `${HEAD}
in vec3 value;
out vec4 color;
void main() {
  vec2 p = gl_PointCoord * 2. - 1.;
  float weight = 1. - dot(p, p);
  if (weight <= 0.) discard;
  weight = weight * weight * weight * .19;
  color = vec4(weight, weight * value);
}`;

/** Two triangles over the whole picture. */
export const FULL_VERTEX = `${HEAD}
in vec2 position;
out vec2 uv;
void main() {
  uv = position * .5 + .5;
  gl_Position = vec4(position, 0., 1.);
}`;

/** A Gaussian blur in one direction. */
export const BLUR_FRAGMENT = `${HEAD}
in vec2 uv;
uniform sampler2D field;
uniform vec2 direction;
out vec4 color;
void main() {
  color = texture(field, uv) * .2270;
  color += (texture(field, uv + direction * 1.385) + texture(field, uv - direction * 1.385)) * .3162;
  color += (texture(field, uv + direction * 3.231) + texture(field, uv - direction * 3.231)) * .0703;
}`;

export const PICTURE_FRAGMENT = `${HEAD}
out vec4 color;
uniform sampler2D field, blurred, word;
uniform vec2 size;
/* Device pixels per CSS pixel, how far the gate is up, seconds, dark theme (0 or 1), where the flood stands, thickness of the liquid. */
uniform float ratio, lift, time, dark, flood, unit;
/* The gate: left, right, top, bottom. */
uniform vec4 gate;
/* The floor, then the lip, the lower floor and the slab between the two (lower floor: 0 without one). */
uniform vec4 floors;

const vec3 CASH = vec3(.24, .863, .592);
const vec3 CASH_INK = vec3(.016, .075, .047);
/* The dark theme, except where the flood covered it. */
float night = 0.;

float softBox(vec2 p, vec2 center, vec2 half_) {
  vec2 d = (p - center) / half_;
  return smoothstep(1.2, .6, pow(pow(abs(d.x), 4.) + pow(abs(d.y), 4.), .25));
}

/* What the surface reflects: a plain studio with one lamp. */
vec3 studio(vec3 ray) {
  vec2 q = ray.xy / (1. + max(ray.z, -.6));
  float h = ray.y + .22;
  float sky = mix(mix(.70, 1., smoothstep(.0, .55, h)), mix(.22, .72, smoothstep(.0, .9, h)), night);
  float ground = mix(mix(.30, .86, smoothstep(.0, -.6, h)), mix(.05, .42, smoothstep(.0, -.6, h)), night);
  vec3 lamp = vec3(mix(.35, .75, night)) * softBox(q, vec2(-.14, .44), vec2(.42, .13));
  return vec3(mix(ground, sky, smoothstep(-.16, .10, h))) + lamp;
}

/* How thick the liquid is, rounded near its edge. */
float height(vec2 p) {
  float k = clamp((texture(blurred, p / size).r - .10) / .62, 0., 1.);
  return sqrt(1. - (1. - k) * (1. - k));
}

/* A slow net of light, as on the bottom of a pool. */
float net(vec2 p, float t) {
  vec2 q = p * .0125;
  q += .55 * vec2(sin(q.y * 1.7 + t * .55), cos(q.x * 1.5 - t * .47));
  q += .35 * vec2(sin(q.y * 3.1 - t * .8), cos(q.x * 2.7 + t * .7));
  float a = 1. - abs(sin(q.x * 2.1 + sin(q.y * 1.3)));
  float b = 1. - abs(sin(q.y * 2.3 + sin(q.x * 1.6 + 1.)));
  return pow(max(a, b) * .5 + .5 * a * b, 5.);
}

/* Fund shares: clear and grey, like glass. */
vec3 sharesColor(vec3 under, float deep, float light, vec3 ink, vec3 mirror, float edge) {
  vec3 day = mix(vec3(.885, .912, .905), vec3(.70, .752, .738), deep * deep) + light * .16;
  vec3 late = mix(vec3(.36, .415, .395), vec3(.17, .215, .20), deep) + light * .15;
  vec3 c = mix(day, late, night);
  c = mix(c, mix(ink, c, .10), under * .95);
  return mix(c, mirror * vec3(.965, .985, .98), clamp(.20 * (1. - under.g * .7) + 1.35 * edge, 0., 1.));
}

/* Cash: green. */
vec3 cashColor(float under, float deep, float light, vec3 normal, vec3 ray, float edge) {
  float lit = dot(normal, normalize(vec3(-.34, .80, .50))) - .5;
  vec3 c = mix(vec3(.33, .915, .66), vec3(.105, .745, .49), deep * deep) * (1. + .22 * lit) + light * vec3(.17, .11, .15);
  c = mix(c, mix(vec3(.0, .20, .135), CASH_INK, .35), under * .95);
  float lamp = softBox(ray.xy / (1. + max(ray.z, -.6)), vec2(-.14, .44), vec2(.40, .12));
  c = mix(c, vec3(.90, 1., .95), clamp(lamp * .7, 0., 1.));
  c += vec3(.08, .10, .09) * edge;
  return c * (1. - .28 * edge * smoothstep(.1, -.7, normal.y));
}

void main() {
  vec2 p = vec2(gl_FragCoord.x, size.y * ratio - gl_FragCoord.y) / ratio;
  bool two = floors.z > 0.;
  vec3 paper = mix(vec3(1.), vec3(.0275, .043, .035), dark);
  vec3 text = mix(vec3(.027, .063, .047), vec3(.961, .976, .969), dark);
  float letters = texture(word, p / size).r;
  float bars = texture(word, (p + vec2(0., lift)) / size).g;

  /* The flood of a confirmed payment, with its waves. */
  float crest = flood + sin(p.x * .010 + time * 2.4) * 9. + sin(p.x * .023 - time * 3.3) * 5.;
  float flooded = smoothstep(-.7, .7, p.y - crest);
  night = dark * (1. - flooded);
  vec3 ink = mix(text, CASH_INK, flooded);
  vec3 base = mix(mix(paper, CASH, flooded), ink, letters);
  base += (1. - letters) * flooded * net(p * .62, time * .8) * vec3(.10, .045, .075);
  base += (1. - letters) * flooded * smoothstep(16., 0., p.y - crest) * vec3(.21, .07, .154);

  /* No liquid under a floor or inside the gate. */
  float inside = 1. - step(floors.x, p.y);
  if (two) {
    float slab = step(floors.x, p.y) * (1. - step(floors.x + floors.w, p.y));
    inside = (p.x < floors.y ? 1. - slab : 1.) * (1. - step(floors.z, p.y));
  }
  if (p.x > gate.x && p.x < gate.y && p.y < gate.w && p.y > gate.z) inside = 0.;

  float dots = texture(field, p / size).r;
  float soft = max(fwidth(dots) * .9, .006);
  float liquid = smoothstep(.17 - soft, .17 + soft, dots) * inside;
  color = vec4(base, 1.);
  if (liquid > .002) {
    vec4 body = texture(blurred, p / size);
    float cash = clamp(body.a / max(body.r, .01), 0., 1.);
    float speed = length(body.yz / max(body.r, .01));
    vec2 slope = vec2(height(p + vec2(3., 0.)) - height(p - vec2(3., 0.)), height(p + vec2(0., 3.)) - height(p - vec2(0., 3.))) * 3.4;
    /* Small waves, stronger where it flows. */
    vec2 w = p * .021;
    slope += (.055 + .16 * smoothstep(40., 900., speed)) * vec2(
      sin(w.x * 1.1 + w.y * 1.7 + time * 1.25) + .6 * sin(w.y * 3.1 - time * 1.9 + w.x),
      cos(w.x * 1.6 - w.y * 1.2 - time * 1.05) + .6 * sin(w.x * 2.7 + time * 1.6));
    vec3 normal = normalize(vec3(-slope.x, slope.y, 1.));

    /* The word behind, bent a little differently for each colour, like behind a prism. */
    vec2 bend = vec2(normal.x, -normal.y) * 30.;
    vec3 under = vec3(texture(word, (p - bend * .91) / size).r, texture(word, (p - bend) / size).r, texture(word, (p - bend * 1.09) / size).r);
    /* Warm or blue fringes only: a green one would look like money that arrived. */
    under.g = clamp(under.g, min(under.r, under.b), max(under.r, under.b));

    float deep = clamp(1. - (floors.x - p.y) / unit, 0., 1.);
    if (two) {
      /* Past the lip the colour changes slowly on the way down, without a line. */
      float below = p.x > floors.y ? smoothstep(floors.x - .2 * unit, floors.x + .9 * unit, p.y) : step(floors.x + floors.w, p.y);
      deep = mix(deep, clamp(1. - (floors.z - p.y) / unit, 0., 1.), below);
    }
    float light = net(p - bend * 2., time);
    vec3 ray = vec3(2. * normal.z * normal.xy, 2. * normal.z * normal.z - 1.);
    vec3 mirror = studio(ray);
    float edge = pow(1. - normal.z, 1.35);
    vec3 c = mix(sharesColor(under, deep, light, ink, mirror, edge), cashColor(under.g, deep, light, normal, ray, edge), smoothstep(.12, .88, cash));
    c = mix(c, vec3(1.), .30 * smoothstep(500., 1500., speed) * (1. - under.g));
    color.rgb = mix(base, c, liquid);
  }

  /* The floors and the gate are drawn over the liquid. */
  float line = step(abs(p.y - floors.x - 1.5), 1.5);
  if (two) line = max(line * step(p.x, floors.y), step(abs(p.y - floors.z - 1.5), 1.5));
  color.rgb = mix(mix(color.rgb, ink, line), ink, bars);
}`;
