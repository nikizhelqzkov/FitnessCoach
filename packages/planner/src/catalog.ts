import type {
  CardMode,
  Equipment,
  ExcludableTag,
  ExerciseCard,
  ExerciseCategory,
  Location,
  MovementPattern,
  Profile,
} from '@fc/contracts';
import { hashString } from './rng';

export interface SelectionContext {
  equipment: ReadonlySet<Equipment>;
  floor: boolean;
  quiet: boolean;
  excludedTags: ReadonlySet<ExcludableTag>;
  allowBarbell: boolean;
  requireReviewed: boolean;
}

export function contextFor(profile: Profile, location: Location, requireReviewed: boolean): SelectionContext {
  return {
    equipment: new Set(location.equipment),
    floor: location.floorAvailable,
    quiet: location.noiseSensitive,
    excludedTags: new Set(profile.excludedTags),
    allowBarbell: profile.weightExperience === 'regular' && profile.knownExerciseIds.includes('fw.barbell_squat'),
    requireReviewed,
  };
}

/** "Тиха мисия": no floor, no noise, no jumping – regardless of the location. */
export function quietContext(ctx: SelectionContext): SelectionContext {
  return { ...ctx, floor: false, quiet: true, excludedTags: new Set([...ctx.excludedTags, 'jumping']) };
}

export function hasEquipment(card: ExerciseCard, available: ReadonlySet<Equipment>): boolean {
  return card.equipment.every((group) => group.some((e) => available.has(e)));
}

/** First available item of each requirement group – identifies which machine/tool a result belongs to. */
export function primaryEquipment(card: ExerciseCard, available: ReadonlySet<Equipment>): Equipment | undefined {
  for (const group of card.equipment) {
    const hit = group.find((e) => available.has(e) && e !== 'chair' && e !== 'wall' && e !== 'bench');
    if (hit) return hit;
  }
  return card.equipment[0]?.find((e) => available.has(e));
}

export function isEligible(card: ExerciseCard, ctx: SelectionContext, mode: CardMode): boolean {
  if (card.reviewStatus === 'retired') return false;
  if (ctx.requireReviewed && card.reviewStatus !== 'reviewed') return false;
  if (!card.modes.includes(mode)) return false;
  if (!hasEquipment(card, ctx.equipment)) return false;
  if (!ctx.floor && card.tags.includes('floor')) return false;
  if (ctx.quiet && card.noise !== 'quiet') return false;
  if (card.impact === 'high' && ctx.excludedTags.has('jumping')) return false;
  if (card.tags.includes('barbell_experience') && !ctx.allowBarbell) return false;
  return !card.tags.some((t) => ctx.excludedTags.has(t as ExcludableTag));
}

export interface PickOptions {
  pattern: MovementPattern;
  mode: CardMode;
  targetLevel: number;
  categoryPreference: readonly ExerciseCategory[];
  exclude: ReadonlySet<string>;
  preferIds: ReadonlySet<string>;
  seed: string;
  variant: number;
}

function levelScore(level: number, target: number): number {
  return level <= target ? target - level : 10 + (level - target);
}

/** Deterministic ranking: compound first, category preference, closeness to target level, known movements, seeded tie-break, id. */
export function rankCandidates(cards: readonly ExerciseCard[], ctx: SelectionContext, opts: PickOptions): ExerciseCard[] {
  const rankOf = (c: ExerciseCategory) => {
    const i = opts.categoryPreference.indexOf(c);
    return i === -1 ? 99 : i;
  };
  return cards
    .filter((c) => c.kind === 'main' && c.pattern === opts.pattern && !opts.exclude.has(c.id) && isEligible(c, ctx, opts.mode))
    .map((c) => ({
      c,
      key: [
        c.accessory ? 1 : 0,
        rankOf(c.category),
        levelScore(c.level, opts.targetLevel),
        opts.preferIds.has(c.id) ? 0 : 1,
        hashString(`${opts.seed}:${c.id}`),
      ] as const,
    }))
    .sort((a, b) => {
      for (let i = 0; i < a.key.length; i++) {
        const d = (a.key[i] as number) - (b.key[i] as number);
        if (d !== 0) return d;
      }
      if (a.c.id < b.c.id) return -1;
      return a.c.id > b.c.id ? 1 : 0;
    })
    .map((x) => x.c);
}

export function pickExercise(cards: readonly ExerciseCard[], ctx: SelectionContext, opts: PickOptions): ExerciseCard | undefined {
  const ranked = rankCandidates(cards, ctx, opts);
  return ranked[opts.variant] ?? ranked[0];
}

export function eligibleAuxiliary(
  cards: readonly ExerciseCard[],
  ctx: SelectionContext,
  kind: 'warmup' | 'cooldown',
): ExerciseCard[] {
  return cards.filter(
    (c) =>
      c.kind === kind &&
      c.reviewStatus !== 'retired' &&
      hasEquipment(c, ctx.equipment) &&
      !c.tags.some((t) => ctx.excludedTags.has(t as ExcludableTag)),
  );
}
