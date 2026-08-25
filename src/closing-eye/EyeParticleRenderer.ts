import type { DissolveDesign } from "../flow/dissolveDesign";

export type EyeParticleInput = {
  x: number;
  y: number;
  length: number;
  size: number;
  alpha: number;
  phase: number;
  layer: "lid" | "sclera" | "iris" | "galaxy";
  shape: "point" | "streak";
  closeX?: number;
  closeY?: number;
  latentX?: number;
  latentY?: number;
  revealAt?: number;
  sinPhase?: number;
  cosPhase?: number;
  sinAngle?: number;
  cosAngle?: number;
  closeSinAngle?: number;
  closeCosAngle?: number;
  blinkDelay?: number;
  blinkFlex?: number;
  blinkCurl?: number;
  flowStrength?: number;
  flowGain?: number;
  sinFlowPhase?: number;
  cosFlowPhase?: number;
  colorIndex?: number;
};

export type GlobeParticleInput = {
  size: number;
  alpha: number;
  phase: number;
  sinLat?: number;
  cosLat?: number;
  sinLon?: number;
  cosLon?: number;
  sinPhase?: number;
  cosPhase?: number;
  colorIndex?: number;
  kindGain?: number;
};

export type RenderEyeGeometry = {
  outer: { x: number; y: number };
  inner: { x: number; y: number };
  upperC1: { x: number; y: number };
  upperC2: { x: number; y: number };
  lowerC1: { x: number; y: number };
  lowerC2: { x: number; y: number };
};

export type EyeRenderFrame = {
  width: number;
  height: number;
  centerX: number;
  centerY: number;
  eyeW: number;
  eyeH: number;
  irisR: number;
  eye: RenderEyeGeometry;
  time: number;
  entranceProgress: number;
  exitProgress: number;
  introSettled: boolean;
  interiorReveal: number;
  earthReveal: number;
  /** Solid optical veil that keeps the iris centre reading as a pupil. */
  pupilOpacity: number;
  /** Where the pupil's radial edge begins to feather, in normalised radius. */
  pupilSoftStart: number;
  /** A slight expansion lets the pupil become background instead of shrinking. */
  pupilScale: number;
  blinkClosure: number;
  lidScale: number;
  irisScale: number;
  pointerX: number;
  pointerY: number;
  brightness: number;
  muscleFlow: number;
  flowSpeed: number;
  flowReverse: number;
  irisGlow: number;
  earth: number;
  globeSpeed: number;
  earthX: number;
  earthY: number;
  earthScale: number;
  earthLift: number;
  earthGrain: number;
  particleScale: number;
  dissolveDesign: DissolveDesign;
};

type ParticleGroup = {
  vao: WebGLVertexArrayObject;
  buffer: WebGLBuffer;
  count: number;
};

type ProgramUniforms = Record<string, WebGLUniformLocation | null>;

const PARTICLE_COLORS = [
  [240 / 255, 238 / 255, 233 / 255],
  [217 / 255, 119 / 255, 87 / 255],
  [167 / 255, 139 / 255, 1],
  [83 / 255, 168 / 255, 1],
  [69 / 255, 92 / 255, 1],
  [207 / 255, 84 / 255, 1],
] as const;

const GLOBE_COLORS = [
  [240 / 255, 238 / 255, 233 / 255],
  [83 / 255, 168 / 255, 1],
  [167 / 255, 139 / 255, 1],
  [69 / 255, 92 / 255, 1],
  [217 / 255, 119 / 255, 87 / 255],
] as const;

// The Earth is a reflection on the corneal surface, not part of the iris.
// Keep its pointer parallax restrained while the pupil tracks more clearly.
const EARTH_GAZE_PARALLAX = 0.14;

const QUAD_VERTICES = new Float32Array([
  -0.5, -0.5,
  0.5, -0.5,
  -0.5, 0.5,
  -0.5, 0.5,
  0.5, -0.5,
  0.5, 0.5,
]);

const PARTICLE_STRIDE = 28;
const GLOBE_STRIDE = 12;
const APERTURE_SAMPLES = 64;

function dissolveDesignIndex(design: DissolveDesign): number {
  switch (design) {
    case "baseline": return 0;
    case "unweave": return 1;
    case "solar-wind": return 2;
    case "afterimage": return 3;
    default: return 4;
  }
}

const PARTICLE_VERTEX = `#version 300 es
precision highp float;

layout(location = 0) in vec2 a_corner;
layout(location = 1) in vec2 a_openPosition;
layout(location = 2) in vec2 a_closePosition;
layout(location = 3) in vec2 a_latentPosition;
layout(location = 4) in vec2 a_openDirection;
layout(location = 5) in vec2 a_closeDirection;
layout(location = 6) in vec4 a_metrics;
layout(location = 7) in vec3 a_phase;
layout(location = 8) in vec3 a_color;
layout(location = 9) in float a_revealAt;
layout(location = 10) in vec3 a_blink;
layout(location = 11) in vec4 a_flow;

uniform vec2 u_resolution;
uniform vec2 u_center;
uniform vec2 u_pointer;
uniform float u_irisR;
uniform float u_lidScale;
uniform float u_irisScale;
uniform float u_blinkClosure;
uniform float u_entranceProgress;
uniform float u_exitProgress;
uniform float u_introSettled;
uniform float u_interiorReveal;
uniform float u_brightness;
uniform float u_irisGlow;
uniform float u_shape;
uniform vec4 u_drift;
uniform vec2 u_twinkle;
uniform vec2 u_flowSinCos;
uniform float u_flowAmount;
uniform float u_flowReverse;
uniform float u_particleScale;
uniform float u_dissolveDesign;

out vec2 v_local;
out vec2 v_shape;
out vec3 v_color;
out float v_alpha;

float smootherStep(float value) {
  float t = clamp(value, 0.0, 1.0);
  return t * t * t * (t * (t * 6.0 - 15.0) + 10.0);
}

void main() {
  float lengthValue = a_metrics.x;
  float sizeValue = a_metrics.y;
  float baseAlpha = a_metrics.z;
  float layer = a_metrics.w;
  bool lid = layer < 0.5;
  bool iris = layer > 1.5;
  float progress = u_introSettled > 0.5 ? 1.0 : clamp(u_entranceProgress, 0.0, 1.0);
  float observationFocus = smootherStep((progress - 0.08) / 0.20);
  float formation;
  vec2 basePosition;
  vec2 direction;
  float articulatedBlink = u_blinkClosure;

  vec2 latentVector = a_latentPosition - u_center;
  vec2 focusedPosition = u_center + latentVector * mix(1.0, 0.73, observationFocus);
  vec2 focusedVector = focusedPosition - u_center;
  float focusedRadius = max(0.001, length(focusedVector));
  float pupilGuard = max(0.0, u_irisR * 0.62 - focusedRadius);
  focusedPosition += focusedVector / focusedRadius * pupilGuard * observationFocus * 0.58;

  if (lid) {
    formation = smootherStep((progress - a_revealAt) / 0.19);
    articulatedBlink = smootherStep((u_blinkClosure - a_blink.x) / max(0.001, 1.0 - a_blink.x));
    vec2 articulated = mix(a_openPosition, a_closePosition, articulatedBlink);
    direction = normalize(mix(a_openDirection, a_closeDirection, articulatedBlink));
    float muscleRoll = sin(articulatedBlink * 3.14159265);
    vec2 outwardNormal = vec2(direction.y, -direction.x);
    articulated += outwardNormal * a_blink.y * muscleRoll + direction * a_blink.z * muscleRoll;
    basePosition = mix(focusedPosition, articulated, formation);
  } else {
    float layerStart = layer < 1.5 ? 0.56 : layer < 2.5 ? 0.38 : 0.43;
    float particleDelay = a_phase.z * (layer < 1.5 ? 0.055 : 0.075);
    float layerDuration = layer < 1.5 ? 0.22 : 0.24;
    formation = smootherStep((progress - layerStart - particleDelay) / layerDuration);
    basePosition = mix(focusedPosition, a_openPosition, formation);
    direction = a_openDirection;
  }

  // Material studio: the blink stays constant while the release topology,
  // optical migration and particle morphology can be compared in isolation.
  float exitPhase = a_phase.z;
  float mode = u_dissolveDesign;
  bool baselineMode = mode < 0.5;
  bool unweaveMode = mode > 0.5 && mode < 1.5;
  bool solarMode = mode > 1.5 && mode < 2.5;
  bool afterimageMode = mode > 2.5 && mode < 3.5;
  bool livingMode = mode > 3.5;
  float coherentPhase = a_phase.z;
  float exitMoveStart = 0.0;
  float exitMove = 0.0;
  float exitVisibility = 1.0;
  float energyBloom = 0.0;
  float energyCarrier = smootherStep((baseAlpha - 0.50) / 0.40)
    * smootherStep((a_phase.z - 0.42) / 0.48);

  // The entire 03 -> 04 entrance and living gaze use exitProgress = 0.
  // This uniform-coherent branch avoids evaluating every dissolve topology
  // six times per particle quad when its mathematical contribution is zero.
  if (u_exitProgress > 0.0001) {
  float structuralAngle = lid
    ? atan(a_flow.x, a_flow.y)
    : atan(a_openPosition.y - u_center.y, a_openPosition.x - u_center.x);
  float structuralPhase = fract(structuralAngle / 6.2831853 + 1.0);
  coherentPhase = mix(structuralPhase, exitPhase, lid ? 0.12 : 0.28);
  float anatomyOrder = lid
    ? (a_revealAt - 0.23) * 1.45 + a_blink.x * 0.52
    : layer < 1.5 ? 0.34 + coherentPhase * 0.16
    : layer < 2.5 ? coherentPhase * 0.18
    : 0.08 + coherentPhase * 0.12;
  float startBase = baselineMode ? (lid ? 0.28 : 0.10)
    : lid ? 0.245
    : layer > 2.5 ? 0.055
    : layer > 1.5 ? 0.075
    : 0.13;
  float startSpread = baselineMode
    ? exitPhase * (lid ? 0.12 : 0.08)
    : afterimageMode
      ? anatomyOrder * 0.20 + exitPhase * 0.04
      : anatomyOrder * 0.24 + exitPhase * 0.035;
  exitMoveStart = startBase + startSpread;
  exitMove = smootherStep((u_exitProgress - exitMoveStart) / max(0.001, 0.94 - exitMoveStart));
  vec2 tissueTangent = lid
    ? direction
    : normalize(direction * 0.28 + vec2(-direction.y, direction.x) * 0.96);
  vec2 tissueNormal = vec2(direction.y, -direction.x);
  float filamentSign = sin(coherentPhase * 6.2831853) > 0.0 ? 1.0 : -1.0;
  vec2 unweaveSweep = tissueTangent * u_irisR * (0.72 + coherentPhase * 1.62)
    + tissueNormal * u_irisR * filamentSign * (0.12 + a_phase.y * 0.18);
  vec2 windDirection = normalize(vec2(1.0, -0.28));
  vec2 windNormal = vec2(-windDirection.y, windDirection.x);
  float windBand = sin(coherentPhase * 18.8496 + a_phase.x * 0.62);
  vec2 solarSweep = windDirection * u_irisR * (1.75 + coherentPhase * 2.65)
    + windNormal * u_irisR * (windBand * 0.62 + a_phase.y * 0.22);
  vec2 baselineSweep = vec2(
    (exitPhase - 0.38) * u_irisR * 1.75 + a_phase.y * u_irisR * 0.38,
    (a_phase.x * 0.72 - 0.15 - (exitPhase - 0.5) * 0.22) * u_irisR
  );
  float windTakeover = smootherStep((u_exitProgress - 0.48) / 0.28);
  vec2 livingSweep = mix(unweaveSweep, solarSweep, windTakeover);
  vec2 designedSweep = baselineMode ? baselineSweep
    : unweaveMode ? unweaveSweep
    : solarMode ? solarSweep
    : afterimageMode ? mix(unweaveSweep * 0.48, solarSweep * 0.62, windTakeover)
    : livingSweep;
  float latentMemory = baselineMode ? 1.0
    : unweaveMode ? 0.18
    : solarMode ? 0.32
    : afterimageMode ? 0.24
    : 0.25;
  vec2 releaseAnchor = mix(a_openPosition, a_latentPosition, latentMemory);
  vec2 exitTarget = releaseAnchor + designedSweep;
  vec2 exitVector = exitTarget - basePosition;
  vec2 exitDirection = exitVector / max(0.001, length(exitVector));
  vec2 blendedDirection = mix(direction, exitDirection, exitMove * 0.78);
  direction = blendedDirection / max(0.001, length(blendedDirection));
  basePosition = mix(basePosition, exitTarget, exitMove);
  float exitFadeStart = baselineMode
    ? (lid ? 0.36 : 0.08) + exitPhase * (lid ? 0.12 : 0.06)
    : afterimageMode
      ? (lid ? 0.53 : 0.19) + anatomyOrder * 0.16
      : (lid ? 0.46 : 0.15) + anatomyOrder * 0.20;
  exitVisibility = 1.0 - smootherStep(
    (u_exitProgress - exitFadeStart) / max(0.001, 1.0 - exitFadeStart)
  );
  energyBloom = baselineMode ? 0.0
    : sin(smootherStep((u_exitProgress - exitMoveStart) / 0.16) * 3.14159265)
      * (afterimageMode ? 0.10 : 0.16) * mix(0.18, 1.0, energyCarrier);
  }

  float latentAmount = 1.0 - formation;
  vec2 latentOrbit = vec2(
    u_drift.x * a_phase.y + u_drift.y * a_phase.x,
    u_drift.w * a_phase.y - u_drift.z * a_phase.x
  );
  basePosition += latentOrbit * latentAmount * mix(7.5, 2.2, observationFocus);

  float scaleValue = iris ? u_irisScale : u_lidScale;
  float parallax = iris ? 1.0 : 0.22;
  float parallaxDamping = 1.0 - u_blinkClosure * 0.78;
  float eyeRoll = iris ? -u_irisR * 0.075 * u_blinkClosure : 0.0;
  float driftX = u_drift.x * a_phase.y + u_drift.y * a_phase.x;
  float driftY = u_drift.w * a_phase.y - u_drift.z * a_phase.x;
  float twinkleWave = u_twinkle.x * a_phase.y + u_twinkle.y * a_phase.x;
  vec2 position = vec2(
    u_center.x + (basePosition.x - u_center.x) * scaleValue + u_pointer.x * parallax * parallaxDamping + driftX * 0.7,
    u_center.y + (basePosition.y - u_center.y) * scaleValue + u_pointer.y * parallax * parallaxDamping + eyeRoll + driftY * 0.5
  );
  float forwardFlow = u_flowSinCos.x * a_flow.y - u_flowSinCos.y * a_flow.x;
  float reverseFlow = u_flowSinCos.x * a_flow.y + u_flowSinCos.y * a_flow.x;
  float flowWave = mix(forwardFlow, reverseFlow, u_flowReverse);
  float flowPulse = smootherStep((0.5 + flowWave * 0.5 - 0.28) / 0.72);
  if (lid) {
    float flowMotion = a_flow.z * u_flowAmount * (1.0 - articulatedBlink * 0.34);
    vec2 flowNormal = vec2(direction.y, -direction.x);
    position += direction * flowWave * flowMotion + flowNormal * (flowPulse - 0.46) * flowMotion * 0.24;
  }

  // Keep stellar life without letting thousands of independent points read
  // as display flicker. The slower, global ocular breath remains dominant.
  float twinkle = 0.94 + twinkleWave * 0.06;
  float layerGain = iris ? u_irisGlow : lid ? 1.18 : 1.0;
  // Do not expose the complete latent lid reservoir before formation. Even a
  // five-percent floor traced the whole closed aperture and read as a false
  // ellipse. Each filament now earns its visibility as it resolves.
  float lidMaterialReveal = smootherStep(formation / 0.82);
  float revealGain = lid ? lidMaterialReveal : formation * u_interiorReveal;
  float blinkTension = lid ? 1.0 + articulatedBlink * 0.16 : 1.0;
  float flowLift = lid ? 1.0 + flowPulse * a_flow.w * u_flowAmount * (0.72 + articulatedBlink * 0.28) : 1.0;
  float opticalGain = 1.0 + (1.0 - u_particleScale) * 0.42;
  v_alpha = min(1.0, baseAlpha * u_brightness * layerGain * twinkle * revealGain * blinkTension * flowLift * opticalGain) * exitVisibility * (1.0 + energyBloom * 0.42);
  vec3 warmMemory = vec3(217.0, 119.0, 87.0) / 255.0;
  vec3 coolMemory = vec3(112.0, 137.0, 255.0) / 255.0;
  v_color = a_color;
  if (u_exitProgress > 0.0001) {
    float chromaTravel = smootherStep((u_exitProgress - exitMoveStart) / max(0.001, 0.86 - exitMoveStart));
    vec3 migrationColor = mix(warmMemory, coolMemory, smootherStep((coherentPhase - 0.20) / 0.68));
    float colorAmount = baselineMode ? 0.0 : chromaTravel * (
      afterimageMode ? 0.44 : livingMode ? 0.34 : solarMode ? 0.28 : 0.22
    );
    v_color = mix(a_color, migrationColor, colorAmount);
  }

  // Uniform geometric shrinking exposes the sampling lattice on a compact
  // display. Keep a deterministic minority of bright grains near full size,
  // while shortening ordinary streaks so the field stays stellar, not woven.
  float sparkle = smootherStep((baseAlpha - 0.48) / 0.42) * smootherStep((a_phase.z - 0.70) / 0.28);
  float materialSparkle = max(sparkle, energyCarrier * (baselineMode ? 0.0 : 0.82));
  float pointScale = mix(u_particleScale, 1.0, materialSparkle);
  float streakWidthScale = mix(u_particleScale, 1.0, sparkle * 0.72);
  float baseLengthScale = u_particleScale - (1.0 - u_particleScale) * 0.12;
  float brightLengthScale = min(1.0, u_particleScale + 0.08);
  float streakLengthScale = mix(baseLengthScale, brightLengthScale, sparkle);
  vec2 offset;
  if (u_shape < 0.5) {
    float radius = max(0.26 * pointScale, sizeValue * 0.53 * pointScale) * (1.0 + energyBloom - exitMove * (baselineMode ? 0.18 : 0.46));
    offset = a_corner * radius * 2.0;
    v_local = a_corner * 2.0;
    v_shape = vec2(0.0);
  } else {
    float filamentStretch = baselineMode ? 0.55 : unweaveMode ? 1.55 : solarMode ? 1.18 : afterimageMode ? 0.94 : 1.72;
    float renderedLength = lengthValue * (layer > 1.5 && layer < 2.5 ? 1.0 + u_irisGlow * 0.08 : 1.0) * (0.68 + formation * 0.32) * streakLengthScale * (1.0 + exitMove * filamentStretch);
    float materialWidth = baselineMode ? 1.0 : mix(0.82, 1.0, energyCarrier);
    float renderedWidth = max(0.34 * streakWidthScale, sizeValue * 0.66 * streakWidthScale) * materialWidth;
    vec2 normal = vec2(-direction.y, direction.x);
    float totalLength = renderedLength + renderedWidth;
    offset = direction * a_corner.x * totalLength + normal * a_corner.y * renderedWidth;
    v_local = vec2(a_corner.x * totalLength, a_corner.y * renderedWidth);
    v_shape = vec2(renderedLength, renderedWidth);
  }

  vec2 pixelPosition = position + offset;
  vec2 clipPosition = vec2(
    pixelPosition.x / u_resolution.x * 2.0 - 1.0,
    1.0 - pixelPosition.y / u_resolution.y * 2.0
  );
  gl_Position = vec4(clipPosition, 0.0, 1.0);
}
`;

const PARTICLE_FRAGMENT = `#version 300 es
precision highp float;

uniform float u_shape;
in vec2 v_local;
in vec2 v_shape;
in vec3 v_color;
in float v_alpha;
out vec4 outColor;

void main() {
  if (v_alpha <= 0.001) discard;
  float distanceToEdge;
  float antialias;
  if (u_shape < 0.5) {
    distanceToEdge = length(v_local) - 1.0;
    antialias = max(fwidth(distanceToEdge), 0.045);
  } else {
    float radius = max(0.21, v_shape.y * 0.5);
    float halfSegment = max(0.0, v_shape.x * 0.5);
    vec2 capsule = vec2(max(abs(v_local.x) - halfSegment, 0.0), v_local.y);
    distanceToEdge = length(capsule) - radius;
    antialias = max(fwidth(distanceToEdge), 0.34);
  }
  float coverage = 1.0 - smoothstep(-antialias, antialias, distanceToEdge);
  if (coverage <= 0.002) discard;
  outColor = vec4(v_color, v_alpha * coverage);
}
`;

const APERTURE_VERTEX = `#version 300 es
precision highp float;
layout(location = 0) in vec2 a_position;
uniform vec2 u_resolution;
void main() {
  gl_Position = vec4(
    a_position.x / u_resolution.x * 2.0 - 1.0,
    1.0 - a_position.y / u_resolution.y * 2.0,
    0.0,
    1.0
  );
}
`;

const APERTURE_FRAGMENT = `#version 300 es
precision highp float;
out vec4 outColor;
void main() { outColor = vec4(1.0); }
`;

const RADIAL_VERTEX = `#version 300 es
precision highp float;
layout(location = 0) in vec2 a_corner;
uniform vec2 u_resolution;
uniform vec2 u_center;
uniform vec2 u_radius;
out vec2 v_local;
void main() {
  vec2 pixelPosition = u_center + a_corner * u_radius * 2.0;
  gl_Position = vec4(
    pixelPosition.x / u_resolution.x * 2.0 - 1.0,
    1.0 - pixelPosition.y / u_resolution.y * 2.0,
    0.0,
    1.0
  );
  v_local = a_corner * 2.0;
}
`;

const RADIAL_FRAGMENT = `#version 300 es
precision highp float;
uniform vec3 u_color;
uniform float u_alpha;
uniform float u_softStart;
uniform float u_ringInner;
uniform float u_quadrant;
in vec2 v_local;
out vec4 outColor;
void main() {
  float radial = length(v_local);
  if (radial >= 1.0) discard;
  float coverage;
  if (u_ringInner > 0.0) {
    float antialias = max(fwidth(radial) * 1.25, 0.006);
    coverage = smoothstep(u_ringInner, u_ringInner + antialias, radial) * (1.0 - smoothstep(1.0 - antialias, 1.0, radial));
  } else {
    coverage = 1.0 - smoothstep(u_softStart, 1.0, radial);
  }
  if (u_quadrant > 0.5) {
    float rightFade = smoothstep(-0.48, 0.08, v_local.x);
    float upperFade = 1.0 - smoothstep(0.18, 0.62, v_local.y);
    coverage *= rightFade * upperFade;
  }
  if (coverage <= 0.001) discard;
  outColor = vec4(u_color, u_alpha * coverage);
}
`;

const EARTH_VERTEX = `#version 300 es
precision highp float;

layout(location = 0) in vec2 a_corner;
layout(location = 1) in vec4 a_sphere;
layout(location = 2) in vec4 a_metrics;
layout(location = 3) in vec4 a_colorGain;

uniform vec2 u_resolution;
uniform vec2 u_globeCenter;
uniform vec2 u_globeRadius;
uniform mat2 u_corneaBasis;
uniform vec2 u_viewSinCos;
uniform vec2 u_tiltSinCos;
uniform vec2 u_shimmerSinCos;
uniform vec2 u_eyeCenter;
uniform vec2 u_eyeSize;
uniform vec2 u_outer;
uniform vec2 u_inner;
uniform vec2 u_upperC1;
uniform vec2 u_upperC2;
uniform vec2 u_lowerC1;
uniform vec2 u_lowerC2;
uniform float u_earthGain;
uniform float u_earthReveal;
uniform float u_earthLift;
uniform float u_earthGrain;
uniform float u_particleScale;

out vec2 v_local;
out vec3 v_color;
out float v_alpha;

vec2 cubicPoint(vec2 p0, vec2 p1, vec2 p2, vec2 p3, float t) {
  float mt = 1.0 - t;
  return p0 * (mt * mt * mt) + p1 * (3.0 * mt * mt * t) + p2 * (3.0 * mt * t * t) + p3 * (t * t * t);
}

void main() {
  float sinLat = a_sphere.x;
  float cosLat = a_sphere.y;
  float sinLon = a_sphere.z;
  float cosLon = a_sphere.w;
  float sinRelativeLon = sinLon * u_viewSinCos.y - cosLon * u_viewSinCos.x;
  float cosRelativeLon = cosLon * u_viewSinCos.y + sinLon * u_viewSinCos.x;
  float x3 = cosLat * sinRelativeLon;
  float y3 = sinLat;
  float z3 = cosLat * cosRelativeLon;
  float yTilted = y3 * u_tiltSinCos.y - z3 * u_tiltSinCos.x;
  float zTilted = y3 * u_tiltSinCos.x + z3 * u_tiltSinCos.y;
  bool atmosphere = a_colorGain.w < 0.0;
  float particleKind = abs(a_colorGain.w);
  bool nightLight = particleKind > 2.4;
  bool coastSignal = !nightLight && particleKind > 1.08;
  if (atmosphere) {
    x3 = cosLat;
    yTilted = sinLat;
    zTilted = 0.018;
  }

  // The globe is projected once in its own stable spherical coordinates,
  // then its local tangent plane is foreshortened by the corneal basis.
  // Moving the reflection therefore changes surface perspective without
  // stretching latitude/longitude independently.
  vec2 globeLocal = vec2(x3 * u_globeRadius.x, -yTilted * u_globeRadius.y);
  float phaseUnit = a_metrics.z * 0.5 + 0.5;
  float resolveDelay = atmosphere
    ? 0.0
    : nightLight
      ? 0.035 + phaseUnit * 0.055
      : coastSignal
        ? 0.075 + phaseUnit * 0.065
        : 0.14 + phaseUnit * 0.075;
  float reflectionResolve = smoothstep(resolveDelay, atmosphere ? 0.48 : 0.94, u_earthReveal);
  // The reflection first catches as a compressed corneal horizon. Geography
  // resolves only after that glint has established that this is reflected
  // light on the eye, not a second object placed inside it.
  vec2 horizonLocal = vec2(globeLocal.x * 0.62, -u_globeRadius.y * 0.12 + globeLocal.y * 0.045);
  float horizonAffinity = atmosphere ? 1.0 : nightLight ? 0.82 : coastSignal ? 0.58 : particleKind < 0.3 ? 0.12 : 0.22;
  vec2 arrivalLocal = mix(globeLocal, horizonLocal, horizonAffinity);
  vec2 resolvedLocal = mix(arrivalLocal, globeLocal, reflectionResolve);
  // Reveal from the reflected globe's local lower rim toward its upper rim.
  // The mask is evaluated before the corneal basis, so moving the reflection
  // preserves spherical geography and lets the existing affine projection
  // carry both the reveal direction and the small upward settling motion.
  float localBottomness = clamp(globeLocal.y / max(1.0, u_globeRadius.y) * 0.5 + 0.5, 0.0, 1.0);
  float kindDelay = atmosphere ? -0.07 : nightLight ? -0.025 : coastSignal ? 0.018 : particleKind < 0.3 ? 0.13 : 0.075;
  float grainOffset = ((phaseUnit - 0.5) * 0.095 + a_metrics.w * 0.032) * u_earthGrain;
  float sweepThreshold = mix(0.7, 0.045, localBottomness) + kindDelay + grainOffset + x3 * x3 * 0.038;
  float sweepWindow = 0.19 + u_earthGrain * 0.028;
  float sweepPhase = clamp((u_earthReveal - sweepThreshold) / max(0.001, sweepWindow), 0.0, 1.0);
  float surfaceSweep = sweepPhase * sweepPhase * (3.0 - 2.0 * sweepPhase);
  float arrivalPulse = sin(sweepPhase * 3.14159265);
  float liftClass = atmosphere ? 1.08 : nightLight ? 1.0 : coastSignal ? 0.68 : 0.24;
  resolvedLocal.y += u_globeRadius.y * 0.064 * u_earthLift * liftClass * (1.0 - surfaceSweep);
  vec2 position = u_globeCenter + u_corneaBasis * resolvedLocal;
  float eyeProgress = (position.x - u_outer.x) / max(1.0, u_inner.x - u_outer.x);
  vec2 upper = cubicPoint(u_outer, u_upperC1, u_upperC2, u_inner, clamp(eyeProgress, 0.0, 1.0));
  vec2 lower = cubicPoint(u_outer, u_lowerC2, u_lowerC1, u_inner, clamp(eyeProgress, 0.0, 1.0));
  float verticalClearance = min(position.y - upper.y, lower.y - position.y);
  float cornerClearance = min(position.x - u_outer.x, u_inner.x - position.x) * 0.38;
  float edgeClearance = min(verticalClearance, cornerClearance);
  // The stencil is the hard anatomical boundary. This narrow soft edge seals
  // the reflection to both lids without leaving the previous dark moat.
  float eyelidFade = smoothstep(-1.4, 1.2, edgeClearance);
  float lidContact = 1.0 + (1.0 - smoothstep(0.0, 8.0, edgeClearance)) * (atmosphere ? 0.24 : 0.09);

  float normalizedX = eyeProgress * 2.0 - 1.0;
  float normalizedY = (position.y - u_eyeCenter.y) / max(1.0, u_eyeSize.y * 0.35);
  float cornealDistance = length(vec2(normalizedX * 0.82, normalizedY * 0.72));
  float cornealGain = clamp(1.12 - cornealDistance * 0.67, 0.28, 1.0);
  float leftCornerAmount = clamp((-normalizedX - 0.34) / 0.58, 0.0, 1.0);
  float lowerAmount = clamp((normalizedY + 0.08) / 0.92, 0.0, 1.0);
  float cornerShade = 1.0 - leftCornerAmount * (0.3 + lowerAmount * 0.32);
  float shimmerWave = u_shimmerSinCos.x * a_metrics.w + u_shimmerSinCos.y * a_metrics.z;
  float shimmer = particleKind > 2.4
    ? 0.94 + shimmerWave * 0.03
    : particleKind > 1.1
      ? 0.9 + shimmerWave * 0.05
      : 0.82 + shimmerWave * 0.08;
  float limb = 1.0 - smoothstep(0.035, 0.34, zTilted);
  float rightQuarter = smoothstep(-0.52, 0.02, x3);
  float upperQuarter = smoothstep(-0.22, 0.12, yTilted);
  float reflectionCrop = rightQuarter * upperQuarter;
  float visibility = atmosphere ? 1.18 : 0.28 + zTilted * 0.44 + limb * 0.58;
  float arrivalGain = 1.0 + arrivalPulse * (atmosphere ? 0.42 : nightLight ? 0.82 : coastSignal ? 0.3 : 0.08);

  float valid = step(0.0, zTilted) * step(0.0, eyeProgress) * step(eyeProgress, 1.0);
  float opticalGain = 1.0 + (1.0 - u_particleScale) * 0.38;
  v_alpha = min(1.0, a_metrics.y * visibility * particleKind * u_earthGain * shimmer * eyelidFade * lidContact * cornealGain * cornerShade * reflectionCrop * reflectionResolve * surfaceSweep * arrivalGain * opticalGain) * valid;
  v_color = a_colorGain.rgb;
  float brightPreservation = nightLight ? 0.82 : coastSignal ? 0.44 : atmosphere ? 0.28 : 0.0;
  float opticalScale = mix(u_particleScale, 1.0, brightPreservation);
  float radius = max(0.34 * opticalScale, a_metrics.x * (atmosphere ? 0.78 : 0.62) * (1.0 + arrivalPulse * (nightLight ? 0.34 : atmosphere ? 0.16 : 0.06)) * opticalScale);
  vec2 pixelPosition = position + a_corner * radius * 2.0;
  gl_Position = vec4(
    pixelPosition.x / u_resolution.x * 2.0 - 1.0,
    1.0 - pixelPosition.y / u_resolution.y * 2.0,
    0.0,
    1.0
  );
  v_local = a_corner * 2.0;
}
`;

const EARTH_FRAGMENT = `#version 300 es
precision highp float;
in vec2 v_local;
in vec3 v_color;
in float v_alpha;
out vec4 outColor;
void main() {
  if (v_alpha <= 0.001) discard;
  float distanceToEdge = length(v_local) - 1.0;
  float antialias = max(fwidth(distanceToEdge), 0.045);
  float coverage = 1.0 - smoothstep(-antialias, antialias, distanceToEdge);
  if (coverage <= 0.002) discard;
  outColor = vec4(v_color, v_alpha * coverage);
}
`;

function compileShader(gl: WebGL2RenderingContext, type: number, source: string) {
  const shader = gl.createShader(type);
  if (!shader) throw new Error("Unable to allocate a shader.");
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const message = gl.getShaderInfoLog(shader) ?? "Unknown shader error";
    gl.deleteShader(shader);
    throw new Error(message);
  }
  return shader;
}

function createProgram(gl: WebGL2RenderingContext, vertexSource: string, fragmentSource: string) {
  const vertex = compileShader(gl, gl.VERTEX_SHADER, vertexSource);
  const fragment = compileShader(gl, gl.FRAGMENT_SHADER, fragmentSource);
  const program = gl.createProgram();
  if (!program) throw new Error("Unable to allocate a shader program.");
  gl.attachShader(program, vertex);
  gl.attachShader(program, fragment);
  gl.linkProgram(program);
  gl.deleteShader(vertex);
  gl.deleteShader(fragment);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    const message = gl.getProgramInfoLog(program) ?? "Unknown program link error";
    gl.deleteProgram(program);
    throw new Error(message);
  }
  return program;
}

function getUniforms(gl: WebGL2RenderingContext, program: WebGLProgram, names: string[]) {
  return Object.fromEntries(names.map((name) => [name, gl.getUniformLocation(program, name)])) as ProgramUniforms;
}

const DEFAULT_CORNEA_DEPTH = Math.sqrt(1 - Math.min(0.94, (-0.405 / 0.62) ** 2 + (0.54 / 0.88) ** 2));

function writeCorneaBasis(frame: EyeRenderFrame, centerX: number, centerY: number, target: Float32Array) {
  // Orthographic projection of a spherical cornea has one stable tangent
  // axis and one foreshortened radial axis. Normalizing against the approved
  // default pose keeps that pose pixel-identical while making X/Y edits obey
  // the eye surface instead of deforming an arbitrary 2D ellipse.
  const metricX = (centerX - frame.centerX) / Math.max(1, frame.eyeW * 0.62);
  const metricY = (centerY - frame.centerY) / Math.max(1, frame.eyeH * 0.88);
  const depth = Math.sqrt(1 - Math.min(0.94, metricX * metricX + metricY * metricY));
  const radialScale = Math.max(0.78, Math.min(1.18, depth / DEFAULT_CORNEA_DEPTH));
  const deltaX = centerX - frame.centerX;
  const deltaY = centerY - frame.centerY;
  const inverseLength = 1 / Math.max(1e-6, Math.hypot(deltaX, deltaY));
  const radialX = deltaX * inverseLength;
  const radialY = deltaY * inverseLength;
  const cross = (radialScale - 1) * radialX * radialY;
  target[0] = radialY * radialY + radialScale * radialX * radialX;
  target[1] = cross;
  target[2] = cross;
  target[3] = radialX * radialX + radialScale * radialY * radialY;
  return target;
}

export class EyeParticleRenderer {
  static create(canvas: HTMLCanvasElement) {
    const gl = canvas.getContext("webgl2", {
      alpha: true,
      antialias: false,
      depth: false,
      stencil: true,
      // Keep presentation synchronized: this renderer is multi-pass and a
      // low-latency direct surface can expose the clear/intermediate passes.
      desynchronized: false,
      powerPreference: "high-performance",
      premultipliedAlpha: true,
      preserveDrawingBuffer: false,
    });
    if (!gl) return CanvasEyeFallbackRenderer.create(canvas);
    try {
      canvas.dataset.renderer = "webgl2";
      return new EyeParticleRenderer(gl);
    } catch (error) {
      console.error("Particle renderer initialization failed", error);
      return null;
    }
  }

  readonly mode = "gpu" as const;

  private readonly gl: WebGL2RenderingContext;
  private readonly particleProgram: WebGLProgram;
  private readonly apertureProgram: WebGLProgram;
  private readonly radialProgram: WebGLProgram;
  private readonly earthProgram: WebGLProgram;
  private readonly particleUniforms: ProgramUniforms;
  private readonly apertureUniforms: ProgramUniforms;
  private readonly radialUniforms: ProgramUniforms;
  private readonly earthUniforms: ProgramUniforms;
  private readonly quadBuffer: WebGLBuffer;
  private readonly apertureBuffer: WebGLBuffer;
  private readonly apertureVao: WebGLVertexArrayObject;
  private readonly radialVao: WebGLVertexArrayObject;
  private readonly apertureVertices = new Float32Array((APERTURE_SAMPLES * 2 + 4) * 2);
  private readonly corneaBasis = new Float32Array(4);
  private interiorPoints: ParticleGroup | null = null;
  private interiorStreaks: ParticleGroup | null = null;
  private lidPoints: ParticleGroup | null = null;
  private lidStreaks: ParticleGroup | null = null;
  private earthPoints: ParticleGroup | null = null;
  private pixelWidth = 1;
  private pixelHeight = 1;

  private constructor(gl: WebGL2RenderingContext) {
    this.gl = gl;
    this.particleProgram = createProgram(gl, PARTICLE_VERTEX, PARTICLE_FRAGMENT);
    this.apertureProgram = createProgram(gl, APERTURE_VERTEX, APERTURE_FRAGMENT);
    this.radialProgram = createProgram(gl, RADIAL_VERTEX, RADIAL_FRAGMENT);
    this.earthProgram = createProgram(gl, EARTH_VERTEX, EARTH_FRAGMENT);
    this.particleUniforms = getUniforms(gl, this.particleProgram, [
      "u_resolution", "u_center", "u_pointer", "u_irisR", "u_lidScale", "u_irisScale", "u_blinkClosure",
      "u_entranceProgress", "u_exitProgress", "u_introSettled", "u_interiorReveal", "u_brightness", "u_irisGlow", "u_shape", "u_drift", "u_twinkle", "u_flowSinCos", "u_flowAmount", "u_flowReverse", "u_particleScale", "u_dissolveDesign",
    ]);
    this.apertureUniforms = getUniforms(gl, this.apertureProgram, ["u_resolution"]);
    this.radialUniforms = getUniforms(gl, this.radialProgram, ["u_resolution", "u_center", "u_radius", "u_color", "u_alpha", "u_softStart", "u_ringInner", "u_quadrant"]);
    this.earthUniforms = getUniforms(gl, this.earthProgram, [
      "u_resolution", "u_globeCenter", "u_globeRadius", "u_corneaBasis", "u_viewSinCos", "u_tiltSinCos", "u_shimmerSinCos", "u_eyeCenter", "u_eyeSize",
      "u_outer", "u_inner", "u_upperC1", "u_upperC2", "u_lowerC1", "u_lowerC2", "u_earthGain", "u_earthReveal", "u_earthLift", "u_earthGrain", "u_particleScale",
    ]);

    const quadBuffer = gl.createBuffer();
    const apertureBuffer = gl.createBuffer();
    const apertureVao = gl.createVertexArray();
    const radialVao = gl.createVertexArray();
    if (!quadBuffer || !apertureBuffer || !apertureVao || !radialVao) throw new Error("Unable to allocate GPU buffers.");
    this.quadBuffer = quadBuffer;
    this.apertureBuffer = apertureBuffer;
    this.apertureVao = apertureVao;
    this.radialVao = radialVao;

    gl.bindBuffer(gl.ARRAY_BUFFER, quadBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, QUAD_VERTICES, gl.STATIC_DRAW);

    gl.bindVertexArray(radialVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, quadBuffer);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

    gl.bindVertexArray(apertureVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, apertureBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, this.apertureVertices.byteLength, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);

    gl.disable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
    gl.blendEquation(gl.FUNC_ADD);
  }

  resize(pixelWidth: number, pixelHeight: number) {
    this.pixelWidth = Math.max(1, pixelWidth);
    this.pixelHeight = Math.max(1, pixelHeight);
    this.gl.viewport(0, 0, this.pixelWidth, this.pixelHeight);
  }

  upload(interior: EyeParticleInput[], lids: EyeParticleInput[], globe: GlobeParticleInput[]) {
    this.deleteGroup(this.interiorPoints);
    this.deleteGroup(this.interiorStreaks);
    this.deleteGroup(this.lidPoints);
    this.deleteGroup(this.lidStreaks);
    this.deleteGroup(this.earthPoints);
    this.interiorPoints = this.createParticleGroup(interior.filter((dot) => dot.shape === "point"));
    this.interiorStreaks = this.createParticleGroup(interior.filter((dot) => dot.shape === "streak"));
    this.lidPoints = this.createParticleGroup(lids.filter((dot) => dot.shape === "point"));
    this.lidStreaks = this.createParticleGroup(lids.filter((dot) => dot.shape === "streak"));
    this.earthPoints = this.createEarthGroup(globe);
  }

  draw(frame: EyeRenderFrame) {
    const gl = this.gl;
    gl.viewport(0, 0, this.pixelWidth, this.pixelHeight);
    gl.clearColor(0, 0, 0, 0);
    gl.clearStencil(0);
    gl.stencilMask(0xff);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.STENCIL_BUFFER_BIT);

    // Interior matter belongs to the ocular aperture. Rendering its latent
    // positions before the aperture exists turns the anisotropic sclera field
    // into a decorative oval halo, especially after compact-screen sampling.
    // Keep the gathering motion in the lids; reveal iris and sclera only
    // through the opening that they anatomically occupy.
    this.writeApertureStencil(frame);
    gl.colorMask(true, true, true, true);
    gl.stencilMask(0x00);
    gl.stencilFunc(gl.EQUAL, 1, 0xff);
    gl.stencilOp(gl.KEEP, gl.KEEP, gl.KEEP);
    gl.enable(gl.STENCIL_TEST);
    gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

    this.prepareParticleProgram(frame);
    this.drawParticleGroup(this.interiorPoints, 0);
    this.drawParticleGroup(this.interiorStreaks, 1);

    const pupilX = frame.centerX + frame.pointerX * (1 - frame.blinkClosure * 0.78);
    const pupilY = frame.centerY + frame.pointerY * (1 - frame.blinkClosure * 0.78) - frame.irisR * 0.075 * frame.blinkClosure;
    const pupilRadius = frame.irisR * 0.31 * frame.irisScale * 1.35 * frame.pupilScale;
    if (frame.pupilOpacity > 0.001) {
      gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      this.drawRadial(
        frame,
        pupilX,
        pupilY,
        pupilRadius,
        pupilRadius,
        [0, 0, 8 / 255],
        frame.pupilOpacity,
        frame.pupilSoftStart,
      );
    }

    if (frame.earth > 0.01 && frame.earthReveal > 0.001) {
      gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      this.drawEarth(frame);
    }

    gl.disable(gl.STENCIL_TEST);
    gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    // All particle uniforms remain valid after the radial/Earth programs.
    // Rebinding the program is sufficient; uploading the same ~20 uniforms
    // twice per frame only adds driver traffic.
    gl.useProgram(this.particleProgram);
    this.drawParticleGroup(this.lidPoints, 0);
    this.drawParticleGroup(this.lidStreaks, 1);
    gl.bindVertexArray(null);
    return true;
  }

  dispose() {
    const gl = this.gl;
    this.deleteGroup(this.interiorPoints);
    this.deleteGroup(this.interiorStreaks);
    this.deleteGroup(this.lidPoints);
    this.deleteGroup(this.lidStreaks);
    this.deleteGroup(this.earthPoints);
    gl.deleteBuffer(this.quadBuffer);
    gl.deleteBuffer(this.apertureBuffer);
    gl.deleteVertexArray(this.apertureVao);
    gl.deleteVertexArray(this.radialVao);
    gl.deleteProgram(this.particleProgram);
    gl.deleteProgram(this.apertureProgram);
    gl.deleteProgram(this.radialProgram);
    gl.deleteProgram(this.earthProgram);
  }

  private createParticleGroup(points: EyeParticleInput[]) {
    const gl = this.gl;
    const vao = gl.createVertexArray();
    const buffer = gl.createBuffer();
    if (!vao || !buffer) throw new Error("Unable to allocate a particle group.");
    const data = new Float32Array(points.length * PARTICLE_STRIDE);
    for (let i = 0; i < points.length; i += 1) {
      const dot = points[i];
      if (!dot) continue;
      const offset = i * PARTICLE_STRIDE;
      const color = PARTICLE_COLORS[dot.colorIndex ?? 0] ?? PARTICLE_COLORS[0];
      const layer = dot.layer === "lid" ? 0 : dot.layer === "sclera" ? 1 : dot.layer === "iris" ? 2 : 3;
      data.set([
        dot.x, dot.y,
        dot.closeX ?? dot.x, dot.closeY ?? dot.y,
        dot.latentX ?? dot.x, dot.latentY ?? dot.y,
        dot.cosAngle ?? 1, dot.sinAngle ?? 0,
        dot.closeCosAngle ?? dot.cosAngle ?? 1, dot.closeSinAngle ?? dot.sinAngle ?? 0,
        dot.length, dot.size, dot.alpha, layer,
        dot.sinPhase ?? Math.sin(dot.phase), dot.cosPhase ?? Math.cos(dot.phase), dot.phase / (Math.PI * 2),
        color[0], color[1], color[2],
        dot.revealAt ?? 0.12,
        dot.blinkDelay ?? 0,
        dot.blinkFlex ?? 0,
        dot.blinkCurl ?? 0,
        dot.sinFlowPhase ?? 0,
        dot.cosFlowPhase ?? 1,
        dot.flowStrength ?? 0,
        dot.flowGain ?? 0,
      ], offset);
    }

    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quadBuffer);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.vertexAttribDivisor(0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    const stride = PARTICLE_STRIDE * 4;
    this.instanceAttribute(1, 2, stride, 0);
    this.instanceAttribute(2, 2, stride, 2);
    this.instanceAttribute(3, 2, stride, 4);
    this.instanceAttribute(4, 2, stride, 6);
    this.instanceAttribute(5, 2, stride, 8);
    this.instanceAttribute(6, 4, stride, 10);
    this.instanceAttribute(7, 3, stride, 14);
    this.instanceAttribute(8, 3, stride, 17);
    this.instanceAttribute(9, 1, stride, 20);
    this.instanceAttribute(10, 3, stride, 21);
    this.instanceAttribute(11, 4, stride, 24);
    gl.bindVertexArray(null);
    return { vao, buffer, count: points.length };
  }

  private createEarthGroup(points: GlobeParticleInput[]) {
    const gl = this.gl;
    const vao = gl.createVertexArray();
    const buffer = gl.createBuffer();
    if (!vao || !buffer) throw new Error("Unable to allocate the globe group.");
    const data = new Float32Array(points.length * GLOBE_STRIDE);
    for (let i = 0; i < points.length; i += 1) {
      const dot = points[i];
      if (!dot) continue;
      const color = GLOBE_COLORS[dot.colorIndex ?? 0] ?? GLOBE_COLORS[0];
      data.set([
        dot.sinLat ?? 0, dot.cosLat ?? 1, dot.sinLon ?? 0, dot.cosLon ?? 1,
        dot.size, dot.alpha, dot.sinPhase ?? Math.sin(dot.phase), dot.cosPhase ?? Math.cos(dot.phase),
        color[0], color[1], color[2], dot.kindGain ?? 1,
      ], i * GLOBE_STRIDE);
    }
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quadBuffer);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.vertexAttribDivisor(0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    const stride = GLOBE_STRIDE * 4;
    this.instanceAttribute(1, 4, stride, 0);
    this.instanceAttribute(2, 4, stride, 4);
    this.instanceAttribute(3, 4, stride, 8);
    gl.bindVertexArray(null);
    return { vao, buffer, count: points.length };
  }

  private instanceAttribute(location: number, size: number, stride: number, floatOffset: number) {
    const gl = this.gl;
    gl.enableVertexAttribArray(location);
    gl.vertexAttribPointer(location, size, gl.FLOAT, false, stride, floatOffset * 4);
    gl.vertexAttribDivisor(location, 1);
  }

  private deleteGroup(group: ParticleGroup | null) {
    if (!group) return;
    this.gl.deleteVertexArray(group.vao);
    this.gl.deleteBuffer(group.buffer);
  }

  private prepareParticleProgram(frame: EyeRenderFrame) {
    const gl = this.gl;
    const uniforms = this.particleUniforms;
    gl.useProgram(this.particleProgram);
    gl.uniform2f(uniforms.u_resolution, frame.width, frame.height);
    gl.uniform2f(uniforms.u_center, frame.centerX, frame.centerY);
    gl.uniform2f(uniforms.u_pointer, frame.pointerX, frame.pointerY);
    gl.uniform1f(uniforms.u_irisR, frame.irisR);
    gl.uniform1f(uniforms.u_lidScale, frame.lidScale);
    gl.uniform1f(uniforms.u_irisScale, frame.irisScale);
    gl.uniform1f(uniforms.u_blinkClosure, frame.blinkClosure);
    gl.uniform1f(uniforms.u_entranceProgress, frame.entranceProgress);
    gl.uniform1f(uniforms.u_exitProgress, frame.exitProgress);
    gl.uniform1f(uniforms.u_introSettled, frame.introSettled ? 1 : 0);
    gl.uniform1f(uniforms.u_interiorReveal, frame.interiorReveal);
    gl.uniform1f(uniforms.u_brightness, frame.brightness);
    gl.uniform1f(uniforms.u_irisGlow, frame.irisGlow);
    gl.uniform4f(uniforms.u_drift, Math.sin(frame.time * 0.00028), Math.cos(frame.time * 0.00028), Math.sin(frame.time * 0.00031), Math.cos(frame.time * 0.00031));
    gl.uniform2f(uniforms.u_twinkle, Math.sin(frame.time * 0.00055), Math.cos(frame.time * 0.00055));
    const flowTime = frame.time * 0.00102 * frame.flowSpeed;
    gl.uniform2f(uniforms.u_flowSinCos, Math.sin(flowTime), Math.cos(flowTime));
    gl.uniform1f(uniforms.u_flowAmount, frame.muscleFlow);
    gl.uniform1f(uniforms.u_flowReverse, frame.flowReverse);
    gl.uniform1f(uniforms.u_particleScale, frame.particleScale);
    gl.uniform1f(uniforms.u_dissolveDesign, dissolveDesignIndex(frame.dissolveDesign));
  }

  private drawParticleGroup(group: ParticleGroup | null, shape: number) {
    if (!group || group.count === 0) return;
    const gl = this.gl;
    gl.uniform1f(this.particleUniforms.u_shape, shape);
    gl.bindVertexArray(group.vao);
    gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, group.count);
  }

  private drawRadial(frame: EyeRenderFrame, centerX: number, centerY: number, radiusX: number, radiusY: number, color: readonly [number, number, number], alpha: number, softStart: number, ringInner = 0, quadrant = 0) {
    const gl = this.gl;
    const uniforms = this.radialUniforms;
    gl.useProgram(this.radialProgram);
    gl.uniform2f(uniforms.u_resolution, frame.width, frame.height);
    gl.uniform2f(uniforms.u_center, centerX, centerY);
    gl.uniform2f(uniforms.u_radius, radiusX, radiusY);
    gl.uniform3f(uniforms.u_color, color[0], color[1], color[2]);
    gl.uniform1f(uniforms.u_alpha, alpha);
    gl.uniform1f(uniforms.u_softStart, softStart);
    gl.uniform1f(uniforms.u_ringInner, ringInner);
    gl.uniform1f(uniforms.u_quadrant, quadrant);
    gl.bindVertexArray(this.radialVao);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
  }

  private drawEarth(frame: EyeRenderFrame) {
    if (!this.earthPoints || this.earthPoints.count === 0) return;
    const gl = this.gl;
    const uniforms = this.earthUniforms;
    const viewLon = 104 * Math.PI / 180 + frame.time * 0.000012 * frame.globeSpeed;
    const tilt = -0.22;
    const globe = this.globeGeometry(frame);
    gl.useProgram(this.earthProgram);
    gl.uniform2f(uniforms.u_resolution, frame.width, frame.height);
    gl.uniform2f(uniforms.u_globeCenter, globe.centerX, globe.centerY);
    gl.uniform2f(uniforms.u_globeRadius, globe.radiusX, globe.radiusY);
    gl.uniformMatrix2fv(uniforms.u_corneaBasis, false, globe.corneaBasis);
    gl.uniform2f(uniforms.u_viewSinCos, Math.sin(viewLon), Math.cos(viewLon));
    gl.uniform2f(uniforms.u_tiltSinCos, Math.sin(tilt), Math.cos(tilt));
    gl.uniform2f(uniforms.u_shimmerSinCos, Math.sin(frame.time * 0.00062), Math.cos(frame.time * 0.00062));
    gl.uniform2f(uniforms.u_eyeCenter, frame.centerX, frame.centerY);
    gl.uniform2f(uniforms.u_eyeSize, frame.eyeW, frame.eyeH);
    gl.uniform2f(uniforms.u_outer, frame.eye.outer.x, frame.eye.outer.y);
    gl.uniform2f(uniforms.u_inner, frame.eye.inner.x, frame.eye.inner.y);
    gl.uniform2f(uniforms.u_upperC1, frame.eye.upperC1.x, frame.eye.upperC1.y);
    gl.uniform2f(uniforms.u_upperC2, frame.eye.upperC2.x, frame.eye.upperC2.y);
    gl.uniform2f(uniforms.u_lowerC1, frame.eye.lowerC1.x, frame.eye.lowerC1.y);
    gl.uniform2f(uniforms.u_lowerC2, frame.eye.lowerC2.x, frame.eye.lowerC2.y);
    gl.uniform1f(uniforms.u_earthGain, frame.earth * frame.brightness);
    gl.uniform1f(uniforms.u_earthReveal, frame.earthReveal);
    gl.uniform1f(uniforms.u_earthLift, frame.earthLift);
    gl.uniform1f(uniforms.u_earthGrain, frame.earthGrain);
    gl.uniform1f(uniforms.u_particleScale, frame.particleScale);
    gl.bindVertexArray(this.earthPoints.vao);
    gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, this.earthPoints.count);
  }

  private globeGeometry(frame: EyeRenderFrame) {
    const scale = frame.earthScale * frame.irisScale;
    const centerX = frame.centerX + frame.eyeW * frame.earthX + frame.pointerX * EARTH_GAZE_PARALLAX;
    const centerY = frame.centerY + frame.eyeH * frame.earthY + frame.pointerY * EARTH_GAZE_PARALLAX;
    const corneaBasis = writeCorneaBasis(frame, centerX, centerY, this.corneaBasis);
    return {
      centerX,
      centerY,
      radiusX: frame.eyeW * 0.53 * scale,
      radiusY: frame.eyeW * 0.355 * scale,
      corneaBasis,
    };
  }

  private writeApertureStencil(frame: EyeRenderFrame) {
    const gl = this.gl;
    const vertices = this.apertureVertices;
    let cursor = 0;
    vertices[cursor++] = frame.centerX;
    vertices[cursor++] = frame.centerY;
    for (let i = 0; i <= APERTURE_SAMPLES; i += 1) {
      const t = i / APERTURE_SAMPLES;
      const mt = 1 - t;
      const a = mt * mt * mt;
      const b = 3 * mt * mt * t;
      const c = 3 * mt * t * t;
      const d = t * t * t;
      vertices[cursor++] = frame.eye.outer.x * a + frame.eye.upperC1.x * b + frame.eye.upperC2.x * c + frame.eye.inner.x * d;
      vertices[cursor++] = frame.eye.outer.y * a + frame.eye.upperC1.y * b + frame.eye.upperC2.y * c + frame.eye.inner.y * d;
    }
    for (let i = APERTURE_SAMPLES; i >= 0; i -= 1) {
      const t = i / APERTURE_SAMPLES;
      const mt = 1 - t;
      const a = mt * mt * mt;
      const b = 3 * mt * mt * t;
      const c = 3 * mt * t * t;
      const d = t * t * t;
      vertices[cursor++] = frame.eye.outer.x * a + frame.eye.lowerC2.x * b + frame.eye.lowerC1.x * c + frame.eye.inner.x * d;
      vertices[cursor++] = frame.eye.outer.y * a + frame.eye.lowerC2.y * b + frame.eye.lowerC1.y * c + frame.eye.inner.y * d;
    }
    vertices[cursor++] = frame.eye.outer.x;
    vertices[cursor++] = frame.eye.outer.y;

    gl.enable(gl.STENCIL_TEST);
    gl.stencilMask(0xff);
    gl.stencilFunc(gl.ALWAYS, 1, 0xff);
    gl.stencilOp(gl.KEEP, gl.KEEP, gl.REPLACE);
    gl.colorMask(false, false, false, false);
    gl.useProgram(this.apertureProgram);
    gl.uniform2f(this.apertureUniforms.u_resolution, frame.width, frame.height);
    gl.bindVertexArray(this.apertureVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.apertureBuffer);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, vertices, 0, cursor);
    gl.drawArrays(gl.TRIANGLE_FAN, 0, cursor / 2);
  }
}

const PARTICLE_COLOR_CSS = [
  "rgb(240,238,233)",
  "rgb(217,119,87)",
  "rgb(167,139,255)",
  "rgb(83,168,255)",
  "rgb(69,92,255)",
  "rgb(207,84,255)",
];

function migratedParticleColor(
  colorIndex: number,
  phase: number,
  exitProgress: number,
  moveStart: number,
  amount: number,
) {
  const source = PARTICLE_COLORS[colorIndex] ?? PARTICLE_COLORS[0];
  const warm = [217 / 255, 119 / 255, 87 / 255] as const;
  const cool = [112 / 255, 137 / 255, 1] as const;
  const coolMix = smoothUnit((phase - 0.2) / 0.68);
  const target = [
    mixNumber(warm[0], cool[0], coolMix),
    mixNumber(warm[1], cool[1], coolMix),
    mixNumber(warm[2], cool[2], coolMix),
  ];
  const travel = smoothUnit((exitProgress - moveStart) / Math.max(0.001, 0.86 - moveStart)) * amount;
  return `rgb(${Math.round(mixNumber(source[0], target[0], travel) * 255)},${Math.round(mixNumber(source[1], target[1], travel) * 255)},${Math.round(mixNumber(source[2], target[2], travel) * 255)})`;
}

const GLOBE_COLOR_CSS = [
  "rgb(240,238,233)",
  "rgb(83,168,255)",
  "rgb(167,139,255)",
  "rgb(69,92,255)",
  "rgb(217,119,87)",
];

function clampUnit(value: number) {
  return Math.max(0, Math.min(1, value));
}

function smoothUnit(value: number) {
  const amount = clampUnit(value);
  return amount * amount * amount * (amount * (amount * 6 - 15) + 10);
}

function mixNumber(a: number, b: number, amount: number) {
  return a + (b - a) * amount;
}

class CanvasEyeFallbackRenderer {
  static create(canvas: HTMLCanvasElement) {
    const context = canvas.getContext("2d", { alpha: true, desynchronized: false });
    if (!context) return null;
    canvas.dataset.renderer = "canvas2d-fallback";
    return new CanvasEyeFallbackRenderer(context);
  }

  readonly mode = "cpu" as const;
  private readonly context: CanvasRenderingContext2D;
  private interior: EyeParticleInput[] = [];
  private lids: EyeParticleInput[] = [];
  private globe: GlobeParticleInput[] = [];
  private pixelWidth = 1;
  private pixelHeight = 1;
  private lastDrawTime = Number.NEGATIVE_INFINITY;
  private readonly corneaBasis = new Float32Array(4);

  private constructor(context: CanvasRenderingContext2D) {
    this.context = context;
  }

  resize(pixelWidth: number, pixelHeight: number) {
    this.pixelWidth = Math.max(1, pixelWidth);
    this.pixelHeight = Math.max(1, pixelHeight);
  }

  upload(interior: EyeParticleInput[], lids: EyeParticleInput[], globe: GlobeParticleInput[]) {
    this.interior = this.sample(interior, 3000);
    this.lids = this.sample(lids, 3000);
    const lights = globe.filter((dot) => (dot.kindGain ?? 1) >= 2.4);
    const outline = globe.filter((dot) => (dot.kindGain ?? 1) >= 1.1 && (dot.kindGain ?? 1) < 2.4);
    const support = globe.filter((dot) => (dot.kindGain ?? 1) < 1.1);
    this.globe = [
      ...this.sample(lights, 1550),
      ...this.sample(outline, 1050),
      ...this.sample(support, 700),
    ];
  }

  draw(frame: EyeRenderFrame) {
    if (frame.time - this.lastDrawTime < 1000 / 30) return false;
    this.lastDrawTime = frame.time;
    const context = this.context;
    context.setTransform(this.pixelWidth / Math.max(1, frame.width), 0, 0, this.pixelHeight / Math.max(1, frame.height), 0, 0);
    context.clearRect(0, 0, frame.width, frame.height);
    context.lineCap = "round";
    context.globalCompositeOperation = "lighter";

    // Match the GPU path: no unmasked preview of future interior particles.
    // Their elongated latent distribution otherwise resolves as a false eye
    // outline before the lids have formed.
    context.save();
    this.traceEye(context, frame.eye);
    context.clip();
    this.drawParticles(context, this.interior, frame);

    const pupilX = frame.centerX + frame.pointerX * (1 - frame.blinkClosure * 0.78);
    const pupilY = frame.centerY + frame.pointerY * (1 - frame.blinkClosure * 0.78) - frame.irisR * 0.075 * frame.blinkClosure;
    const pupilRadius = frame.irisR * 0.31 * frame.irisScale * frame.pupilScale;
    const pupil = context.createRadialGradient(pupilX, pupilY, 0, pupilX, pupilY, pupilRadius * 1.35);
    pupil.addColorStop(0, `rgba(0,0,8,${frame.pupilOpacity})`);
    pupil.addColorStop(frame.pupilSoftStart, `rgba(1,1,15,${frame.pupilOpacity * 0.98})`);
    pupil.addColorStop(1, "rgba(5,5,20,0)");
    context.globalCompositeOperation = "source-over";
    context.globalAlpha = 1;
    context.fillStyle = pupil;
    context.beginPath();
    if (frame.pupilOpacity > 0.001) {
      context.arc(pupilX, pupilY, pupilRadius * 1.35, 0, Math.PI * 2);
      context.fill();
    }

    if (frame.earth > 0.01 && frame.earthReveal > 0.001) this.drawGlobe(context, frame);
    context.restore();

    context.globalCompositeOperation = "lighter";
    this.drawParticles(context, this.lids, frame);
    context.globalAlpha = 1;
    return true;
  }

  dispose() {
    this.interior = [];
    this.lids = [];
    this.globe = [];
  }

  private sample<T>(values: T[], maximum: number) {
    if (values.length <= maximum) return values;
    const stride = Math.ceil(values.length / maximum);
    return values.filter((_, index) => index % stride === 0);
  }

  private traceEye(context: CanvasRenderingContext2D, eye: RenderEyeGeometry) {
    context.beginPath();
    context.moveTo(eye.outer.x, eye.outer.y);
    context.bezierCurveTo(eye.upperC1.x, eye.upperC1.y, eye.upperC2.x, eye.upperC2.y, eye.inner.x, eye.inner.y);
    context.bezierCurveTo(eye.lowerC1.x, eye.lowerC1.y, eye.lowerC2.x, eye.lowerC2.y, eye.outer.x, eye.outer.y);
    context.closePath();
  }

  private drawParticles(context: CanvasRenderingContext2D, particles: EyeParticleInput[], frame: EyeRenderFrame) {
    let fillColor = "";
    let strokeColor = "";
    const flowTime = frame.time * 0.00102 * frame.flowSpeed;
    const flowSin = Math.sin(flowTime);
    const flowCos = Math.cos(flowTime);
    const progress = frame.introSettled ? 1 : clampUnit(frame.entranceProgress);
    const observationFocus = smoothUnit((progress - 0.08) / 0.2);
    for (const dot of particles) {
      const lid = dot.layer === "lid";
      const iris = dot.layer === "iris" || dot.layer === "galaxy";
      let formation = 1;
      let baseX = dot.x;
      let baseY = dot.y;
      let directionX = dot.cosAngle ?? 1;
      let directionY = dot.sinAngle ?? 0;
      let articulatedBlink = frame.blinkClosure;
      let focusedX = frame.centerX + ((dot.latentX ?? dot.x) - frame.centerX) * mixNumber(1, 0.73, observationFocus);
      let focusedY = frame.centerY + ((dot.latentY ?? dot.y) - frame.centerY) * mixNumber(1, 0.73, observationFocus);
      const focusedVectorX = focusedX - frame.centerX;
      const focusedVectorY = focusedY - frame.centerY;
      const focusedRadius = Math.max(0.001, Math.hypot(focusedVectorX, focusedVectorY));
      const pupilGuard = Math.max(0, frame.irisR * 0.62 - focusedRadius) * observationFocus * 0.58;
      focusedX += focusedVectorX / focusedRadius * pupilGuard;
      focusedY += focusedVectorY / focusedRadius * pupilGuard;
      if (lid) {
        formation = smoothUnit((progress - (dot.revealAt ?? 0.31)) / 0.19);
        const blinkDelay = dot.blinkDelay ?? 0;
        articulatedBlink = smoothUnit((frame.blinkClosure - blinkDelay) / Math.max(0.001, 1 - blinkDelay));
        let articulatedX = mixNumber(dot.x, dot.closeX ?? dot.x, articulatedBlink);
        let articulatedY = mixNumber(dot.y, dot.closeY ?? dot.y, articulatedBlink);
        directionX = mixNumber(dot.cosAngle ?? 1, dot.closeCosAngle ?? dot.cosAngle ?? 1, articulatedBlink);
        directionY = mixNumber(dot.sinAngle ?? 0, dot.closeSinAngle ?? dot.sinAngle ?? 0, articulatedBlink);
        const inverseDirection = 1 / Math.max(1e-6, Math.hypot(directionX, directionY));
        directionX *= inverseDirection;
        directionY *= inverseDirection;
        const muscleRoll = Math.sin(articulatedBlink * Math.PI);
        articulatedX += directionY * (dot.blinkFlex ?? 0) * muscleRoll + directionX * (dot.blinkCurl ?? 0) * muscleRoll;
        articulatedY -= directionX * (dot.blinkFlex ?? 0) * muscleRoll - directionY * (dot.blinkCurl ?? 0) * muscleRoll;
        baseX = mixNumber(focusedX, articulatedX, formation);
        baseY = mixNumber(focusedY, articulatedY, formation);
      } else {
        const layerStart = dot.layer === "sclera" ? 0.56 : dot.layer === "iris" ? 0.38 : 0.43;
        const particleDelay = dot.phase / (Math.PI * 2) * (dot.layer === "sclera" ? 0.055 : 0.075);
        formation = smoothUnit((progress - layerStart - particleDelay) / (dot.layer === "sclera" ? 0.22 : 0.24));
        baseX = mixNumber(focusedX, dot.x, formation);
        baseY = mixNumber(focusedY, dot.y, formation);
      }

      const phaseUnit = dot.phase / (Math.PI * 2);
      const baselineMode = frame.dissolveDesign === "baseline";
      const unweaveMode = frame.dissolveDesign === "unweave";
      const solarMode = frame.dissolveDesign === "solar-wind";
      const afterimageMode = frame.dissolveDesign === "afterimage";
      const livingMode = frame.dissolveDesign === "living-current";
      const rawStructuralAngle = lid
        ? Math.atan2(dot.sinFlowPhase ?? 0, dot.cosFlowPhase ?? 1)
        : Math.atan2(dot.y - frame.centerY, dot.x - frame.centerX);
      const structuralPhase = ((rawStructuralAngle / (Math.PI * 2)) % 1 + 1) % 1;
      const coherentPhase = mixNumber(structuralPhase, phaseUnit, lid ? 0.12 : 0.28);
      const anatomyOrder = lid
        ? ((dot.revealAt ?? 0.31) - 0.23) * 1.45 + (dot.blinkDelay ?? 0) * 0.52
        : dot.layer === "sclera" ? 0.34 + coherentPhase * 0.16
        : dot.layer === "iris" ? coherentPhase * 0.18
        : 0.08 + coherentPhase * 0.12;
      const startSpread = baselineMode
        ? phaseUnit * (lid ? 0.12 : 0.08)
        : afterimageMode
          ? anatomyOrder * 0.20 + phaseUnit * 0.04
          : anatomyOrder * 0.24 + phaseUnit * 0.035;
      const exitMoveBase = baselineMode ? (lid ? 0.28 : 0.1)
        : lid ? 0.245
        : dot.layer === "galaxy" ? 0.055
        : dot.layer === "iris" ? 0.075
        : 0.13;
      const exitMoveStart = exitMoveBase + startSpread;
      const exitMove = smoothUnit((frame.exitProgress - exitMoveStart) / Math.max(0.001, 0.94 - exitMoveStart));
      const normalX = directionY;
      const normalY = -directionX;
      const tissueTangentX = lid ? directionX : directionX * 0.28 - directionY * 0.96;
      const tissueTangentY = lid ? directionY : directionY * 0.28 + directionX * 0.96;
      const tissueTangentLength = Math.max(0.001, Math.hypot(tissueTangentX, tissueTangentY));
      const filamentSign = Math.sin(coherentPhase * Math.PI * 2) > 0 ? 1 : -1;
      const unweaveSweepX = tissueTangentX / tissueTangentLength * frame.irisR * (0.72 + coherentPhase * 1.62)
        + normalX * frame.irisR * filamentSign * (0.12 + (dot.cosPhase ?? 1) * 0.18);
      const unweaveSweepY = tissueTangentY / tissueTangentLength * frame.irisR * (0.72 + coherentPhase * 1.62)
        + normalY * frame.irisR * filamentSign * (0.12 + (dot.cosPhase ?? 1) * 0.18);
      const windX = 0.9635;
      const windY = -0.2698;
      const windNormalX = -windY;
      const windNormalY = windX;
      const windBand = Math.sin(coherentPhase * Math.PI * 6 + (dot.sinPhase ?? 0) * 0.62);
      const solarSweepX = windX * frame.irisR * (1.75 + coherentPhase * 2.65)
        + windNormalX * frame.irisR * (windBand * 0.62 + (dot.cosPhase ?? 1) * 0.22);
      const solarSweepY = windY * frame.irisR * (1.75 + coherentPhase * 2.65)
        + windNormalY * frame.irisR * (windBand * 0.62 + (dot.cosPhase ?? 1) * 0.22);
      const baselineSweepX = (phaseUnit - 0.38) * frame.irisR * 1.75
        + (dot.cosPhase ?? 1) * frame.irisR * 0.38;
      const baselineSweepY = ((dot.sinPhase ?? 0) * 0.72 - 0.15 - (phaseUnit - 0.5) * 0.22) * frame.irisR;
      const windTakeover = smoothUnit((frame.exitProgress - 0.48) / 0.28);
      let designedSweepX = baselineSweepX;
      let designedSweepY = baselineSweepY;
      if (unweaveMode) {
        designedSweepX = unweaveSweepX;
        designedSweepY = unweaveSweepY;
      } else if (solarMode) {
        designedSweepX = solarSweepX;
        designedSweepY = solarSweepY;
      } else if (afterimageMode) {
        designedSweepX = mixNumber(unweaveSweepX * 0.48, solarSweepX * 0.62, windTakeover);
        designedSweepY = mixNumber(unweaveSweepY * 0.48, solarSweepY * 0.62, windTakeover);
      } else if (livingMode) {
        designedSweepX = mixNumber(unweaveSweepX, solarSweepX, windTakeover);
        designedSweepY = mixNumber(unweaveSweepY, solarSweepY, windTakeover);
      }
      const latentMemory = baselineMode ? 1
        : unweaveMode ? 0.18
        : solarMode ? 0.32
        : afterimageMode ? 0.24
        : 0.25;
      const releaseAnchorX = mixNumber(dot.x, dot.latentX ?? dot.x, latentMemory);
      const releaseAnchorY = mixNumber(dot.y, dot.latentY ?? dot.y, latentMemory);
      const exitTargetX = releaseAnchorX + designedSweepX;
      const exitTargetY = releaseAnchorY + designedSweepY;
      const exitVectorX = exitTargetX - baseX;
      const exitVectorY = exitTargetY - baseY;
      const exitVectorLength = Math.max(0.001, Math.hypot(exitVectorX, exitVectorY));
      const blendedDirectionX = mixNumber(directionX, exitVectorX / exitVectorLength, exitMove * 0.78);
      const blendedDirectionY = mixNumber(directionY, exitVectorY / exitVectorLength, exitMove * 0.78);
      const blendedDirectionLength = Math.max(0.001, Math.hypot(blendedDirectionX, blendedDirectionY));
      directionX = blendedDirectionX / blendedDirectionLength;
      directionY = blendedDirectionY / blendedDirectionLength;
      baseX = mixNumber(baseX, exitTargetX, exitMove);
      baseY = mixNumber(baseY, exitTargetY, exitMove);
      const exitFadeStart = baselineMode
        ? (lid ? 0.36 : 0.08) + phaseUnit * (lid ? 0.12 : 0.06)
        : afterimageMode
          ? (lid ? 0.53 : 0.19) + anatomyOrder * 0.16
          : (lid ? 0.46 : 0.15) + anatomyOrder * 0.20;
      const exitVisibility = 1 - smoothUnit(
        (frame.exitProgress - exitFadeStart) / Math.max(0.001, 1 - exitFadeStart),
      );
      const energyCarrier = smoothUnit((dot.alpha - 0.5) / 0.4)
        * smoothUnit((phaseUnit - 0.42) / 0.48);
      const energyBloom = baselineMode ? 0 : Math.sin(
        smoothUnit((frame.exitProgress - exitMoveStart) / 0.16) * Math.PI,
      ) * (afterimageMode ? 0.10 : 0.16) * mixNumber(0.18, 1, energyCarrier);

      const latentAmount = 1 - formation;
      const orbitGain = latentAmount * mixNumber(7.5, 2.2, observationFocus);
      baseX += (Math.sin(frame.time * 0.00028) * (dot.cosPhase ?? 1) + Math.cos(frame.time * 0.00028) * (dot.sinPhase ?? 0)) * orbitGain;
      baseY += (Math.cos(frame.time * 0.00031) * (dot.cosPhase ?? 1) - Math.sin(frame.time * 0.00031) * (dot.sinPhase ?? 0)) * orbitGain;

      const scale = iris ? frame.irisScale : frame.lidScale;
      const parallax = iris ? 1 : 0.22;
      const parallaxDamping = 1 - frame.blinkClosure * 0.78;
      const eyeRoll = iris ? -frame.irisR * 0.075 * frame.blinkClosure : 0;
      let x = frame.centerX + (baseX - frame.centerX) * scale + frame.pointerX * parallax * parallaxDamping + Math.sin(frame.time * 0.00028 + dot.phase) * 0.7;
      let y = frame.centerY + (baseY - frame.centerY) * scale + frame.pointerY * parallax * parallaxDamping + eyeRoll + Math.cos(frame.time * 0.00031 + dot.phase) * 0.5;
      const forwardFlow = flowSin * (dot.cosFlowPhase ?? 1) - flowCos * (dot.sinFlowPhase ?? 0);
      const reverseFlow = flowSin * (dot.cosFlowPhase ?? 1) + flowCos * (dot.sinFlowPhase ?? 0);
      const flowWave = mixNumber(forwardFlow, reverseFlow, frame.flowReverse);
      const flowPulse = smoothUnit((0.5 + flowWave * 0.5 - 0.28) / 0.72);
      if (lid) {
        const flowMotion = (dot.flowStrength ?? 0) * frame.muscleFlow * (1 - articulatedBlink * 0.34);
        x += directionX * flowWave * flowMotion + directionY * (flowPulse - 0.46) * flowMotion * 0.24;
        y += directionY * flowWave * flowMotion - directionX * (flowPulse - 0.46) * flowMotion * 0.24;
      }
      const twinkle = 0.94 + Math.sin(frame.time * 0.00055 + dot.phase) * 0.06;
      const layerGain = iris ? frame.irisGlow : lid ? 1.18 : 1;
      const lidMaterialReveal = smoothUnit(formation / 0.82);
      const revealGain = lid ? lidMaterialReveal : formation * frame.interiorReveal;
      const flowLift = lid ? 1 + flowPulse * (dot.flowGain ?? 0) * frame.muscleFlow * (0.72 + articulatedBlink * 0.28) : 1;
      const opticalGain = 1 + (1 - frame.particleScale) * 0.42;
      const alpha = Math.min(1, dot.alpha * frame.brightness * layerGain * twinkle * revealGain * (lid ? 1 + articulatedBlink * 0.16 : 1) * flowLift * opticalGain) * exitVisibility * (1 + energyBloom * 0.42);
      if (alpha <= 0.001) continue;
      const colorIndex = dot.colorIndex ?? 0;
      const color = baselineMode
        ? (PARTICLE_COLOR_CSS[colorIndex] ?? PARTICLE_COLOR_CSS[0])
        : migratedParticleColor(
          colorIndex,
          coherentPhase,
          frame.exitProgress,
          exitMoveStart,
          afterimageMode ? 0.44 : livingMode ? 0.34 : solarMode ? 0.28 : 0.22,
        );
      const sparkle = smoothUnit((dot.alpha - 0.48) / 0.42) * smoothUnit((phaseUnit - 0.7) / 0.28);
      const materialSparkle = Math.max(sparkle, energyCarrier * (baselineMode ? 0 : 0.82));
      const pointScale = mixNumber(frame.particleScale, 1, materialSparkle);
      const streakWidthScale = mixNumber(frame.particleScale, 1, sparkle * 0.72);
      const baseLengthScale = frame.particleScale - (1 - frame.particleScale) * 0.12;
      const brightLengthScale = Math.min(1, frame.particleScale + 0.08);
      const streakLengthScale = mixNumber(baseLengthScale, brightLengthScale, sparkle);
      context.globalAlpha = alpha;
      if (dot.shape === "point") {
        if (fillColor !== color) {
          fillColor = color;
          context.fillStyle = color;
        }
        context.beginPath();
        context.arc(x, y, Math.max(0.26 * pointScale, dot.size * 0.53 * pointScale) * (1 + energyBloom - exitMove * (baselineMode ? 0.18 : 0.46)), 0, Math.PI * 2);
        context.fill();
      } else {
        if (strokeColor !== color) {
          strokeColor = color;
          context.strokeStyle = color;
        }
        const filamentStretch = baselineMode ? 0.55 : unweaveMode ? 1.55 : solarMode ? 1.18 : afterimageMode ? 0.94 : 1.72;
        const length = dot.length * (dot.layer === "iris" ? 1 + frame.irisGlow * 0.08 : 1) * (0.68 + formation * 0.32) * streakLengthScale * (1 + exitMove * filamentStretch);
        const materialWidth = baselineMode ? 1 : mixNumber(0.82, 1, energyCarrier);
        context.lineWidth = Math.max(0.34 * streakWidthScale, dot.size * 0.66 * streakWidthScale) * materialWidth;
        context.beginPath();
        context.moveTo(x - directionX * length * 0.5, y - directionY * length * 0.5);
        context.lineTo(x + directionX * length * 0.5, y + directionY * length * 0.5);
        context.stroke();
      }
    }
  }

  private drawGlobe(context: CanvasRenderingContext2D, frame: EyeRenderFrame) {
    const scale = frame.earthScale * frame.irisScale;
    const centerX = frame.centerX + frame.eyeW * frame.earthX + frame.pointerX * EARTH_GAZE_PARALLAX;
    const centerY = frame.centerY + frame.eyeH * frame.earthY + frame.pointerY * EARTH_GAZE_PARALLAX;
    const radiusX = frame.eyeW * 0.53 * scale;
    const radiusY = frame.eyeW * 0.355 * scale;
    const corneaBasis = writeCorneaBasis(frame, centerX, centerY, this.corneaBasis);
    const gain = frame.earth * frame.brightness;
    context.globalCompositeOperation = "lighter";

    const viewLon = 104 * Math.PI / 180 + frame.time * 0.000012 * frame.globeSpeed;
    const viewSin = Math.sin(viewLon);
    const viewCos = Math.cos(viewLon);
    const tilt = -0.22;
    const tiltSin = Math.sin(tilt);
    const tiltCos = Math.cos(tilt);
    let fillColor = "";
    for (const dot of this.globe) {
      const atmosphere = (dot.kindGain ?? 1) < 0;
      let x3: number;
      let yTilted: number;
      let zTilted: number;
      if (atmosphere) {
        x3 = dot.cosLat ?? 1;
        yTilted = dot.sinLat ?? 0;
        zTilted = 0.018;
      } else {
        const sinRelativeLon = (dot.sinLon ?? 0) * viewCos - (dot.cosLon ?? 1) * viewSin;
        const cosRelativeLon = (dot.cosLon ?? 1) * viewCos + (dot.sinLon ?? 0) * viewSin;
        x3 = (dot.cosLat ?? 1) * sinRelativeLon;
        const y3 = dot.sinLat ?? 0;
        const z3 = (dot.cosLat ?? 1) * cosRelativeLon;
        yTilted = y3 * tiltCos - z3 * tiltSin;
        zTilted = y3 * tiltSin + z3 * tiltCos;
      }
      if (zTilted <= 0) continue;
      const rightQuarter = smoothUnit((x3 + 0.52) / 0.54);
      const upperQuarter = smoothUnit((yTilted + 0.22) / 0.34);
      const crop = rightQuarter * upperQuarter;
      if (crop <= 0.005) continue;
      const particleKind = Math.abs(dot.kindGain ?? 1);
      const nightLight = particleKind > 2.4;
      const coastSignal = !nightLight && particleKind > 1.08;
      const phaseUnit = ((dot.sinPhase ?? 0) + 1) * 0.5;
      const resolveDelay = atmosphere
        ? 0
        : nightLight
          ? 0.035 + phaseUnit * 0.055
          : coastSignal
            ? 0.075 + phaseUnit * 0.065
            : 0.14 + phaseUnit * 0.075;
      const resolveEnd = atmosphere ? 0.48 : 0.94;
      const reflectionResolve = smoothUnit((frame.earthReveal - resolveDelay) / Math.max(0.001, resolveEnd - resolveDelay));
      if (reflectionResolve <= 0.001) continue;
      const globeLocalX = x3 * radiusX;
      const globeLocalY = -yTilted * radiusY;
      const localBottomness = clampUnit(globeLocalY / Math.max(1, radiusY) * 0.5 + 0.5);
      const kindDelay = atmosphere ? -0.07 : nightLight ? -0.025 : coastSignal ? 0.018 : particleKind < 0.3 ? 0.13 : 0.075;
      const grainOffset = ((phaseUnit - 0.5) * 0.095 + (dot.cosPhase ?? 1) * 0.032) * frame.earthGrain;
      const sweepThreshold = mixNumber(0.7, 0.045, localBottomness) + kindDelay + grainOffset + x3 * x3 * 0.038;
      const sweepWindow = 0.19 + frame.earthGrain * 0.028;
      const sweepPhase = clampUnit((frame.earthReveal - sweepThreshold) / Math.max(0.001, sweepWindow));
      const surfaceSweep = smoothUnit(sweepPhase);
      if (surfaceSweep <= 0.001) continue;
      const arrivalPulse = Math.sin(sweepPhase * Math.PI);
      const horizonAffinity = atmosphere ? 1 : nightLight ? 0.82 : coastSignal ? 0.58 : particleKind < 0.3 ? 0.12 : 0.22;
      const horizonX = globeLocalX * 0.62;
      const horizonY = -radiusY * 0.12 + globeLocalY * 0.045;
      const arrivalX = mixNumber(globeLocalX, horizonX, horizonAffinity);
      const arrivalY = mixNumber(globeLocalY, horizonY, horizonAffinity);
      const liftClass = atmosphere ? 1.08 : nightLight ? 1 : coastSignal ? 0.68 : 0.24;
      const localX = mixNumber(arrivalX, globeLocalX, reflectionResolve);
      const localY = mixNumber(arrivalY, globeLocalY, reflectionResolve) + radiusY * 0.064 * frame.earthLift * liftClass * (1 - surfaceSweep);
      const positionX = centerX + corneaBasis[0] * localX + corneaBasis[2] * localY;
      const positionY = centerY + corneaBasis[1] * localX + corneaBasis[3] * localY;
      const shimmerWave = Math.sin(frame.time * 0.00062 + dot.phase);
      const shimmer = particleKind > 2.4 ? 0.94 + shimmerWave * 0.03 : particleKind > 1.1 ? 0.9 + shimmerWave * 0.05 : 0.82 + shimmerWave * 0.08;
      const limb = 1 - smoothUnit((zTilted - 0.035) / 0.305);
      const visibility = atmosphere ? 1.18 : 0.28 + zTilted * 0.44 + limb * 0.58;
      const arrivalGain = 1 + arrivalPulse * (atmosphere ? 0.42 : nightLight ? 0.82 : coastSignal ? 0.3 : 0.08);
      const opticalGain = 1 + (1 - frame.particleScale) * 0.38;
      const alpha = Math.min(1, dot.alpha * visibility * particleKind * gain * shimmer * crop * reflectionResolve * surfaceSweep * arrivalGain * opticalGain);
      const color = GLOBE_COLOR_CSS[dot.colorIndex ?? 0] ?? GLOBE_COLOR_CSS[0];
      if (fillColor !== color) {
        fillColor = color;
        context.fillStyle = color;
      }
      context.globalAlpha = alpha;
      context.beginPath();
      const arrivalScale = 1 + arrivalPulse * (nightLight ? 0.34 : atmosphere ? 0.16 : 0.06);
      const brightPreservation = nightLight ? 0.82 : coastSignal ? 0.44 : atmosphere ? 0.28 : 0;
      const opticalScale = mixNumber(frame.particleScale, 1, brightPreservation);
      context.arc(positionX, positionY, Math.max(0.34 * opticalScale, dot.size * (atmosphere ? 0.78 : 0.62) * arrivalScale * opticalScale), 0, Math.PI * 2);
      context.fill();
    }
  }
}
