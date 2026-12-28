import type { ExerciseMedia } from '@fc/contracts';
import { CANVAS, pingPong, renderFigure, type Primitive } from '@fc/figure';
import React, { useEffect, useMemo, useState } from 'react';
import { AccessibilityInfo } from 'react-native';
import Svg, { Circle, Line, Rect } from 'react-native-svg';
import { figurePalette } from '../theme';

const CYCLE_MS = 2600;
const FRAME_MS = 33;

function usePhase(animated: boolean): number {
  const [phase, setPhase] = useState(0);
  useEffect(() => {
    if (!animated) return undefined;
    let raf = 0;
    let last = 0;
    let start: number | null = null;
    const loop = (now: number) => {
      start ??= now;
      if (now - last >= FRAME_MS) {
        last = now;
        setPhase(((now - start) % CYCLE_MS) / CYCLE_MS);
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [animated]);
  return phase;
}

function useReduceMotion(): boolean {
  const [reduce, setReduce] = useState(false);
  useEffect(() => {
    let alive = true;
    AccessibilityInfo.isReduceMotionEnabled().then(
      (on) => alive && setReduce(on),
      () => undefined,
    );
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduce);
    return () => {
      alive = false;
      sub.remove();
    };
  }, []);
  return reduce;
}

function draw(p: Primitive, i: number) {
  const color = figurePalette[p.role];
  switch (p.kind) {
    case 'line':
      return <Line key={i} x1={p.x1} y1={p.y1} x2={p.x2} y2={p.y2} stroke={color} strokeWidth={p.width} strokeLinecap="round" />;
    case 'circle':
      return p.filled ? (
        <Circle key={i} cx={p.cx} cy={p.cy} r={p.r} fill={color} />
      ) : (
        <Circle key={i} cx={p.cx} cy={p.cy} r={p.r} fill="none" stroke={color} strokeWidth={3} />
      );
    case 'rect':
      return <Rect key={i} x={p.x} y={p.y} width={p.w} height={p.h} fill="none" stroke={color} strokeWidth={3} />;
  }
}

/** Original parametric illustration; loops between the two key poses of the exercise. */
export function ExerciseFigure({
  media,
  size,
  animated = true,
  label,
}: Readonly<{
  media: ExerciseMedia;
  size: number;
  animated?: boolean;
  label: string;
}>) {
  const reduceMotion = useReduceMotion();
  const moving = animated && !reduceMotion;
  const phase = usePhase(moving);
  const prims = useMemo(() => renderFigure(media, moving ? pingPong(phase) : 0), [media, phase, moving]);
  return (
    <Svg width={size} height={size} viewBox={`0 0 ${CANVAS} ${CANVAS}`} accessibilityLabel={label} accessible>
      {prims.map((p, i) => draw(p, i))}
    </Svg>
  );
}
