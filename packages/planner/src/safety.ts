import type { Profile, Readiness } from '@fc/contracts';

export type SafetyScreen =
  | { status: 'ok'; reasonCodes: [] }
  | { status: 'caution'; reasonCodes: string[] }
  | { status: 'blocked'; reasonCodes: string[] };

const BLOCKING: readonly (keyof Profile['safety'])[] = [
  'doctorProhibition',
  'symptomsOnExertion',
  'currentPain',
  'specialConditions',
];

const REASON: Record<keyof Profile['safety'], string> = {
  doctorProhibition: 'safety_doctor_prohibition',
  symptomsOnExertion: 'safety_symptoms_on_exertion',
  currentPain: 'safety_current_pain',
  specialConditions: 'safety_special_conditions',
  unsure: 'safety_unsure',
};

/** Safety comes first: contraindications stop automatic planning and suggest a consultation. */
export function screenProfile(profile: Pick<Profile, 'adultConfirmed' | 'age' | 'safety'>): SafetyScreen {
  if (!profile.adultConfirmed || profile.age < 18) {
    return { status: 'blocked', reasonCodes: ['safety_minor'] };
  }
  const blocking = BLOCKING.filter((k) => profile.safety[k]).map((k) => REASON[k]);
  if (blocking.length > 0) {
    return { status: 'blocked', reasonCodes: blocking };
  }
  if (profile.safety.unsure) {
    return { status: 'caution', reasonCodes: [REASON.unsure] };
  }
  return { status: 'ok', reasonCodes: [] };
}

export type ReadinessAction = 'proceed' | 'offer_easier' | 'suggest_rest' | 'stop';

export function readinessAction(readiness: Readiness): { action: ReadinessAction; reasonCode: string } {
  switch (readiness) {
    case 'normal':
      return { action: 'proceed', reasonCode: 'readiness_normal' };
    case 'tired':
      return { action: 'offer_easier', reasonCode: 'readiness_tired' };
    case 'unwell':
      return { action: 'suggest_rest', reasonCode: 'readiness_unwell' };
    case 'pain':
      return { action: 'stop', reasonCode: 'readiness_pain' };
  }
}
