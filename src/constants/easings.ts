import type { EasingName } from '../types/project';

const PI = Math.PI;
const c1 = 1.70158;
const c3 = c1 + 1;

function cubicBezierValue(t: number, x1: number, y1: number, x2: number, y2: number): number {
  const clamped = Math.max(0, Math.min(1, t));
  let u = clamped;
  for (let i = 0; i < 6; i++) {
    const inv = 1 - u;
    const x = 3 * inv * inv * u * x1 + 3 * inv * u * u * x2 + u * u * u;
    const dx = 3 * inv * inv * x1 + 6 * inv * u * (x2 - x1) + 3 * u * u * (1 - x2);
    if (Math.abs(dx) < 1e-6) break;
    u = Math.max(0, Math.min(1, u - (x - clamped) / dx));
  }
  const inv = 1 - u;
  return 3 * inv * inv * u * y1 + 3 * inv * u * u * y2 + u * u * u;
}

export const EASING_FUNCTIONS: Record<Exclude<EasingName, 'custom'>, (t: number) => number> = {
  linear: (t) => t,
  'ease-in': (t) => t * t,
  'ease-out': (t) => 1 - (1 - t) * (1 - t),
  'ease-in-out': (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2),
  'quad-in': (t) => t * t,
  'quad-out': (t) => 1 - (1 - t) * (1 - t),
  'quad-in-out': (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2),
  'cubic-in': (t) => t * t * t,
  'cubic-out': (t) => 1 - Math.pow(1 - t, 3),
  'cubic-in-out': (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
  'expo-in-out': (t) =>
    t <= 0 ? 0 : t >= 1 ? 1 : t < 0.5 ? Math.pow(2, 20 * t - 10) / 2 : (2 - Math.pow(2, -20 * t + 10)) / 2,
  'back-in': (t) => c3 * t * t * t - c1 * t * t,
  'back-out': (t) => 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2),
  bounce: (t) => {
    const n1 = 7.5625;
    const d1 = 2.75;
    if (t < 1 / d1) return n1 * t * t;
    if (t < 2 / d1) return n1 * (t -= 1.5 / d1) * t + 0.75;
    if (t < 2.5 / d1) return n1 * (t -= 2.25 / d1) * t + 0.9375;
    return n1 * (t -= 2.625 / d1) * t + 0.984375;
  },
  elastic: (t) =>
    t <= 0 ? 0 : t >= 1 ? 1 : Math.pow(2, -10 * t) * Math.sin((t * 10 - 0.75) * ((2 * PI) / 3)) + 1,
  spring: (t) => {
    const s = 1 - Math.cos(t * Math.PI * 2.5) * Math.exp(-t * 5.2);
    return t <= 0 ? 0 : t >= 1 ? 1 : s;
  },
};

export const EASING_OPTIONS: { value: EasingName; label: string }[] = [
  { value: 'linear', label: 'Linear' },
  { value: 'ease-in', label: 'Ease In' },
  { value: 'ease-out', label: 'Ease Out' },
  { value: 'ease-in-out', label: 'Ease In-Out' },
  { value: 'cubic-in', label: 'Cubic In' },
  { value: 'cubic-out', label: 'Cubic Out' },
  { value: 'cubic-in-out', label: 'Cubic In-Out' },
  { value: 'quad-in', label: 'Quad In' },
  { value: 'quad-out', label: 'Quad Out' },
  { value: 'quad-in-out', label: 'Quad In-Out' },
  { value: 'expo-in-out', label: 'Expo In-Out' },
  { value: 'back-in', label: 'Back In' },
  { value: 'back-out', label: 'Back Out' },
  { value: 'bounce', label: 'Bounce' },
  { value: 'elastic', label: 'Elastic' },
  { value: 'custom', label: 'Custom Bezier' },
];

export function evaluateEasing(
  t: number,
  name: EasingName = 'linear',
  cubicBezier?: [number, number, number, number]
): number {
  const clamped = Math.max(0, Math.min(1, t));
  if (name === 'custom' && cubicBezier) {
    return cubicBezierValue(clamped, cubicBezier[0], cubicBezier[1], cubicBezier[2], cubicBezier[3]);
  }
  const normalized = (name || 'linear').replace(/\s+/g, '-') as Exclude<EasingName, 'custom'>;
  const fn = EASING_FUNCTIONS[normalized] || EASING_FUNCTIONS.linear;
  return fn(clamped);
}
