import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { EyeParticleRenderer, type EyeRenderFrame } from "./EyeParticleRenderer";
import { EARTH_COAST_COORDINATES, EARTH_GEOGRAPHY_MAX_DETAIL, EARTH_LAND_COORDINATES, EARTH_LIGHT_COORDINATES } from "./earthGeographyData";
import { FINAL_EYE_ENTRANCE_SECONDS } from "../flow/finalSceneTiming";
import { DEFAULT_DISSOLVE_DESIGN, type DissolveDesign } from "../flow/dissolveDesign";
import { particleVisualScaleForViewport } from "../engine/core/constants";
import { runtimeFrameTelemetry } from "../performance/runtimeTelemetry";
import "./ClosingEye.css";

type Dot = {
  x: number;
  y: number;
  angle: number;
  length: number;
  size: number;
  alpha: number;
  phase: number;
  color: string;
  layer: "lid" | "sclera" | "iris" | "galaxy";
  shape: "point" | "streak";
  closeX?: number;
  closeY?: number;
  closeAngle?: number;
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
  flowPhase?: number;
  flowStrength?: number;
  flowGain?: number;
  sinFlowPhase?: number;
  cosFlowPhase?: number;
  colorIndex?: number;
};

type GlobeDot = {
  lat: number;
  lon: number;
  size: number;
  alpha: number;
  phase: number;
  color: string;
  kind: "land" | "coast" | "light" | "ocean" | "grid" | "scan" | "atmosphere";
  sinLat?: number;
  cosLat?: number;
  sinLon?: number;
  cosLon?: number;
  sinPhase?: number;
  cosPhase?: number;
  colorIndex?: number;
  kindGain?: number;
};

type Config = {
  detail: number;
  brightness: number;
  breath: number;
  breathDuration: number;
  muscleFlow: number;
  flowSpeed: number;
  irisGlow: number;
  earth: number;
  globeSpeed: number;
  earthX: number;
  earthY: number;
  earthScale: number;
  earthLift: number;
  earthGrain: number;
  blinkPose: number;
  blinkDuration: number;
  entranceDuration: number;
};

type EntranceMode = "auto" | "scrub";

const ENTRANCE_STAGES = [
  { id: "field", label: "00 / LATENT FIELD", progress: 0.03 },
  { id: "focus", label: "01 / OBSERVATION FOCUS", progress: 0.16 },
  { id: "canthus", label: "02 / CANTHUS STITCH", progress: 0.3 },
  { id: "iris", label: "03 / IRIS COLLAPSE", progress: 0.49 },
  { id: "surface", label: "04 / CORNEAL SURFACE", progress: 0.63 },
  { id: "earth", label: "05 / EARTH REFLECTION", progress: 0.8 },
  { id: "alive", label: "06 / ALIVE", progress: 0.995 },
] as const;

function entranceStageAt(progress: number) {
  if (progress < 0.08) return ENTRANCE_STAGES[0];
  if (progress < 0.23) return ENTRANCE_STAGES[1];
  if (progress < 0.38) return ENTRANCE_STAGES[2];
  if (progress < 0.56) return ENTRANCE_STAGES[3];
  if (progress < 0.72) return ENTRANCE_STAGES[4];
  if (progress < 0.88) return ENTRANCE_STAGES[5];
  return ENTRANCE_STAGES[6];
}

function ocularBreathEnvelope(phase: number) {
  if (phase < 0.34) return smootherStep(phase / 0.34);
  if (phase < 0.46) return 1 - smootherStep((phase - 0.34) / 0.12) * 0.06;
  if (phase < 0.84) return 0.94 * (1 - smootherStep((phase - 0.46) / 0.38));
  return 0;
}

function ocularBreathStage(phase: number) {
  if (phase < 0.34) return "inhale / gather";
  if (phase < 0.46) return "focus / hold";
  if (phase < 0.84) return "exhale / release";
  return "rest / listen";
}

type Vec2 = { x: number; y: number };

type EyeGeometry = {
  outer: Vec2;
  inner: Vec2;
  upperC1: Vec2;
  upperC2: Vec2;
  lowerC1: Vec2;
  lowerC2: Vec2;
};

const OUTER = ["240,238,233", "217,119,87", "167,139,255"];
const IRIS = ["240,238,233", "217,119,87", "167,139,255", "83,168,255", "69,92,255", "207,84,255"];
const PARTICLE_COLOR_INDEX = new Map(IRIS.map((color, index) => [color, index]));
const GLOBE_COLORS = ["240,238,233", "83,168,255", "167,139,255", "69,92,255", "217,119,87"];
const GLOBE_COLOR_INDEX = new Map(GLOBE_COLORS.map((color, index) => [color, index]));
const GAZE_HORIZONTAL_REACH = 0.1;
const GAZE_VERTICAL_REACH = 0.07;
const GAZE_RESPONSE_PER_MS = 0.00245;

function seeded(seed: number) {
  let value = seed >>> 0;
  return () => {
    value = (value * 1664525 + 1013904223) >>> 0;
    return value / 4294967296;
  };
}

function pick(rand: () => number, colors: string[]) {
  return colors[Math.floor(rand() * colors.length)] ?? colors[0];
}

function clamp01(value: number) {
  return Math.max(0, Math.min(1, value));
}

function pointerAxis(position: number, center: number, extent: number) {
  const availableDistance = position < center ? center : extent - center;
  return Math.max(-1, Math.min(1, (position - center) / Math.max(1, availableDistance)));
}

function lerp(a: number, b: number, amount: number) {
  return a + (b - a) * amount;
}

function smootherStep(value: number) {
  const t = clamp01(value);
  return t * t * t * (t * (t * 6 - 15) + 10);
}

function cubicPoint(p0: Vec2, p1: Vec2, p2: Vec2, p3: Vec2, t: number): Vec2 {
  const mt = 1 - t;
  const a = mt * mt * mt;
  const b = 3 * mt * mt * t;
  const c = 3 * mt * t * t;
  const d = t * t * t;
  return { x: p0.x * a + p1.x * b + p2.x * c + p3.x * d, y: p0.y * a + p1.y * b + p2.y * c + p3.y * d };
}

function cubicTangent(p0: Vec2, p1: Vec2, p2: Vec2, p3: Vec2, t: number): Vec2 {
  const mt = 1 - t;
  return {
    x: 3 * mt * mt * (p1.x - p0.x) + 6 * mt * t * (p2.x - p1.x) + 3 * t * t * (p3.x - p2.x),
    y: 3 * mt * mt * (p1.y - p0.y) + 6 * mt * t * (p2.y - p1.y) + 3 * t * t * (p3.y - p2.y),
  };
}

function makeEyeGeometry(cx: number, cy: number, eyeW: number, eyeH: number): EyeGeometry {
  return {
    // The left/outer canthus sits slightly higher and carries the long taper.
    outer: { x: cx - eyeW * 0.505, y: cy - eyeH * 0.038 },
    // The right/inner canthus is shorter, rounder and slightly lower.
    inner: { x: cx + eyeW * 0.468, y: cy + eyeH * 0.04 },
    upperC1: { x: cx - eyeW * 0.335, y: cy - eyeH * 0.59 },
    upperC2: { x: cx + eyeW * 0.095, y: cy - eyeH * 0.49 },
    // These controls run from inner back to outer in the closed aperture path.
    lowerC1: { x: cx + eyeW * 0.245, y: cy + eyeH * 0.285 },
    lowerC2: { x: cx - eyeW * 0.31, y: cy + eyeH * 0.455 },
  };
}

function eyeLayoutForViewport(width: number, height: number) {
  const portraitMobile = width < 760 && width <= height;
  if (portraitMobile) {
    return {
      cx: width * 0.5,
      cy: height * 0.34,
      eyeW: Math.min(width * 0.84, height * 1.16),
    };
  }
  if (height < 520) {
    return {
      cx: width * 0.30,
      cy: height * 0.46,
      eyeW: Math.min(width * 0.52, height * 1.05),
    };
  }
  return {
    cx: width * 0.345,
    cy: height * 0.46,
    eyeW: Math.min(width * 0.58, height * 1.16),
  };
}

function upperEyePoint(eye: EyeGeometry, t: number) {
  return cubicPoint(eye.outer, eye.upperC1, eye.upperC2, eye.inner, t);
}

function lowerEyePoint(eye: EyeGeometry, t: number) {
  return cubicPoint(eye.outer, eye.lowerC2, eye.lowerC1, eye.inner, t);
}

function writeBlinkGeometry(eye: EyeGeometry, closure: number, target: EyeGeometry): EyeGeometry {
  const amount = smootherStep(closure);

  // A real blink is led by the upper lid. The contact seam therefore sits
  // closer to the lower lid instead of splitting the aperture in half.
  const seamC1X = lerp(eye.upperC1.x, eye.lowerC2.x, 0.72);
  const seamC1Y = lerp(eye.upperC1.y, eye.lowerC2.y, 0.72);
  const seamC2X = lerp(eye.upperC2.x, eye.lowerC1.x, 0.72);
  const seamC2Y = lerp(eye.upperC2.y, eye.lowerC1.y, 0.72);
  const upperOuterAmount = smootherStep((closure - 0.012) / 0.988);
  const upperInnerAmount = smootherStep((closure - 0.045) / 0.955);
  const lowerOuterAmount = smootherStep((closure - 0.105) / 0.895);
  const lowerInnerAmount = smootherStep((closure - 0.13) / 0.87);
  const muscleRoll = Math.sin(amount * Math.PI);
  const spanX = eye.inner.x - eye.outer.x;
  const spanY = Math.max(1, eye.lowerC2.y - eye.upperC1.y);

  target.outer.x = eye.outer.x;
  target.outer.y = eye.outer.y;
  target.inner.x = eye.inner.x;
  target.inner.y = eye.inner.y;
  target.upperC1.x = lerp(eye.upperC1.x, seamC1X, upperOuterAmount);
  target.upperC1.y = lerp(eye.upperC1.y, seamC1Y, upperOuterAmount);
  target.upperC2.x = lerp(eye.upperC2.x, seamC2X, upperInnerAmount);
  target.upperC2.y = lerp(eye.upperC2.y, seamC2Y, upperInnerAmount);
  target.lowerC1.x = lerp(eye.lowerC1.x, seamC2X, lowerInnerAmount);
  target.lowerC1.y = lerp(eye.lowerC1.y, seamC2Y, lowerInnerAmount);
  target.lowerC2.x = lerp(eye.lowerC2.x, seamC1X, lowerOuterAmount);
  target.lowerC2.y = lerp(eye.lowerC2.y, seamC1Y, lowerOuterAmount);

  // During a slow blink the upper lid rolls over the cornea instead of
  // translating as one rigid curve. The canthi remain fixed while the two
  // control regions arrive a few milliseconds apart.
  target.upperC1.x += spanX * 0.007 * muscleRoll;
  target.upperC1.y += spanY * 0.025 * muscleRoll;
  target.upperC2.x -= spanX * 0.011 * muscleRoll;
  target.upperC2.y += spanY * 0.038 * muscleRoll;
  target.lowerC1.x -= spanX * 0.004 * muscleRoll;
  target.lowerC1.y -= spanY * 0.009 * muscleRoll;
  target.lowerC2.x += spanX * 0.003 * muscleRoll;
  target.lowerC2.y -= spanY * 0.006 * muscleRoll;
  return target;
}

function makeBlinkGeometry(eye: EyeGeometry, closure: number): EyeGeometry {
  return writeBlinkGeometry(eye, closure, {
    outer: { ...eye.outer },
    inner: { ...eye.inner },
    upperC1: { ...eye.upperC1 },
    upperC2: { ...eye.upperC2 },
    lowerC1: { ...eye.lowerC1 },
    lowerC2: { ...eye.lowerC2 },
  });
}

function applyOcularBreathGeometry(
  target: EyeGeometry,
  eyeW: number,
  eyeH: number,
  envelope: number,
  inhaleDrive: number,
  exhaleDrive: number,
  focusPulse: number,
  motion: number,
  blinkClosure: number,
) {
  const articulation = motion * (1 - blinkClosure * 0.88);
  if (articulation <= 0.0001) return;
  const aperture = eyeH * (envelope * 0.0062 + inhaleDrive * 0.0018 - exhaleDrive * 0.0016) * articulation;
  target.upperC1.y -= aperture * 1.08;
  target.upperC2.y -= aperture * 0.92;
  target.lowerC1.y += aperture * 0.34;
  target.lowerC2.y += aperture * 0.42;

  const canthusTension = eyeW * (focusPulse * 0.00135 + envelope * 0.00042) * articulation;
  target.outer.x -= canthusTension;
  target.outer.y -= canthusTension * 0.08;
  target.inner.x += canthusTension * 0.48;
  target.inner.y += canthusTension * 0.05;
  target.upperC1.x -= canthusTension * 0.34;
  target.upperC2.x += canthusTension * 0.12;
}

function blinkPulse(time: number, startedAt: number, durationSeconds: number) {
  const elapsed = time - startedAt;
  const duration = Math.max(380, durationSeconds * 1000);
  const closeEnd = duration * 0.29;
  const holdEnd = duration * 0.4;
  if (elapsed < 0 || elapsed > duration) return 0;
  if (elapsed < closeEnd) return smootherStep(elapsed / closeEnd);
  if (elapsed < holdEnd) return 1;
  return 1 - smootherStep((elapsed - holdEnd) / (duration - holdEnd));
}

let earthGeographyCache: { land: Int16Array; coast: Int16Array; lights: Int16Array } | null = null;

function decodeEarthCoordinates(encoded: string) {
  const binary = atob(encoded);
  const coordinates = new Int16Array(binary.length / 2);
  for (let index = 0; index < coordinates.length; index += 1) {
    coordinates[index] = binary.charCodeAt(index * 2) | binary.charCodeAt(index * 2 + 1) << 8;
  }
  return coordinates;
}

function getEarthGeography() {
  if (!earthGeographyCache) {
    earthGeographyCache = {
      land: decodeEarthCoordinates(EARTH_LAND_COORDINATES),
      coast: decodeEarthCoordinates(EARTH_COAST_COORDINATES),
      lights: decodeEarthCoordinates(EARTH_LIGHT_COORDINATES),
    };
  }
  return earthGeographyCache;
}

type ClosingEyeProps = {
  active?: boolean;
  sessionId?: number;
  exitProgress?: number;
  startSettled?: boolean;
  dissolveDesign?: DissolveDesign;
  entranceProgress?: number;
  progressSource?: () => { entranceProgress?: number; exitProgress: number; sceneOpacity?: number };
};

export default function ClosingEye({
  active = true,
  sessionId = 0,
  exitProgress = 0,
  startSettled = false,
  dissolveDesign = DEFAULT_DISSOLVE_DESIGN,
  entranceProgress,
  progressSource,
}: ClosingEyeProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rendererLabelRef = useRef<HTMLSpanElement>(null);
  const performanceRef = useRef<HTMLSpanElement>(null);
  const entranceTimelineRef = useRef<HTMLInputElement>(null);
  const entranceStageRef = useRef<HTMLSpanElement>(null);
  const entranceProgressRef = useRef<HTMLOutputElement>(null);
  const earthRevealRef = useRef<HTMLOutputElement>(null);
  const breathStageRef = useRef<HTMLOutputElement>(null);
  const entranceModeRef = useRef<EntranceMode>("auto");
  const entranceScrubRef = useRef(0);
  const lastEntranceProgressRef = useRef(0);
  const exitProgressRef = useRef(exitProgress);
  const externalEntranceProgressRef = useRef(entranceProgress);
  const progressSourceRef = useRef(progressSource);
  const dissolveDesignRef = useRef(dissolveDesign);
  const startSettledRef = useRef(startSettled);
  const activeRef = useRef(active);
  const runtimeRef = useRef<{
    start: () => void;
    stop: () => void;
    resetSession: () => void;
    rebuild: () => void;
  } | null>(null);
  const configRef = useRef<Config>({ detail: 1, brightness: 1.15, breath: 1, breathDuration: 9.6, muscleFlow: 1, flowSpeed: 0.85, irisGlow: 1, earth: 1.55, globeSpeed: 1, earthX: -0.405, earthY: 0.54, earthScale: 1.05, earthLift: 1, earthGrain: 1, blinkPose: 0, blinkDuration: 0.68, entranceDuration: FINAL_EYE_ENTRANCE_SECONDS });
  const pausedRef = useRef(false);
  const blinkRequestRef = useRef(0);
  const [detail, setDetail] = useState(1);
  const [brightness, setBrightness] = useState(1.15);
  const [breath, setBreath] = useState(1);
  const [breathDuration, setBreathDuration] = useState(9.6);
  const [muscleFlow, setMuscleFlow] = useState(1);
  const [flowSpeed, setFlowSpeed] = useState(0.85);
  const [irisGlow, setIrisGlow] = useState(1);
  const [earth, setEarth] = useState(1.55);
  const [globeSpeed, setGlobeSpeed] = useState(1);
  const [earthX, setEarthX] = useState(-0.405);
  const [earthY, setEarthY] = useState(0.54);
  const [earthScale, setEarthScale] = useState(1.05);
  const [earthLift, setEarthLift] = useState(1);
  const [earthGrain, setEarthGrain] = useState(1);
  const [blinkPose, setBlinkPose] = useState(0);
  const [blinkDuration, setBlinkDuration] = useState(0.68);
  const [entranceDuration, setEntranceDuration] = useState(FINAL_EYE_ENTRANCE_SECONDS);
  const [entranceMode, setEntranceMode] = useState<EntranceMode>("auto");
  const [paused, setPaused] = useState(false);
  const [reference, setReference] = useState(false);
  const [panel, setPanel] = useState(true);

  // Motion inputs must be current before the session layout effect runs. A
  // passive ref update can expose one retained-canvas frame from the previous
  // route when the studio switches between entry and exit choreography.
  activeRef.current = active;
  exitProgressRef.current = clamp01(exitProgress);
  externalEntranceProgressRef.current = entranceProgress;
  progressSourceRef.current = progressSource;
  dissolveDesignRef.current = dissolveDesign;
  startSettledRef.current = startSettled;

  useEffect(() => {
    configRef.current = { detail, brightness, breath, breathDuration, muscleFlow, flowSpeed, irisGlow, earth, globeSpeed, earthX, earthY, earthScale, earthLift, earthGrain, blinkPose, blinkDuration, entranceDuration };
  }, [detail, brightness, breath, breathDuration, muscleFlow, flowSpeed, irisGlow, earth, globeSpeed, earthX, earthY, earthScale, earthLift, earthGrain, blinkPose, blinkDuration, entranceDuration]);

  useEffect(() => {
    entranceModeRef.current = entranceMode;
  }, [entranceMode]);

  useEffect(() => {
    pausedRef.current = paused;
  }, [paused]);

  useEffect(() => {
    if (active) runtimeRef.current?.start();
    else runtimeRef.current?.stop();
  }, [active]);

  useLayoutEffect(() => {
    runtimeRef.current?.resetSession();
  }, [sessionId]);

  useEffect(() => {
    runtimeRef.current?.rebuild();
  }, [detail]);

  useEffect(() => {
    const canvas = canvasRef.current!;
    if (!canvas) return;
    const studioSearch = new URLSearchParams(window.location.search);
    const collectStudioTelemetry = import.meta.env.DEV && (
      window.location.pathname.endsWith("/transition-lab")
      || window.location.pathname.endsWith("/baseline")
      || studioSearch.has("mobile-preview")
    );
    const collectFrameTelemetry = collectStudioTelemetry;
    let renderer: ReturnType<typeof EyeParticleRenderer.create> = null;

    let width = 0;
    let height = 0;
    let dpr = 1;
    let baseEyeShape = makeEyeGeometry(0, 0, 1, 1);
    const animatedEyeShape = makeBlinkGeometry(baseEyeShape, 0);
    const renderFrame: EyeRenderFrame = {
      width: 0,
      height: 0,
      centerX: 0,
      centerY: 0,
      eyeW: 1,
      eyeH: 1,
      irisR: 1,
      eye: animatedEyeShape,
      time: 0,
      entranceProgress: 0,
      exitProgress: 0,
      introSettled: false,
      interiorReveal: 0,
      earthReveal: 0,
      pupilOpacity: 0,
      pupilSoftStart: 0.72,
      pupilScale: 1,
      blinkClosure: 0,
      lidScale: 1,
      irisScale: 1,
      pointerX: 0,
      pointerY: 0,
      brightness: 1.15,
      muscleFlow: 1,
      flowSpeed: 0.85,
      flowReverse: 0,
      irisGlow: 1,
      earth: 1.55,
      globeSpeed: 1,
      earthX: -0.405,
      earthY: 0.54,
      earthScale: 1.05,
      earthLift: 1,
      earthGrain: 1,
      particleScale: 1,
      dissolveDesign,
    };
    let lidPoints: Dot[] = [];
    let interiorPoints: Dot[] = [];
    let globePoints: GlobeDot[] = [];
    let raf = 0;
    let running = false;
    let resizeTimer = 0;
    let measuredWidth = -1;
    let measuredHeight = -1;
    let measuredDpr = -1;
    let freezeTime = 0;
    let lastTime = performance.now();
    let lastTickTime = lastTime;
    let lastSceneOpacity = -1;
    let pausedFrameDrawn = false;
    let fpsWindowStarted = lastTime;
    let fpsFrameCount = 0;
    let submitTimeTotal = 0;
    let lastStudioUpdateAt = 0;
    let pageVisible = !document.hidden;
    const pointer = { x: 0, y: 0, targetX: 0, targetY: 0 };
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let introStartedAt = performance.now();
    let blinkRand = seeded(91827);
    let observedBlinkRequest = blinkRequestRef.current;
    let blinkStartedAt = Number.NEGATIVE_INFINITY;
    let queuedBlinkAt = Number.POSITIVE_INFINITY;
    let nextBlinkAt = introStartedAt + configRef.current.entranceDuration * 1000 + 2400 + blinkRand() * 2200;
    let livingCycleStartedAt = Number.NaN;
    let exitWasActive = false;
    let exitClosureOrigin = 0;

    function rebuild() {
      const rand = seeded(40724);
      const config = configRef.current;
      const { cx, cy, eyeW } = eyeLayoutForViewport(width, height);
      const eyeH = eyeW * 0.54;
      const irisR = Math.min(eyeW * 0.205, eyeH * 0.43);
      const eyeShape = makeEyeGeometry(cx, cy, eyeW, eyeH);
      baseEyeShape = eyeShape;
      const closedEyeShape = makeBlinkGeometry(eyeShape, 1);
      const particleScale = particleVisualScaleForViewport(width, height);
      const densityScale = Math.max(0.72, Math.pow(particleScale, 1.35));
      const countScale = Math.max(0.42, config.detail * densityScale);
      const next: Dot[] = [];

      const lidCount = Math.round(3700 * countScale);
      for (let i = 0; i < lidCount; i += 1) {
        const upper = rand() < 0.58;
        const t = rand();
        const point = upper
          ? upperEyePoint(eyeShape, t)
          : lowerEyePoint(eyeShape, t);
        const closedPoint = upper
          ? upperEyePoint(closedEyeShape, t)
          : lowerEyePoint(closedEyeShape, t);
        const tangent = upper
          ? cubicTangent(eyeShape.outer, eyeShape.upperC1, eyeShape.upperC2, eyeShape.inner, t)
          : cubicTangent(eyeShape.outer, eyeShape.lowerC2, eyeShape.lowerC1, eyeShape.inner, t);
        const closedTangent = upper
          ? cubicTangent(closedEyeShape.outer, closedEyeShape.upperC1, closedEyeShape.upperC2, closedEyeShape.inner, t)
          : cubicTangent(closedEyeShape.outer, closedEyeShape.lowerC2, closedEyeShape.lowerC1, closedEyeShape.inner, t);
        const tangentLength = Math.max(1e-6, Math.hypot(tangent.x, tangent.y));
        const tx = tangent.x / tangentLength;
        const ty = tangent.y / tangentLength;
        const closedTangentLength = Math.max(1e-6, Math.hypot(closedTangent.x, closedTangent.y));
        const closedTx = closedTangent.x / closedTangentLength;
        const closedTy = closedTangent.y / closedTangentLength;
        const nx = upper ? ty : -ty;
        const ny = upper ? -tx : tx;
        const closedNx = upper ? closedTy : -closedTy;
        const closedNy = upper ? -closedTx : closedTx;
        const band = rand();
        const marginBand = band < 0.36;
        const volumeBand = band >= 0.36 && band < 0.8;
        const outward = marginBand
          ? 0.5 + Math.pow(rand(), 1.7) * 4
          : volumeBand
            ? 6 + Math.pow(rand(), 1.42) * eyeH * (upper ? 0.16 : 0.12)
            : eyeH * (upper ? 0.1 : 0.075) + Math.pow(rand(), 1.2) * eyeH * (upper ? 0.28 : 0.2);
        const along = (rand() - 0.5) * (marginBand ? 3 : volumeBand ? 9 : 18);
        const biologicalRipple = Math.sin(t * Math.PI * (upper ? 3.2 : 2.4) + rand() * 0.8) * (marginBand ? 0.8 : volumeBand ? 2.4 : 3.5);
        const x = point.x + nx * (outward + biologicalRipple) + tx * along;
        const y = point.y + ny * (outward + biologicalRipple) + ty * along;
        const closedOffsetScale = marginBand ? 0.56 : volumeBand ? 0.76 : 0.9;
        const closeX = closedPoint.x + closedNx * (outward + biologicalRipple) * closedOffsetScale + closedTx * along;
        const closeY = closedPoint.y + closedNy * (outward + biologicalRipple) * closedOffsetScale + closedTy * along;
        const latentPhase = rand() * Math.PI * 2;
        const latentX = x + (x - cx) * (0.17 + rand() * 0.12) + Math.cos(latentPhase) * eyeW * (0.035 + rand() * 0.055);
        const latentY = y + (y - cy) * (0.14 + rand() * 0.13) + Math.sin(latentPhase) * eyeH * (0.06 + rand() * 0.08);
        const outerFade = clamp01(t / 0.025);
        const innerFade = clamp01((1 - t) / (upper ? 0.042 : 0.052));
        const canthusFade = Math.min(outerFade, innerFade);
        const paletteRoll = rand();
        const color = paletteRoll < 0.54 ? OUTER[0] : paletteRoll < 0.9 ? OUTER[1] : OUTER[2];
        const shape = !marginBand && rand() > (volumeBand ? 0.82 : 0.48) ? "streak" : "point";
        const baseAlpha = marginBand ? 0.44 + rand() * 0.54 : volumeBand ? 0.16 + rand() * 0.5 : 0.1 + rand() * 0.32;
        next.push({
          x,
          y,
          angle: Math.atan2(ty, tx),
          length: shape === "streak" ? (volumeBand ? 2 + rand() * 4 : 3 + rand() * 8) : 0,
          size: marginBand ? 0.46 + rand() * 1.02 : volumeBand ? 0.4 + rand() * 1.2 : 0.35 + rand() * 0.95,
          alpha: baseAlpha * canthusFade,
          phase: rand() * Math.PI * 2,
          color,
          layer: "lid",
          shape,
          closeX,
          closeY,
          closeAngle: Math.atan2(closedTy, closedTx),
          blinkDelay: (upper ? 0.008 : 0.052) + Math.abs(t - 0.52) * (upper ? 0.058 : 0.078) + rand() * 0.018,
          blinkFlex: (upper ? 1 : -1) * (marginBand ? 0.55 : volumeBand ? 1.55 : 2.65) * (0.72 + rand() * 0.56),
          blinkCurl: (t - 0.5) * (upper ? 3.1 : 1.8) * (0.7 + rand() * 0.6),
          flowPhase: (upper ? 0.04 + t * 0.44 : 0.52 + (1 - t) * 0.44) + (marginBand ? 0 : volumeBand ? 0.034 : 0.072) + (rand() - 0.5) * 0.012,
          flowStrength: marginBand ? 0.34 + rand() * 0.32 : volumeBand ? 0.72 + rand() * 0.62 : 1.2 + rand() * 0.92,
          flowGain: marginBand ? 0.1 : volumeBand ? 0.2 : 0.3,
          latentX,
          latentY,
          // Two opposed currents sketch the aperture before its corners are
          // stitched: upper lid travels outer -> inner, lower lid travels
          // inner -> outer. This avoids a uniformly resolving closed ring.
          revealAt: upper
            ? 0.18 + t * 0.105 + rand() * 0.04
            : 0.245 + (1 - t) * 0.09 + rand() * 0.04,
        });
      }

      // Coherent lamellae give the lids visible anatomical thickness. They
      // follow the same master curves, so the result reads as layered tissue
      // rather than a second decorative outline.
      const lamellaCount = Math.round(1650 * countScale);
      for (let i = 0; i < lamellaCount; i += 1) {
        const upper = rand() < 0.67;
        const t = 0.018 + rand() * 0.955;
        const point = upper ? upperEyePoint(eyeShape, t) : lowerEyePoint(eyeShape, t);
        const closedPoint = upper ? upperEyePoint(closedEyeShape, t) : lowerEyePoint(closedEyeShape, t);
        const tangent = upper
          ? cubicTangent(eyeShape.outer, eyeShape.upperC1, eyeShape.upperC2, eyeShape.inner, t)
          : cubicTangent(eyeShape.outer, eyeShape.lowerC2, eyeShape.lowerC1, eyeShape.inner, t);
        const closedTangent = upper
          ? cubicTangent(closedEyeShape.outer, closedEyeShape.upperC1, closedEyeShape.upperC2, closedEyeShape.inner, t)
          : cubicTangent(closedEyeShape.outer, closedEyeShape.lowerC2, closedEyeShape.lowerC1, closedEyeShape.inner, t);
        const tangentLength = Math.max(1e-6, Math.hypot(tangent.x, tangent.y));
        const tx = tangent.x / tangentLength;
        const ty = tangent.y / tangentLength;
        const closedTangentLength = Math.max(1e-6, Math.hypot(closedTangent.x, closedTangent.y));
        const closedTx = closedTangent.x / closedTangentLength;
        const closedTy = closedTangent.y / closedTangentLength;
        const nx = upper ? ty : -ty;
        const ny = upper ? -tx : tx;
        const closedNx = upper ? closedTy : -closedTy;
        const closedNy = upper ? -closedTx : closedTx;
        const layerIndex = upper ? i % 3 : i % 2;
        const layerOffset = upper
          ? [0.022, 0.09, 0.17][layerIndex] ?? 0.022
          : [0.02, 0.105][layerIndex] ?? 0.02;
        const spread = upper ? [0.018, 0.028, 0.045][layerIndex] ?? 0.018 : [0.018, 0.034][layerIndex] ?? 0.018;
        const outward = eyeH * (layerOffset + (rand() - 0.5) * spread);
        const along = (rand() - 0.5) * (upper ? 7 : 6);
        const x = point.x + nx * outward + tx * along;
        const y = point.y + ny * outward + ty * along;
        const closeOffsetScale = layerIndex === 0 ? 0.56 : upper ? 0.78 : 0.72;
        const closeX = closedPoint.x + closedNx * outward * closeOffsetScale + closedTx * along;
        const closeY = closedPoint.y + closedNy * outward * closeOffsetScale + closedTy * along;
        const latentPhase = rand() * Math.PI * 2;
        const latentX = x + (x - cx) * (0.16 + rand() * 0.1) + Math.cos(latentPhase) * eyeW * (0.03 + rand() * 0.05);
        const latentY = y + (y - cy) * (0.13 + rand() * 0.1) + Math.sin(latentPhase) * eyeH * (0.05 + rand() * 0.07);
        const canthusFade = Math.min(clamp01(t / 0.025), clamp01((1 - t) / (upper ? 0.05 : 0.06)));
        const paletteRoll = rand();
        const color = paletteRoll < 0.46 ? OUTER[0] : paletteRoll < 0.9 ? OUTER[1] : OUTER[2];
        const streak = rand() > (layerIndex === 0 ? 0.78 : 0.58);
        next.push({
          x,
          y,
          angle: Math.atan2(ty, tx),
          length: streak ? 2.5 + rand() * (layerIndex === 0 ? 4 : 7) : 0,
          size: 0.42 + rand() * (layerIndex === 0 ? 1.05 : 0.82),
          alpha: (0.2 + rand() * (layerIndex === 0 ? 0.55 : 0.34)) * canthusFade,
          phase: rand() * Math.PI * 2,
          color,
          layer: "lid",
          shape: streak ? "streak" : "point",
          closeX,
          closeY,
          closeAngle: Math.atan2(closedTy, closedTx),
          blinkDelay: (upper ? 0.014 : 0.06) + layerIndex * 0.012 + Math.abs(t - 0.52) * (upper ? 0.052 : 0.072) + rand() * 0.016,
          blinkFlex: (upper ? 1 : -1) * (1.2 + layerIndex * 0.82) * (0.75 + rand() * 0.5),
          blinkCurl: (t - 0.5) * (upper ? 3.5 : 2.1) * (0.72 + rand() * 0.56),
          flowPhase: (upper ? 0.04 + t * 0.44 : 0.52 + (1 - t) * 0.44) + layerIndex * 0.052 + (rand() - 0.5) * 0.01,
          flowStrength: 0.62 + layerIndex * 0.48 + rand() * 0.44,
          flowGain: 0.16 + layerIndex * 0.07,
          latentX,
          latentY,
          revealAt: (upper ? 0.275 + t * 0.08 : 0.34 + (1 - t) * 0.07)
            + layerIndex * 0.025 + rand() * 0.045,
        });
      }

      // Dedicated canthus bundles close the anatomical loop between upper and
      // lower muscle fields. The outer junction is a longer tendon-like fan;
      // the inner junction is shorter and rounder so it does not read as a
      // decorative tear duct.
      const outerJunctionCount = Math.round(620 * countScale);
      for (let i = 0; i < outerJunctionCount; i += 1) {
        const lane = i % 4;
        const u = (Math.floor(i / 4) + rand() * 0.72) / Math.max(1, Math.ceil(outerJunctionCount / 4));
        const reach = 0.095 + lane * 0.012;
        const p0 = lowerEyePoint(eyeShape, reach);
        const p3 = upperEyePoint(eyeShape, reach);
        const closeP0 = lowerEyePoint(closedEyeShape, reach);
        const closeP3 = upperEyePoint(closedEyeShape, reach);
        const bow = 0.024 + lane * 0.011;
        const c1 = { x: eyeShape.outer.x - eyeW * bow, y: eyeShape.outer.y + eyeH * (0.047 + lane * 0.014) };
        const c2 = { x: eyeShape.outer.x - eyeW * bow, y: eyeShape.outer.y - eyeH * (0.045 + lane * 0.013) };
        const closeC1 = { x: eyeShape.outer.x - eyeW * bow * 0.92, y: eyeShape.outer.y + eyeH * (0.026 + lane * 0.009) };
        const closeC2 = { x: eyeShape.outer.x - eyeW * bow * 0.92, y: eyeShape.outer.y - eyeH * (0.025 + lane * 0.008) };
        const point = cubicPoint(p0, c1, c2, p3, u);
        const closePoint = cubicPoint(closeP0, closeC1, closeC2, closeP3, u);
        const tangent = cubicTangent(p0, c1, c2, p3, u);
        const closeTangent = cubicTangent(closeP0, closeC1, closeC2, closeP3, u);
        const closeTangentLength = Math.max(1e-6, Math.hypot(closeTangent.x, closeTangent.y));
        const phase = rand() * Math.PI * 2;
        const latentPhase = rand() * Math.PI * 2;
        const streak = rand() > 0.56;
        const colorRoll = rand();
        next.push({
          x: point.x + (rand() - 0.5) * 1.8,
          y: point.y + (rand() - 0.5) * 1.8,
          angle: Math.atan2(tangent.y, tangent.x),
          length: streak ? 2.2 + rand() * (4.2 + lane * 0.8) : 0,
          size: 0.4 + rand() * 0.9,
          alpha: (0.24 + rand() * 0.5) * (1 - lane * 0.085),
          phase,
          color: colorRoll < 0.58 ? OUTER[1] : colorRoll < 0.8 ? OUTER[0] : OUTER[2],
          layer: "lid",
          shape: streak ? "streak" : "point",
          closeX: closePoint.x,
          closeY: closePoint.y,
          closeAngle: Math.atan2(closeTangent.y / closeTangentLength, closeTangent.x / closeTangentLength),
          blinkDelay: 0.035 + Math.abs(u - 0.5) * 0.035 + rand() * 0.014,
          blinkFlex: (u - 0.5) * (0.75 + lane * 0.24),
          blinkCurl: (u - 0.5) * 1.4,
          flowPhase: 0.96 + u * 0.08 + lane * 0.018,
          flowStrength: 0.58 + lane * 0.22 + rand() * 0.38,
          flowGain: 0.22 + lane * 0.035,
          latentX: point.x + Math.cos(latentPhase) * eyeW * (0.035 + rand() * 0.035),
          latentY: point.y + Math.sin(latentPhase) * eyeH * (0.055 + rand() * 0.045),
          revealAt: 0.405 + u * 0.025 + rand() * 0.035,
        });
      }

      const innerJunctionCount = Math.round(380 * countScale);
      for (let i = 0; i < innerJunctionCount; i += 1) {
        const lane = i % 3;
        const u = (Math.floor(i / 3) + rand() * 0.72) / Math.max(1, Math.ceil(innerJunctionCount / 3));
        const reach = 0.91 - lane * 0.012;
        const p0 = upperEyePoint(eyeShape, reach);
        const p3 = lowerEyePoint(eyeShape, reach);
        const closeP0 = upperEyePoint(closedEyeShape, reach);
        const closeP3 = lowerEyePoint(closedEyeShape, reach);
        const bow = 0.014 + lane * 0.007;
        const c1 = { x: eyeShape.inner.x + eyeW * bow, y: eyeShape.inner.y - eyeH * (0.034 + lane * 0.009) };
        const c2 = { x: eyeShape.inner.x + eyeW * bow, y: eyeShape.inner.y + eyeH * (0.03 + lane * 0.009) };
        const closeC1 = { x: eyeShape.inner.x + eyeW * bow * 0.82, y: eyeShape.inner.y - eyeH * (0.019 + lane * 0.006) };
        const closeC2 = { x: eyeShape.inner.x + eyeW * bow * 0.82, y: eyeShape.inner.y + eyeH * (0.018 + lane * 0.006) };
        const point = cubicPoint(p0, c1, c2, p3, u);
        const closePoint = cubicPoint(closeP0, closeC1, closeC2, closeP3, u);
        const tangent = cubicTangent(p0, c1, c2, p3, u);
        const closeTangent = cubicTangent(closeP0, closeC1, closeC2, closeP3, u);
        const closeTangentLength = Math.max(1e-6, Math.hypot(closeTangent.x, closeTangent.y));
        const phase = rand() * Math.PI * 2;
        const latentPhase = rand() * Math.PI * 2;
        const streak = rand() > 0.7;
        const colorRoll = rand();
        next.push({
          x: point.x + (rand() - 0.5) * 1.25,
          y: point.y + (rand() - 0.5) * 1.25,
          angle: Math.atan2(tangent.y, tangent.x),
          length: streak ? 1.6 + rand() * (3.2 + lane * 0.5) : 0,
          size: 0.38 + rand() * 0.76,
          alpha: (0.2 + rand() * 0.42) * (1 - lane * 0.1),
          phase,
          color: colorRoll < 0.5 ? OUTER[1] : colorRoll < 0.74 ? OUTER[2] : OUTER[0],
          layer: "lid",
          shape: streak ? "streak" : "point",
          closeX: closePoint.x,
          closeY: closePoint.y,
          closeAngle: Math.atan2(closeTangent.y / closeTangentLength, closeTangent.x / closeTangentLength),
          blinkDelay: 0.048 + Math.abs(u - 0.5) * 0.028 + rand() * 0.016,
          blinkFlex: (u - 0.5) * (0.46 + lane * 0.18),
          blinkCurl: (u - 0.5) * 0.9,
          flowPhase: 0.48 + u * 0.04 + lane * 0.016,
          flowStrength: 0.42 + lane * 0.18 + rand() * 0.3,
          flowGain: 0.18 + lane * 0.03,
          latentX: point.x + Math.cos(latentPhase) * eyeW * (0.026 + rand() * 0.025),
          latentY: point.y + Math.sin(latentPhase) * eyeH * (0.042 + rand() * 0.034),
          revealAt: 0.425 + u * 0.03 + rand() * 0.035,
        });
      }

      const scleraCount = Math.round(680 * countScale);
      for (let i = 0; i < scleraCount; i += 1) {
        const t = 0.012 + rand() * 0.976;
        const top = upperEyePoint(eyeShape, t);
        const bottom = lowerEyePoint(eyeShape, t);
        const across = 0.045 + rand() * 0.91;
        const x = top.x + (bottom.x - top.x) * across + (rand() - 0.5) * 2;
        const y = top.y + (bottom.y - top.y) * across + (rand() - 0.5) * 2;
        const distance = Math.hypot(x - cx, y - cy);
        if (distance < irisR * 1.02) continue;
        const edgeFade = Math.sin(Math.PI * across);
        next.push({ x, y, angle: 0, length: 0, size: 0.3 + rand() * 0.85, alpha: (0.05 + rand() * 0.25) * edgeFade, phase: rand() * Math.PI * 2, color: pick(rand, OUTER), layer: "sclera", shape: "point" });
      }

      const irisCount = Math.round(2800 * countScale);
      for (let i = 0; i < irisCount; i += 1) {
        const angle = rand() * Math.PI * 2;
        const radial = 0.31 + Math.pow(rand(), 0.72) * 0.69;
        const fiber = Math.sin(angle * (8 + Math.floor(rand() * 10)) + rand() * 3) * irisR * 0.025;
        const r = irisR * radial + fiber;
        const colorRoll = rand();
        const color = colorRoll < 0.24 ? IRIS[0] : colorRoll < 0.47 ? IRIS[1] : colorRoll < 0.62 ? IRIS[2] : colorRoll < 0.81 ? IRIS[3] : colorRoll < 0.93 ? IRIS[4] : IRIS[5];
        next.push({
          x: cx + Math.cos(angle) * r,
          y: cy + Math.sin(angle) * r,
          angle,
          length: 1.4 + rand() * (8 + radial * 7),
          size: 0.45 + rand() * 1.4,
          alpha: 0.2 + rand() * 0.78,
          phase: rand() * Math.PI * 2,
          color,
          layer: "iris",
          shape: rand() > 0.72 ? "streak" : "point",
        });
      }

      const ringCount = Math.round(980 * countScale);
      for (let i = 0; i < ringCount; i += 1) {
        const angle = rand() * Math.PI * 2;
        const ringBand = i % 3;
        const radius = irisR * (0.39 + ringBand * 0.28 + (rand() - 0.5) * 0.045);
        next.push({
          x: cx + Math.cos(angle) * radius,
          y: cy + Math.sin(angle) * radius,
          angle: angle + Math.PI / 2,
          length: 1 + rand() * 4.8,
          size: 0.4 + rand() * 1.05,
          alpha: 0.12 + rand() * (ringBand === 2 ? 0.62 : 0.42),
          phase: rand() * Math.PI * 2,
          color: rand() < 0.48 ? "167,139,255" : rand() < 0.64 ? "83,168,255" : pick(rand, OUTER),
          layer: "iris",
          shape: rand() > 0.86 ? "streak" : "point",
        });
      }

      const galaxyCount = Math.round(720 * countScale);
      for (let i = 0; i < galaxyCount; i += 1) {
        const arm = i % 3;
        const radius = irisR * (0.15 + Math.pow(rand(), 0.7) * 0.82);
        const angle = arm * (Math.PI * 2 / 3) + radius / irisR * 8.8 + (rand() - 0.5) * 0.45;
        next.push({
          x: cx + Math.cos(angle) * radius,
          y: cy + Math.sin(angle) * radius * 0.82,
          angle: angle + Math.PI / 2,
          length: 0.4 + rand() * 3.8,
          size: 0.3 + rand() * 1.2,
          alpha: 0.12 + rand() * 0.62,
          phase: rand() * Math.PI * 2,
          color: pick(rand, IRIS),
          layer: "galaxy",
          shape: rand() > 0.92 ? "streak" : "point",
        });
      }

      const catchlightCount = Math.round(90 * countScale);
      for (let i = 0; i < catchlightCount; i += 1) {
        const angle = rand() * Math.PI * 2;
        const radius = Math.pow(rand(), 2.4) * irisR * 0.12;
        next.push({
          x: cx + irisR * 0.31 + Math.cos(angle) * radius,
          y: cy - irisR * 0.34 + Math.sin(angle) * radius,
          angle,
          length: 1.5 + rand() * 6.5,
          size: 0.55 + rand() * 1.6,
          alpha: 0.38 + rand() * 0.62,
          phase: rand() * Math.PI * 2,
          color: rand() < 0.65 ? "240,238,233" : "83,168,255",
          layer: "galaxy",
          shape: rand() > 0.68 ? "streak" : "point",
        });
      }

      const preparedPoints = next.map((dot) => {
        const flowAngle = (dot.flowPhase ?? 0) * Math.PI * 2;
        const latentAngle = dot.phase * 1.17 + flowAngle * 0.31;
        const latentNoise = 0.5 + Math.sin(dot.phase * 2.37 + flowAngle) * 0.5;
        const latentX = dot.layer === "lid"
          ? cx + Math.cos(latentAngle) * eyeW * (0.42 + latentNoise * 0.5) + Math.sin(dot.phase * 0.73) * eyeW * 0.12
          : cx + Math.cos(latentAngle) * (dot.layer === "sclera" ? eyeW * (0.32 + latentNoise * 0.22) : irisR * (1.18 + latentNoise * 0.62));
        const latentY = dot.layer === "lid"
          ? cy + Math.sin(latentAngle * 0.91) * eyeH * (0.5 + (1 - latentNoise) * 0.62) + Math.cos(dot.phase * 1.31) * eyeH * 0.12
          : cy + Math.sin(latentAngle) * (dot.layer === "sclera" ? eyeH * (0.43 + latentNoise * 0.2) : irisR * (1.04 + latentNoise * 0.5));
        return {
          ...dot,
          latentX,
          latentY,
          sinPhase: Math.sin(dot.phase),
          cosPhase: Math.cos(dot.phase),
          sinAngle: Math.sin(dot.angle),
          cosAngle: Math.cos(dot.angle),
          closeSinAngle: Math.sin(dot.closeAngle ?? dot.angle),
          closeCosAngle: Math.cos(dot.closeAngle ?? dot.angle),
          sinFlowPhase: Math.sin(flowAngle),
          cosFlowPhase: Math.cos(flowAngle),
          colorIndex: PARTICLE_COLOR_INDEX.get(dot.color) ?? 0,
        };
      });
      lidPoints = preparedPoints.filter((dot) => dot.layer === "lid").sort((a, b) => (a.colorIndex ?? 0) - (b.colorIndex ?? 0));
      interiorPoints = preparedPoints.filter((dot) => dot.layer !== "lid").sort((a, b) => (a.colorIndex ?? 0) - (b.colorIndex ?? 0));

      const globe: GlobeDot[] = [];
      // These compact coordinates were sampled offline from the 50 m atlas.
      // The staggered land lattice preserves silhouettes; the independent
      // coastline layer keeps islands and continental edges legible.
      const geography = getEarthGeography();
      const landPairCount = geography.land.length / 2;
      const landTarget = Math.max(1, Math.round(landPairCount * Math.min(1, countScale / EARTH_GEOGRAPHY_MAX_DETAIL)));
      for (let index = 0; index < landTarget; index += 1) {
        const sourceIndex = Math.min(landPairCount - 1, Math.floor(index * landPairCount / landTarget)) * 2;
        const colorRoll = rand();
        globe.push({
          lat: (geography.land[sourceIndex + 1] ?? 0) / 100 * Math.PI / 180,
          lon: (geography.land[sourceIndex] ?? 0) / 100 * Math.PI / 180,
          size: 0.38 + rand() * 0.62,
          alpha: 0.1 + rand() * 0.18,
          phase: rand() * Math.PI * 2,
          color: colorRoll < 0.56 ? "69,92,255" : colorRoll < 0.9 ? "83,168,255" : "167,139,255",
          kind: "land",
        });
      }

      const coastPairCount = geography.coast.length / 2;
      const coastTarget = Math.max(1, Math.round(coastPairCount * Math.min(1, Math.sqrt(countScale / EARTH_GEOGRAPHY_MAX_DETAIL))));
      for (let index = 0; index < coastTarget; index += 1) {
        const sourceIndex = Math.min(coastPairCount - 1, Math.floor(index * coastPairCount / coastTarget)) * 2;
        globe.push({
          lat: (geography.coast[sourceIndex + 1] ?? 0) / 100 * Math.PI / 180,
          lon: (geography.coast[sourceIndex] ?? 0) / 100 * Math.PI / 180,
          size: 0.54 + rand() * 0.74,
          alpha: 0.32 + rand() * 0.28,
          phase: rand() * Math.PI * 2,
          color: rand() < 0.58 ? "83,168,255" : rand() < 0.8 ? "167,139,255" : "217,119,87",
          kind: "coast",
        });
      }

      const lightPointCount = geography.lights.length / 3;
      const lightTarget = Math.max(1, Math.round(lightPointCount * Math.min(1, countScale / EARTH_GEOGRAPHY_MAX_DETAIL)));
      for (let index = 0; index < lightTarget; index += 1) {
        const sourceIndex = Math.min(lightPointCount - 1, Math.floor(index * lightPointCount / lightTarget)) * 3;
        const intensity = Math.max(0, Math.min(1, (geography.lights[sourceIndex + 2] ?? 0) / 32767));
        const lightColor = intensity > 0.78 && rand() < 0.16
          ? "240,238,233"
          : rand() < 0.68
            ? "217,119,87"
            : rand() < 0.72
              ? "167,139,255"
              : "83,168,255";
        globe.push({
          lat: (geography.lights[sourceIndex + 1] ?? 0) / 100 * Math.PI / 180,
          lon: (geography.lights[sourceIndex] ?? 0) / 100 * Math.PI / 180,
          size: 0.54 + intensity * 1.42 + rand() * 0.38,
          alpha: 0.28 + intensity * 0.7,
          phase: rand() * Math.PI * 2,
          color: lightColor,
          kind: "light",
        });
      }

      // Ocean and geographic guides remain subordinate, leaving negative
      // space around the brighter land masses and coastlines.
      for (let i = 0; i < Math.round(1050 * countScale); i += 1) {
        const lon = rand() * Math.PI * 2 - Math.PI;
        const lat = Math.asin(rand() * 2 - 1);
        globe.push({ lat, lon, size: 0.42 + rand() * 0.68, alpha: 0.045 + rand() * 0.13, phase: rand() * Math.PI * 2, color: rand() < 0.78 ? "83,168,255" : "69,92,255", kind: "ocean" });
      }

      for (let lat = -60; lat <= 60; lat += 20) {
        for (let lon = -180; lon < 180; lon += 9) {
          globe.push({ lat: lat * Math.PI / 180, lon: lon * Math.PI / 180, size: 0.36 + rand() * 0.38, alpha: 0.07 + rand() * 0.1, phase: rand() * Math.PI * 2, color: rand() < 0.78 ? "83,168,255" : "167,139,255", kind: "grid" });
        }
      }

      for (let lon = -180; lon < 180; lon += 30) {
        for (let lat = -78; lat <= 78; lat += 9) {
          globe.push({ lat: lat * Math.PI / 180, lon: lon * Math.PI / 180, size: 0.36 + rand() * 0.38, alpha: 0.06 + rand() * 0.09, phase: rand() * Math.PI * 2, color: rand() < 0.8 ? "83,168,255" : "167,139,255", kind: "grid" });
        }
      }

      for (let lat = -58; lat <= 62; lat += 5) {
        globe.push({ lat: lat * Math.PI / 180, lon: 118 * Math.PI / 180, size: 0.7 + rand() * 0.8, alpha: 0.5 + rand() * 0.48, phase: rand() * Math.PI * 2, color: "83,168,255", kind: "scan" });
      }

      for (let i = 0; i < Math.round(960 * Math.sqrt(countScale)); i += 1) {
        globe.push({ lat: rand() * Math.PI * 2, lon: 0, size: 0.48 + rand() * 1.24, alpha: 0.42 + rand() * 0.48, phase: rand() * Math.PI * 2, color: rand() < 0.8 ? "83,168,255" : "240,238,233", kind: "atmosphere" });
      }
      globePoints = globe
        .map((dot) => ({
          ...dot,
          sinLat: Math.sin(dot.lat),
          cosLat: Math.cos(dot.lat),
          sinLon: Math.sin(dot.lon),
          cosLon: Math.cos(dot.lon),
          sinPhase: Math.sin(dot.phase),
          cosPhase: Math.cos(dot.phase),
          colorIndex: GLOBE_COLOR_INDEX.get(dot.color) ?? 0,
          kindGain: dot.kind === "light" ? 2.62 : dot.kind === "coast" ? 1.42 : dot.kind === "scan" ? 1.28 : dot.kind === "land" ? 0.48 : dot.kind === "ocean" ? 0.16 : dot.kind === "atmosphere" ? -0.82 : 0.24,
        }));
      renderer?.upload(interiorPoints, lidPoints, globePoints);
      canvas.dataset.particleScale = particleScale.toFixed(3);
      canvas.dataset.particleCount = String(interiorPoints.length + lidPoints.length + globePoints.length);
    }

    function applyResize() {
      const rect = canvas.getBoundingClientRect();
      const nextWidth = rect.width;
      const nextHeight = rect.height;
      const compact = Math.min(nextWidth, nextHeight) < 720;
      const deviceDpr = window.devicePixelRatio || 1;
      const nextDpr = compact ? 1.5 : Math.min(deviceDpr, 1.5);
      if (nextWidth === measuredWidth && nextHeight === measuredHeight && nextDpr === measuredDpr) return;
      const geometryChanged = nextWidth !== measuredWidth || nextHeight !== measuredHeight;
      width = nextWidth;
      height = nextHeight;
      dpr = nextDpr;
      measuredWidth = nextWidth;
      measuredHeight = nextHeight;
      measuredDpr = nextDpr;
      canvas.dataset.renderDpr = dpr.toFixed(2);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      renderer?.resize(canvas.width, canvas.height);
      if (geometryChanged) rebuild();
    }

    function resize() {
      window.clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(applyResize, 140);
    }

    function draw(time: number, deltaMs: number) {
      const config = configRef.current;
      const { cx, cy, eyeW } = eyeLayoutForViewport(width, height);
      const eyeH = eyeW * 0.54;
      const irisR = Math.min(eyeW * 0.205, eyeH * 0.43);
      const autoEntranceProgress = clamp01((time - introStartedAt) / Math.max(1000, config.entranceDuration * 1000));
      const sourcedProgress = progressSourceRef.current?.();
      const sourcedEntrance = sourcedProgress?.entranceProgress;
      const formationProgress = startSettledRef.current
        ? 1
        : reducedMotion
        ? 1
        : sourcedEntrance !== undefined
          ? clamp01(sourcedEntrance)
        : externalEntranceProgressRef.current !== undefined
          ? clamp01(externalEntranceProgressRef.current)
          : entranceModeRef.current === "scrub"
          ? entranceScrubRef.current
          : autoEntranceProgress;
      const rawExitProgress = sourcedProgress?.exitProgress ?? exitProgressRef.current;
      const sceneOpacity = clamp01(sourcedProgress?.sceneOpacity ?? 1);
      if (Math.abs(sceneOpacity - lastSceneOpacity) >= 0.0005) {
        canvas.style.opacity = sceneOpacity.toFixed(4);
        lastSceneOpacity = sceneOpacity;
      }
      // During the long wind phase the prepared eye owns only a cheap RAF
      // check. Do not clear or submit the 35k-particle scene before its first
      // visible photon; the exact handoff no longer depends on React cadence.
      if (sceneOpacity <= 0.0001 && rawExitProgress <= 0.0001) {
        if (canvas.dataset.runtimeState !== "active-latent") {
          canvas.dataset.runtimeState = "active-latent";
        }
        return false;
      }
      if (canvas.dataset.runtimeState !== "active") {
        canvas.dataset.runtimeState = "active";
      }
      const exitAmount = reducedMotion
        ? (rawExitProgress > 0 ? 1 : 0)
        : smootherStep(rawExitProgress);
      // Exit is its own authored motion. Reversing entrance here made each
      // anatomical layer cross its reveal threshold in a separate clump,
      // which was the visible "stuck sheet" during the dissolve.
      const entranceProgress = formationProgress;
      if (entranceProgress < 0.72) {
        livingCycleStartedAt = Number.NaN;
      } else if (!Number.isFinite(livingCycleStartedAt)) {
        livingCycleStartedAt = time;
      }
      const livingElapsed = Number.isFinite(livingCycleStartedAt) ? Math.max(0, time - livingCycleStartedAt) : 0;
      const breathDurationMs = Math.max(4800, config.breathDuration * 1000);
      const breathPhase = livingElapsed % breathDurationMs / breathDurationMs;
      const breathEnvelope = ocularBreathEnvelope(breathPhase);
      const inhaleDrive = breathPhase < 0.34 ? Math.sin(Math.PI * breathPhase / 0.34) : 0;
      const exhaleDrive = breathPhase >= 0.46 && breathPhase < 0.84 ? Math.sin(Math.PI * (breathPhase - 0.46) / 0.38) : 0;
      const focusPulse = smootherStep((breathPhase - 0.245) / 0.085) * (1 - smootherStep((breathPhase - 0.47) / 0.13));
      const breathActivation = reducedMotion ? 0 : smootherStep((entranceProgress - 0.72) / 0.16);
      const breathMotion = config.breath * breathActivation;
      const flowReverse = breathPhase < 0.46
        ? 0
        : breathPhase < 0.62
          ? smootherStep((breathPhase - 0.46) / 0.16)
          : breathPhase < 0.84
            ? 1
            : 1 - smootherStep((breathPhase - 0.84) / 0.16);
      const earthRevealBase = reducedMotion
        ? 1
        : entranceModeRef.current === "scrub"
          ? smootherStep((entranceProgress - 0.72) / 0.28)
          : smootherStep(livingElapsed / (breathDurationMs * 0.34));
      const earthReveal = earthRevealBase * (1 - exitAmount);
      const entranceStage = entranceStageAt(entranceProgress);
      lastEntranceProgressRef.current = entranceProgress;
      if (collectStudioTelemetry && time - lastStudioUpdateAt >= 40) {
        if (entranceTimelineRef.current && document.activeElement !== entranceTimelineRef.current) {
          entranceTimelineRef.current.value = String(Math.round(entranceProgress * 1000));
        }
        if (entranceStageRef.current && entranceStageRef.current.textContent !== entranceStage.label) {
          entranceStageRef.current.textContent = entranceStage.label;
        }
        if (entranceProgressRef.current) entranceProgressRef.current.textContent = `${Math.round(entranceProgress * 100)}%`;
        if (earthRevealRef.current) earthRevealRef.current.textContent = `${Math.round(earthReveal * 100)}%`;
        if (breathStageRef.current) breathStageRef.current.textContent = reducedMotion
          ? "still / reduced motion"
          : Number.isFinite(livingCycleStartedAt)
            ? ocularBreathStage(breathPhase)
            : "waiting / latent";
        canvas.dataset.entranceStage = entranceStage.id;
        canvas.dataset.entranceProgress = entranceProgress.toFixed(3);
        canvas.dataset.earthReveal = earthReveal.toFixed(3);
        canvas.dataset.breathPhase = breathPhase.toFixed(3);
        canvas.dataset.exitProgress = rawExitProgress.toFixed(3);
        lastStudioUpdateAt = time;
      }

      if (blinkRequestRef.current !== observedBlinkRequest) {
        observedBlinkRequest = blinkRequestRef.current;
        blinkStartedAt = time;
        queuedBlinkAt = Number.POSITIVE_INFINITY;
      }

      if (!reducedMotion && entranceProgress >= 0.999 && earthReveal >= 0.92) {
        if (time >= queuedBlinkAt) {
          blinkStartedAt = time;
          queuedBlinkAt = Number.POSITIVE_INFINITY;
        } else if (time >= nextBlinkAt && breathPhase >= 0.84) {
          blinkStartedAt = time;
          if (blinkRand() < 0.18) queuedBlinkAt = time + config.blinkDuration * 1000 + 170 + blinkRand() * 110;
          nextBlinkAt = time + 5600 + blinkRand() * 3600;
        }
      }

      // Begin opening before the lid filaments become legible. Previously the
      // canthus bundles resolved around an almost-closed aperture, producing
      // a tiny complete ellipse before the eye had any volume. The eye now
      // enters as two separated, living lid currents and gains closure only
      // after the anatomy is already recognisable.
      const opening = reducedMotion ? 1 : smootherStep((entranceProgress - 0.02) / 0.42);
      const settleProgress = clamp01((entranceProgress - 0.62) / 0.1);
      const openingSettle = reducedMotion ? 0 : Math.sin(settleProgress * Math.PI) * 0.022;
      const entranceClosure = clamp01((1 - opening) * 0.78 + openingSettle);
      const microBlinkPhase = clamp01((entranceProgress - 0.91) / 0.08);
      const entranceMicroBlink = reducedMotion || microBlinkPhase <= 0 || microBlinkPhase >= 1
        ? 0
        : Math.sin(microBlinkPhase * Math.PI) * 0.16;
      const liveClosure = blinkPulse(time, blinkStartedAt, config.blinkDuration);
      const breathClosure = exhaleDrive * breathMotion * 0.018;
      const organicClosure = Math.max(
        entranceClosure,
        entranceMicroBlink,
        liveClosure,
        breathClosure,
        config.blinkPose,
      );
      // A route can begin in the middle of an autonomous blink. Capture the
      // exact current lid pose once and continue closing from there; taking
      // max(liveBlink, routeBlink) let the live blink reopen while the route
      // blink was still catching up, producing the click-time collision.
      if (rawExitProgress > 0.0001) {
        if (!exitWasActive) {
          exitWasActive = true;
          exitClosureOrigin = organicClosure;
          blinkStartedAt = Number.NEGATIVE_INFINITY;
          queuedBlinkAt = Number.POSITIVE_INFINITY;
        }
      } else {
        exitWasActive = false;
        exitClosureOrigin = organicClosure;
      }
      const exitCloseDrive = reducedMotion
        ? (rawExitProgress > 0 ? 1 : 0)
        : smootherStep((rawExitProgress - 0.006) / 0.454);
      const exitBlinkClosure = exitClosureOrigin + (1 - exitClosureOrigin) * exitCloseDrive;
      const blinkClosure = exitWasActive
        ? Math.max(exitBlinkClosure, config.blinkPose)
        : organicClosure;
      const introSettled = entranceProgress >= 0.999;
      // The pupil is an optical veil, not a particle object. During the blink
      // it broadens and feathers into the site's black field before the main
      // title is released, so no solid disc or clipped capsule survives.
      const pupilRelease = reducedMotion
        ? (rawExitProgress > 0 ? 1 : 0)
        : smootherStep((rawExitProgress - 0.02) / 0.22);
      // The pupil is not an independent object waiting behind the eyelids.
      // It acquires optical depth only after the iris has begun resolving;
      // otherwise the narrow opening clips a full-strength pupil into a black
      // horizontal oval before there is an eye to contain it.
      const pupilEntranceReveal = introSettled
        ? 1
        : smootherStep((entranceProgress - 0.48) / 0.22);
      const pupilExitOpacity = reducedMotion
        ? (rawExitProgress > 0 ? 0 : 1)
        : 1 - smootherStep((rawExitProgress - 0.03) / 0.22);
      const pupilOpacity = pupilEntranceReveal * pupilExitOpacity;
      writeBlinkGeometry(baseEyeShape, blinkClosure, animatedEyeShape);
      applyOcularBreathGeometry(animatedEyeShape, eyeW, eyeH, breathEnvelope, inhaleDrive, exhaleDrive, focusPulse, breathMotion, blinkClosure);
      const interiorReveal = introSettled ? 1 : smootherStep((entranceProgress - 0.38) / 0.42);
      const lidScale = 1 + breathMotion * (breathEnvelope * 0.0065 + inhaleDrive * 0.0016 - exhaleDrive * 0.0014);
      const irisScale = 1 + breathMotion * (-breathEnvelope * 0.0055 + exhaleDrive * 0.0018);
      const brightnessCycle = 1 + breathMotion * (-0.012 + breathEnvelope * 0.032 + focusPulse * 0.018 - exhaleDrive * 0.01);
      const muscleCycle = Math.max(0.62, 1 + breathMotion * (-0.16 + breathEnvelope * 0.18 + inhaleDrive * 0.12 + exhaleDrive * 0.08 + focusPulse * 0.05));
      const irisGlowCycle = 1 + breathMotion * (breathEnvelope * 0.05 + focusPulse * 0.035 - exhaleDrive * 0.025);
      const earthCycle = 1 + breathMotion * (-0.018 + breathEnvelope * 0.03 + focusPulse * 0.03 - exhaleDrive * 0.035);
      const pointerEase = 1 - Math.exp(-Math.min(40, deltaMs) * GAZE_RESPONSE_PER_MS);
      pointer.x += (pointer.targetX - pointer.x) * pointerEase;
      pointer.y += (pointer.targetY - pointer.y) * pointerEase;

      renderFrame.width = width;
      renderFrame.height = height;
      renderFrame.centerX = cx;
      renderFrame.centerY = cy;
      renderFrame.eyeW = eyeW;
      renderFrame.eyeH = eyeH;
      renderFrame.irisR = irisR;
      renderFrame.time = time;
      renderFrame.entranceProgress = entranceProgress;
      renderFrame.exitProgress = reducedMotion
        ? (rawExitProgress > 0 ? 1 : 0)
        : rawExitProgress;
      renderFrame.dissolveDesign = dissolveDesignRef.current;
      renderFrame.introSettled = introSettled;
      renderFrame.interiorReveal = interiorReveal;
      renderFrame.earthReveal = earthReveal;
      renderFrame.pupilOpacity = pupilOpacity;
      renderFrame.pupilSoftStart = lerp(0.72, 0.18, pupilRelease);
      renderFrame.pupilScale = lerp(0.82, 1, pupilEntranceReveal) * (1 + pupilRelease * 0.12);
      renderFrame.blinkClosure = blinkClosure;
      renderFrame.lidScale = lidScale;
      renderFrame.irisScale = irisScale;
      renderFrame.pointerX = pointer.x;
      renderFrame.pointerY = pointer.y;
      renderFrame.brightness = config.brightness * brightnessCycle;
      renderFrame.muscleFlow = config.muscleFlow * muscleCycle;
      renderFrame.flowSpeed = config.flowSpeed;
      renderFrame.flowReverse = flowReverse;
      renderFrame.irisGlow = config.irisGlow * irisGlowCycle;
      renderFrame.earth = config.earth * earthCycle;
      renderFrame.globeSpeed = config.globeSpeed;
      renderFrame.earthX = config.earthX;
      renderFrame.earthY = config.earthY;
      renderFrame.earthScale = config.earthScale;
      renderFrame.earthLift = config.earthLift;
      renderFrame.earthGrain = config.earthGrain;
      renderFrame.particleScale = particleVisualScaleForViewport(width, height);
      return renderer?.draw(renderFrame) ?? false;
    }

    function tick(now: number) {
      if (!running || !pageVisible || !activeRef.current) return;
      const deltaMs = Math.max(1, Math.min(40, now - lastTickTime));
      lastTickTime = now;
      const isPaused = pausedRef.current;
      if (!isPaused) {
        lastTime = now;
        freezeTime = now;
        pausedFrameDrawn = false;
        const submitStartedAt = performance.now();
        const rendered = draw(now, deltaMs);
        const submitDuration = performance.now() - submitStartedAt;
        if (collectFrameTelemetry) {
          runtimeFrameTelemetry.eye.sampledAt = now;
          runtimeFrameTelemetry.eye.submitMs = submitDuration;
          runtimeFrameTelemetry.eye.rendered = rendered;
        }
        if (collectStudioTelemetry && rendered) {
          submitTimeTotal += submitDuration;
          fpsFrameCount += 1;
        }
        const fpsElapsed = now - fpsWindowStarted;
        if (collectStudioTelemetry && fpsElapsed >= 750) {
          const measuredFps = fpsFrameCount * 1000 / fpsElapsed;
          const averageSubmit = submitTimeTotal / Math.max(1, fpsFrameCount);
          canvas.dataset.fps = measuredFps.toFixed(1);
          canvas.dataset.submitMs = averageSubmit.toFixed(2);
          if (performanceRef.current) performanceRef.current.textContent = `${Math.round(measuredFps)} fps`;
          fpsWindowStarted = now;
          fpsFrameCount = 0;
          submitTimeTotal = 0;
        }
      } else if (!freezeTime) {
        freezeTime = lastTime;
      } else if (!pausedFrameDrawn) {
        draw(freezeTime, deltaMs);
        pausedFrameDrawn = true;
      }
      if (running && pageVisible && activeRef.current) raf = requestAnimationFrame(tick);
    }

    function start() {
      if (running || !pageVisible || !activeRef.current || !renderer) return;
      running = true;
      lastTickTime = performance.now();
      fpsWindowStarted = lastTickTime;
      fpsFrameCount = 0;
      submitTimeTotal = 0;
      raf = requestAnimationFrame(tick);
      canvas.dataset.runtimeState = "active";
    }

    function stop() {
      running = false;
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
      canvas.dataset.runtimeState = renderer ? "ready-paused" : "context-lost";
    }

    function resetSession() {
      introStartedAt = performance.now();
      // Production has always used a fixed authored blink sequence. A route
      // session resets time, not the material choreography.
      blinkRand = seeded(91827);
      observedBlinkRequest = blinkRequestRef.current;
      blinkStartedAt = Number.NEGATIVE_INFINITY;
      queuedBlinkAt = Number.POSITIVE_INFINITY;
      nextBlinkAt = introStartedAt + configRef.current.entranceDuration * 1000 + 2400 + blinkRand() * 2200;
      livingCycleStartedAt = Number.NaN;
      exitWasActive = false;
      exitClosureOrigin = 0;
      pointer.x = 0;
      pointer.y = 0;
      pointer.targetX = 0;
      pointer.targetY = 0;
      lastTickTime = introStartedAt;
      pausedFrameDrawn = false;
      if (renderer && activeRef.current && pageVisible) draw(introStartedAt, 16.7);
    }

    function move(event: PointerEvent) {
      const { cx: eyeCx, cy: eyeCy, eyeW } = eyeLayoutForViewport(width, height);
      const eyeH = eyeW * 0.54;
      const irisRadius = Math.min(eyeW * 0.205, eyeH * 0.43);
      pointer.targetX = pointerAxis(event.clientX, eyeCx, width) * irisRadius * GAZE_HORIZONTAL_REACH;
      pointer.targetY = pointerAxis(event.clientY, eyeCy, height) * irisRadius * GAZE_VERTICAL_REACH;
    }

    function visibilityChanged() {
      pageVisible = !document.hidden;
      if (pageVisible) {
        lastTickTime = performance.now();
        fpsWindowStarted = lastTickTime;
        fpsFrameCount = 0;
        submitTimeTotal = 0;
        pausedFrameDrawn = false;
        if (activeRef.current) start();
      } else {
        stop();
      }
    }

    function contextLost(event: Event) {
      event.preventDefault();
      stop();
      renderer = null;
      canvas.dataset.runtimeState = "context-lost";
    }

    function contextRestored() {
      if (renderer) return;
      renderer = EyeParticleRenderer.create(canvas);
      if (!renderer) return;
      renderer.resize(canvas.width, canvas.height);
      renderer.upload(interiorPoints, lidPoints, globePoints);
      warmAllPipelines();
      canvas.dataset.runtimeState = "ready-paused";
      if (activeRef.current && pageVisible) start();
    }

    let cancelled = false;
    let observer: ResizeObserver | null = null;
    let cancelScheduledStage = () => {};

    function scheduleIdleStage(task: () => void, timeoutMs: number) {
      let finished = false;
      const idleWindow = window as typeof window & {
        requestIdleCallback?: (callback: () => void, options?: { timeout: number }) => number;
        cancelIdleCallback?: (id: number) => void;
      };
      let idleId: number | undefined;
      const timeoutId = window.setTimeout(run, timeoutMs);
      function run() {
        if (finished) return;
        finished = true;
        window.clearTimeout(timeoutId);
        if (idleId !== undefined) idleWindow.cancelIdleCallback?.(idleId);
        if (!cancelled) task();
      }
      idleId = idleWindow.requestIdleCallback?.(run, { timeout: timeoutMs });
      return () => {
        finished = true;
        window.clearTimeout(timeoutId);
        if (idleId !== undefined) idleWindow.cancelIdleCallback?.(idleId);
      };
    }

    function warmAllPipelines() {
      if (!renderer) return;
      if (renderer.mode !== "gpu") {
        canvas.dataset.warmPipelines = "canvas2d";
        lastStudioUpdateAt = 0;
        resetSession();
        return;
      }
      const warmTime = performance.now();
      const previousEntrance = externalEntranceProgressRef.current;
      const previousExit = exitProgressRef.current;
      const previousProgressSource = progressSourceRef.current;
      try {
        progressSourceRef.current = undefined;
        externalEntranceProgressRef.current = 1;
        exitProgressRef.current = 0;
        livingCycleStartedAt = warmTime - configRef.current.breathDuration * 1000;
        draw(warmTime, 16.7);
        canvas.dataset.warmPipelines = "particle,aperture,radial,earth";
      } finally {
        externalEntranceProgressRef.current = previousEntrance;
        exitProgressRef.current = previousExit;
        progressSourceRef.current = previousProgressSource;
        // Warming deliberately leaves a complete eye in the framebuffer.
        // Restore the authored scene opacity unconditionally—even while the
        // renderer is inactive—so the route host can never expose that frame
        // before the first real transition draw.
        const restoredOpacity = clamp01(previousProgressSource?.().sceneOpacity ?? 1);
        canvas.style.opacity = restoredOpacity.toFixed(4);
        lastSceneOpacity = restoredOpacity;
        lastStudioUpdateAt = 0;
        resetSession();
      }
    }

    function prepareGpuStage() {
      if (cancelled) return;
      const stageStartedAt = performance.now();
      canvas.dataset.gpuPrepareCount = String(Number(canvas.dataset.gpuPrepareCount ?? 0) + 1);
      // The viewport may have changed while the CPU field was being prepared.
      // Rebuild against the latest CSS geometry before binding any GL resource.
      applyResize();
      renderer = EyeParticleRenderer.create(canvas);
      if (!renderer) return;
      if (rendererLabelRef.current) rendererLabelRef.current.textContent = renderer.mode === "gpu" ? "gpu field" : "cpu fallback";
      renderer.resize(canvas.width, canvas.height);
      renderer.upload(interiorPoints, lidPoints, globePoints);
      warmAllPipelines();
      canvas.dataset.runtimeState = "ready-paused";
      runtimeRef.current = { start, stop, resetSession, rebuild };
      observer = new ResizeObserver(resize);
      observer.observe(canvas);
      window.addEventListener("pointermove", move, { passive: true });
      document.addEventListener("visibilitychange", visibilityChanged);
      canvas.addEventListener("webglcontextlost", contextLost);
      canvas.addEventListener("webglcontextrestored", contextRestored);
      canvas.dataset.gpuPrepareMs = (performance.now() - stageStartedAt).toFixed(2);
      if (activeRef.current) start();
    }

    function prepareCpuStage() {
      if (cancelled) return;
      const stageStartedAt = performance.now();
      canvas.dataset.cpuPrepareCount = String(Number(canvas.dataset.cpuPrepareCount ?? 0) + 1);
      // Decode geography and build the deterministic object field separately
      // from shader compilation/upload. StrictMode can cancel this task before
      // either expensive stage begins.
      getEarthGeography();
      applyResize();
      canvas.dataset.cpuPrepareMs = (performance.now() - stageStartedAt).toFixed(2);
      cancelScheduledStage = scheduleIdleStage(prepareGpuStage, activeRef.current ? 0 : 600);
    }

    canvas.dataset.runtimeState = "preparing-cpu";
    cancelScheduledStage = scheduleIdleStage(prepareCpuStage, activeRef.current ? 0 : 600);
    return () => {
      cancelled = true;
      cancelScheduledStage();
      runtimeRef.current = null;
      observer?.disconnect();
      window.removeEventListener("pointermove", move);
      document.removeEventListener("visibilitychange", visibilityChanged);
      canvas.removeEventListener("webglcontextlost", contextLost);
      canvas.removeEventListener("webglcontextrestored", contextRestored);
      window.clearTimeout(resizeTimer);
      stop();
      renderer?.dispose();
      renderer = null;
    };
  }, []);

  function reset() {
    setDetail(1);
    setBrightness(1.15);
    setBreath(1);
    setBreathDuration(9.6);
    setMuscleFlow(1);
    setFlowSpeed(0.85);
    setIrisGlow(1);
    setEarth(1.55);
    setGlobeSpeed(1);
    setEarthX(-0.405);
    setEarthY(0.54);
    setEarthScale(1.05);
    setEarthLift(1);
    setEarthGrain(1);
    setBlinkPose(0);
    setBlinkDuration(0.68);
    setEntranceDuration(FINAL_EYE_ENTRANCE_SECONDS);
    setPaused(false);
    setReference(false);
    entranceModeRef.current = "auto";
    entranceScrubRef.current = 0;
    lastEntranceProgressRef.current = 0;
    setEntranceMode("auto");
    runtimeRef.current?.resetSession();
  }

  function replayEntrance() {
    setPaused(false);
    setBlinkPose(0);
    entranceModeRef.current = "auto";
    entranceScrubRef.current = 0;
    lastEntranceProgressRef.current = 0;
    setEntranceMode("auto");
    runtimeRef.current?.resetSession();
  }

  function scrubEntrance(progress: number) {
    const nextProgress = clamp01(progress);
    const stage = entranceStageAt(nextProgress);
    entranceModeRef.current = "scrub";
    entranceScrubRef.current = nextProgress;
    lastEntranceProgressRef.current = nextProgress;
    if (entranceTimelineRef.current) entranceTimelineRef.current.value = String(Math.round(nextProgress * 1000));
    if (entranceStageRef.current) entranceStageRef.current.textContent = stage.label;
    if (entranceProgressRef.current) entranceProgressRef.current.textContent = `${Math.round(nextProgress * 100)}%`;
    if (canvasRef.current) {
      canvasRef.current.dataset.entranceStage = stage.id;
      canvasRef.current.dataset.entranceProgress = nextProgress.toFixed(3);
    }
    setEntranceMode("scrub");
    setPaused(false);
  }

  function requestBlink() {
    setBlinkPose(0);
    blinkRequestRef.current += 1;
  }

  return (
    <main className="final-eye-lab">
      {reference && <img className="reference-frame visible" src="/cosmic-eye-reference-v1.png" alt="" aria-hidden="true" />}
      <canvas ref={canvasRef} className="final-eye-canvas" aria-label="A breathing particle eye containing a galactic iris and an Earth-observation reflection" />

      <header className="lab-header">
        <span>Cosmic Eye / Entrance Studio 02</span>
        <span className="lab-status"><span ref={rendererLabelRef}>adaptive field</span> · <span ref={performanceRef}>-- fps</span></span>
      </header>

      <section className="closing-copy" aria-label="Closing page copy">
        <p className="closing-title">
          <span className="closing-index">04</span>
          <i className="closing-rule" aria-hidden="true" />
          <span>STILL LOOKING</span>
        </p>
        <nav className="closing-links" aria-label="Closing links">
          <a href="mailto:phycheor@gmail.com">email <span aria-hidden="true">&#8599;</span></a>
          <a href="https://github.com/KeyanHu-git" target="_blank" rel="noreferrer">github <span aria-hidden="true">&#8599;</span></a>
          <button className="begin-again" type="button" onClick={reset}>begin again <span aria-hidden="true">&#8634;</span></button>
        </nav>
      </section>

      <ol className="page-dots" aria-label="Page 4 of 4">
        {[1, 2, 3, 4].map((value) => (
          <li className={value === 4 ? "active" : ""} key={value}>
            <span>0{value}</span><i aria-hidden="true" />
          </li>
        ))}
      </ol>

      <section className={`lab-panel entrance-panel ${panel ? "" : "hidden"}`} aria-label="Particle controls">
        <div className="panel-head">
          <strong>Entrance studio</strong>
          <span>iterative scene</span>
        </div>
        <div className="entrance-studio">
          <div className="entrance-readout" aria-live="off">
            <span ref={entranceStageRef}>00 / LATENT FIELD</span>
            <output ref={entranceProgressRef}>0%</output>
          </div>
          <input
            ref={entranceTimelineRef}
            className="entrance-timeline"
            type="range"
            min={0}
            max={1000}
            step={1}
            defaultValue={0}
            aria-label="Entrance timeline"
            onInput={(event) => scrubEntrance(Number(event.currentTarget.value) / 1000)}
          />
          <div className="entrance-stage-jumps" aria-label="Entrance phase checkpoints">
            {ENTRANCE_STAGES.map((stage) => (
              <button key={stage.id} type="button" title={stage.label} aria-label={`Jump to ${stage.label}`} onClick={() => scrubEntrance(stage.progress)}>
                <span>{stage.label.slice(0, 2)}</span>
              </button>
            ))}
          </div>
          <div className="entrance-mode-actions">
            <button className={`lab-button ${entranceMode === "auto" ? "active" : ""}`} type="button" onClick={replayEntrance}>auto / restart</button>
            <button className={`lab-button ${entranceMode === "scrub" ? "active" : ""}`} type="button" onClick={() => scrubEntrance(lastEntranceProgressRef.current)}>hold / scrub</button>
            <a className="lab-button" href="/baseline">stable baseline &#8599;</a>
          </div>
          <div className="living-cycle-readout" aria-live="off">
            <span>earth resolve <output ref={earthRevealRef}>0%</output></span>
            <span>ocular cycle <output ref={breathStageRef}>waiting / latent</output></span>
          </div>
        </div>
        <div className="panel-grid">
          <Range label="Entrance duration" value={entranceDuration} min={2.8} max={7.2} step={0.1} onChange={setEntranceDuration} />
          <Range label="Detail" value={detail} min={0.6} max={1.5} step={0.05} onChange={setDetail} />
          <Range label="Brightness" value={brightness} min={0.45} max={1.45} step={0.05} onChange={setBrightness} />
          <Range label="Breath" value={breath} min={0} max={2} step={0.05} onChange={setBreath} />
          <Range label="Breath cycle" value={breathDuration} min={6.4} max={14} step={0.2} onChange={setBreathDuration} />
          <Range label="Muscle flow" value={muscleFlow} min={0} max={1.8} step={0.05} onChange={setMuscleFlow} />
          <Range label="Flow speed" value={flowSpeed} min={0.2} max={1.8} step={0.05} onChange={setFlowSpeed} />
          <Range label="Iris glow" value={irisGlow} min={0.35} max={1.6} step={0.05} onChange={setIrisGlow} />
          <Range label="Earth reflection" value={earth} min={0} max={2} step={0.05} onChange={setEarth} />
          <Range label="Globe rotation" value={globeSpeed} min={0} max={2} step={0.05} onChange={setGlobeSpeed} />
          <Range label="Earth X" value={earthX} min={-0.56} max={-0.16} step={0.005} onChange={setEarthX} />
          <Range label="Earth Y" value={earthY} min={0.34} max={0.84} step={0.01} onChange={setEarthY} />
          <Range label="Earth scale" value={earthScale} min={0.72} max={1.3} step={0.01} onChange={setEarthScale} />
          <Range label="Earth lift" value={earthLift} min={0} max={1.8} step={0.05} onChange={setEarthLift} />
          <Range label="Reveal grain" value={earthGrain} min={0} max={1.8} step={0.05} onChange={setEarthGrain} />
          <Range label="Blink duration" value={blinkDuration} min={0.4} max={1.1} step={0.02} onChange={setBlinkDuration} />
          <Range label="Blink pose" value={blinkPose} min={0} max={1} step={0.02} onChange={setBlinkPose} />
        </div>
        <div className="panel-actions">
          <button className={`lab-button ${paused ? "active" : ""}`} type="button" onClick={() => setPaused((value) => !value)}>{paused ? "resume" : "pause"}</button>
          <button className="lab-button" type="button" onClick={requestBlink}>blink now</button>
          <button className={`lab-button ${blinkPose > 0.5 ? "active" : ""}`} type="button" onClick={() => setBlinkPose((value) => value > 0.5 ? 0 : 1)}>{blinkPose > 0.5 ? "open eye" : "hold closed"}</button>
          <button className="lab-button" type="button" onClick={replayEntrance}>replay entrance</button>
          <button className={`lab-button ${reference ? "active" : ""}`} type="button" onClick={() => setReference((value) => !value)}>reference</button>
          <button className="lab-button" type="button" onClick={reset}>reset</button>
          <button className="lab-button" type="button" onClick={() => setPanel(false)}>clean preview</button>
        </div>
      </section>
      <button className={`panel-toggle ${panel ? "" : "visible"}`} type="button" onClick={() => setPanel(true)}>show controls</button>
    </main>
  );
}

function Range({ label, value, min, max, step, onChange }: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (value: number) => void;
}) {
  const id = `control-${label.toLowerCase().replace(/\s+/g, "-")}`;
  return (
    <div className="control">
      <label htmlFor={id}><span>{label}</span><output>{value.toFixed(2)}</output></label>
      <input id={id} type="range" min={min} max={max} step={step} value={value} onChange={(event) => onChange(Number(event.target.value))} />
    </div>
  );
}
