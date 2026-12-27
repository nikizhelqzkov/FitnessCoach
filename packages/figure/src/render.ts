import type { ExerciseMedia, FigurePin, FigureProp } from '@fc/contracts';
import { getPose, type Pose } from './poses';

export const CANVAS = 200;
export const FLOOR_Y = 190;

const SEG = { torso: 52, headR: 10, upperArm: 30, forearm: 28, thigh: 44, shin: 42 } as const;

export interface Point {
  x: number;
  y: number;
}

export interface Skeleton {
  hip: Point;
  neck: Point;
  head: Point;
  elbowN: Point;
  handN: Point;
  elbowF: Point;
  handF: Point;
  kneeN: Point;
  footN: Point;
  kneeF: Point;
  footF: Point;
}

export type PrimitiveRole = 'near' | 'far' | 'head' | 'prop' | 'floor' | 'cable';

export type Primitive =
  | { kind: 'line'; x1: number; y1: number; x2: number; y2: number; width: number; role: PrimitiveRole }
  | { kind: 'circle'; cx: number; cy: number; r: number; role: PrimitiveRole; filled: boolean }
  | { kind: 'rect'; x: number; y: number; w: number; h: number; role: PrimitiveRole };

const DEFAULT_AT: Record<FigurePin, readonly [number, number]> = {
  foot: [92, FLOOR_Y - 1],
  hand: [100, 26],
  hip: [100, 120],
  neck: [60, FLOOR_Y - 8],
};

const rad = (deg: number) => (deg * Math.PI) / 180;
const limbDir = (deg: number): Point => ({ x: Math.sin(rad(deg)), y: Math.cos(rad(deg)) });
const add = (p: Point, d: Point, len: number): Point => ({ x: p.x + d.x * len, y: p.y + d.y * len });

export function solvePose(p: Pose): Skeleton {
  const hip = { x: 0, y: 0 };
  const torsoDir = { x: Math.sin(rad(p.t)), y: -Math.cos(rad(p.t)) };
  const neck = add(hip, torsoDir, SEG.torso);
  const head = add(neck, torsoDir, SEG.headR + 3);
  const elbowN = add(neck, limbDir(p.an[0]), SEG.upperArm);
  const handN = add(elbowN, limbDir(p.an[1]), SEG.forearm);
  const elbowF = add(neck, limbDir(p.af[0]), SEG.upperArm);
  const handF = add(elbowF, limbDir(p.af[1]), SEG.forearm);
  const kneeN = add(hip, limbDir(p.ln[0]), SEG.thigh);
  const footN = add(kneeN, limbDir(p.ln[1]), SEG.shin);
  const kneeF = add(hip, limbDir(p.lf[0]), SEG.thigh);
  const footF = add(kneeF, limbDir(p.lf[1]), SEG.shin);
  return { hip, neck, head, elbowN, handN, elbowF, handF, kneeN, footN, kneeF, footF };
}

const mix = (a: number, b: number, k: number) => a + (b - a) * k;
/** Shortest angular path so limbs never swing through the body or the floor. */
const mixAngle = (a: number, b: number, k: number) => a + ((((b - a + 540) % 360) - 180) * k);
const mix2 = (a: readonly [number, number], b: readonly [number, number], k: number) =>
  [mixAngle(a[0], b[0], k), mixAngle(a[1], b[1], k)] as const;

export function lerpPose(a: Pose, b: Pose, k: number): Pose {
  return {
    t: mix(a.t, b.t, k),
    an: mix2(a.an, b.an, k),
    af: mix2(a.af, b.af, k),
    ln: mix2(a.ln, b.ln, k),
    lf: mix2(a.lf, b.lf, k),
  };
}

function pinPoint(s: Skeleton, pin: FigurePin): Point {
  switch (pin) {
    case 'foot':
      return s.footN;
    case 'hand':
      return s.handN;
    case 'hip':
      return s.hip;
    case 'neck':
      return s.neck;
  }
}

export function placeSkeleton(s: Skeleton, pin: FigurePin, at?: readonly [number, number]): Skeleton {
  const target = at ?? DEFAULT_AT[pin];
  const anchor = pinPoint(s, pin);
  const dx = target[0] - anchor.x;
  const dy = target[1] - anchor.y;
  const out = {} as Skeleton;
  for (const key of Object.keys(s) as (keyof Skeleton)[]) {
    out[key] = { x: s[key].x + dx, y: s[key].y + dy };
  }
  return out;
}

/** Smooth back-and-forth: 0 → 1 → 0 over one cycle. */
export function pingPong(cycle01: number): number {
  const c = ((cycle01 % 1) + 1) % 1;
  const linear = c < 0.5 ? c * 2 : 2 - c * 2;
  return 0.5 - Math.cos(linear * Math.PI) / 2;
}

export function frameSkeleton(media: ExerciseMedia, k: number): Skeleton {
  const from = getPose(media.from);
  const to = getPose(media.to);
  if (!from || !to) {
    throw new Error(`Unknown pose ${from ? media.to : media.from}`);
  }
  const placed = placeSkeleton(solvePose(lerpPose(from, to, k)), media.pin, media.at);
  if (media.at) return placed;
  return shiftX(placed, centeringOffset(media, from, to));
}

function shiftX(s: Skeleton, dx: number): Skeleton {
  if (dx === 0) return s;
  const out = {} as Skeleton;
  for (const key of Object.keys(s) as (keyof Skeleton)[]) out[key] = { x: s[key].x + dx, y: s[key].y };
  return out;
}

/** Without an explicit anchor, centre the union of both key poses horizontally so the animation never drifts. */
function centeringOffset(media: ExerciseMedia, from: Pose, to: Pose): number {
  const xs = [from, to].flatMap((p) => Object.values(placeSkeleton(solvePose(p), media.pin)).map((pt) => pt.x));
  const mid = (Math.min(...xs) + Math.max(...xs)) / 2;
  return Math.round(CANVAS / 2 - mid);
}

const line = (a: Point, b: Point, width: number, role: PrimitiveRole): Primitive => ({
  kind: 'line',
  x1: a.x,
  y1: a.y,
  x2: b.x,
  y2: b.y,
  width,
  role,
});

function bodyPrimitives(s: Skeleton): Primitive[] {
  const far: Primitive[] = [
    line(s.neck, s.elbowF, 6, 'far'),
    line(s.elbowF, s.handF, 6, 'far'),
    line(s.hip, s.kneeF, 7, 'far'),
    line(s.kneeF, s.footF, 7, 'far'),
  ];
  const near: Primitive[] = [
    line(s.hip, s.neck, 9, 'near'),
    line(s.hip, s.kneeN, 7, 'near'),
    line(s.kneeN, s.footN, 7, 'near'),
    line(s.neck, s.elbowN, 6, 'near'),
    line(s.elbowN, s.handN, 6, 'near'),
  ];
  return [...far, ...near, { kind: 'circle', cx: s.head.x, cy: s.head.y, r: 10, role: 'head', filled: true }];
}

function staticProps(props: readonly FigureProp[], a: Skeleton, b: Skeleton): Primitive[] {
  const out: Primitive[] = [];
  const lowHip = a.hip.y >= b.hip.y ? a.hip : b.hip;
  for (const prop of props) {
    switch (prop) {
      case 'wall': {
        const x = Math.max(a.handN.x, a.handF.x) + 4;
        out.push(line({ x, y: FLOOR_Y }, { x, y: 16 }, 4, 'prop'));
        break;
      }
      case 'chair': {
        const seatY = lowHip.y + 7;
        out.push(line({ x: lowHip.x - 16, y: seatY }, { x: lowHip.x + 14, y: seatY }, 4, 'prop'));
        out.push(line({ x: lowHip.x - 16, y: seatY }, { x: lowHip.x - 16, y: seatY - 42 }, 4, 'prop'));
        out.push(line({ x: lowHip.x - 14, y: seatY }, { x: lowHip.x - 14, y: FLOOR_Y }, 3, 'prop'));
        out.push(line({ x: lowHip.x + 12, y: seatY }, { x: lowHip.x + 12, y: FLOOR_Y }, 3, 'prop'));
        break;
      }
      case 'bench': {
        const lying = Math.abs(a.neck.y - a.hip.y) < 20;
        const x1 = (lying ? Math.min(a.hip.x, a.neck.x) : lowHip.x) - 16;
        const x2 = (lying ? Math.max(a.hip.x, a.neck.x) : lowHip.x) + 16;
        const y = (lying ? Math.max(a.hip.y, a.neck.y) : lowHip.y) + 8;
        out.push({ kind: 'rect', x: x1, y, w: x2 - x1, h: 6, role: 'prop' });
        out.push(line({ x: x1 + 6, y: y + 6 }, { x: x1 + 6, y: FLOOR_Y }, 3, 'prop'));
        out.push(line({ x: x2 - 6, y: y + 6 }, { x: x2 - 6, y: FLOOR_Y }, 3, 'prop'));
        break;
      }
      case 'bar': {
        const y = Math.min(a.handN.y, b.handN.y) - 2;
        const x = a.handN.x;
        out.push(line({ x: x - 40, y }, { x: x + 40, y }, 4, 'prop'));
        break;
      }
      case 'machine':
        out.push({ kind: 'rect', x: 168, y: 40, w: 22, h: FLOOR_Y - 40, role: 'prop' });
        break;
      case 'bike': {
        out.push({ kind: 'circle', cx: lowHip.x + 22, cy: FLOOR_Y - 24, r: 22, role: 'prop', filled: false });
        out.push(line({ x: lowHip.x - 10, y: lowHip.y + 6 }, { x: lowHip.x + 10, y: lowHip.y + 6 }, 4, 'prop'));
        out.push(line({ x: lowHip.x, y: lowHip.y + 6 }, { x: lowHip.x + 22, y: FLOOR_Y - 24 }, 3, 'prop'));
        out.push(line({ x: a.handN.x, y: a.handN.y }, { x: lowHip.x + 22, y: FLOOR_Y - 24 }, 3, 'prop'));
        break;
      }
      case 'treadmill':
      case 'elliptical':
        out.push({ kind: 'rect', x: 24, y: FLOOR_Y - 8, w: 150, h: 8, role: 'prop' });
        out.push(line({ x: 174, y: FLOOR_Y - 8 }, { x: 160, y: 96 }, 4, 'prop'));
        break;
      case 'mat':
        out.push({ kind: 'rect', x: 14, y: FLOOR_Y - 3, w: 172, h: 3, role: 'prop' });
        break;
      case 'block': {
        const top = a.handN.y + 3;
        out.push({ kind: 'rect', x: a.handN.x - 16, y: top, w: 32, h: Math.max(4, FLOOR_Y - top), role: 'prop' });
        break;
      }
      default:
        break;
    }
  }
  return out;
}

function dynamicProps(props: readonly FigureProp[], s: Skeleton, ref: Skeleton): Primitive[] {
  const out: Primitive[] = [];
  for (const prop of props) {
    switch (prop) {
      case 'dumbbell':
        for (const h of [s.handF, s.handN]) {
          out.push(line({ x: h.x - 7, y: h.y }, { x: h.x + 7, y: h.y }, 4, 'prop'));
          out.push({ kind: 'circle', cx: h.x - 7, cy: h.y, r: 4, role: 'prop', filled: true });
          out.push({ kind: 'circle', cx: h.x + 7, cy: h.y, r: 4, role: 'prop', filled: true });
        }
        break;
      case 'kettlebell':
        out.push({ kind: 'circle', cx: s.handN.x, cy: s.handN.y + 8, r: 7, role: 'prop', filled: true });
        break;
      case 'barbell':
        out.push({ kind: 'circle', cx: s.neck.x - 3, cy: s.neck.y + 2, r: 11, role: 'prop', filled: false });
        break;
      case 'band_front':
        out.push(line(s.handN, { x: 192, y: ref.handN.y }, 2, 'cable'));
        break;
      case 'band_back':
        out.push(line(s.handN, { x: 8, y: ref.handN.y }, 2, 'cable'));
        break;
      case 'band_feet':
        out.push(line(s.footN, s.handN, 2, 'cable'));
        break;
      case 'cable_low':
        out.push(line(s.handN, { x: 186, y: FLOOR_Y - 12 }, 2, 'cable'));
        out.push(line({ x: 190, y: FLOOR_Y }, { x: 190, y: 30 }, 4, 'prop'));
        break;
      case 'cable_back_low':
        out.push(line(s.handN, { x: 14, y: FLOOR_Y - 12 }, 2, 'cable'));
        out.push(line({ x: 10, y: FLOOR_Y }, { x: 10, y: 30 }, 4, 'prop'));
        break;
      case 'cable_mid':
        out.push(line(s.handN, { x: 186, y: ref.handN.y }, 2, 'cable'));
        out.push(line({ x: 190, y: FLOOR_Y }, { x: 190, y: 30 }, 4, 'prop'));
        break;
      case 'cable_high':
        out.push(line(s.handN, { x: ref.handN.x, y: 10 }, 2, 'cable'));
        out.push(line({ x: ref.handN.x - 24, y: s.handN.y }, { x: ref.handN.x + 24, y: s.handN.y }, 3, 'prop'));
        break;
      default:
        break;
    }
  }
  return out;
}

/** Renders one animation frame (k in [0,1] between the two key poses) as drawing primitives. */
export function renderFigure(media: ExerciseMedia, k: number): Primitive[] {
  const ref = frameSkeleton(media, 0);
  const end = frameSkeleton(media, 1);
  const current = k === 0 ? ref : frameSkeleton(media, k);
  return [
    line({ x: 4, y: FLOOR_Y + 2 }, { x: CANVAS - 4, y: FLOOR_Y + 2 }, 2, 'floor'),
    ...staticProps(media.props, ref, end),
    ...bodyPrimitives(current),
    ...dynamicProps(media.props, current, ref),
  ];
}
