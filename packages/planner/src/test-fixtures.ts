import type { Location, Profile, ScheduleDay } from '@fc/contracts';

export const HOME_BARE: Location = {
  id: 'home',
  kind: 'home',
  name: 'У дома',
  equipment: ['wall', 'chair'],
  floorAvailable: true,
  noiseSensitive: true,
};

export const GYM: Location = {
  id: 'gym',
  kind: 'gym',
  name: 'В залата',
  equipment: [
    'bench',
    'dumbbells',
    'cable_station',
    'machine_leg_press',
    'machine_chest_press',
    'machine_incline_press',
    'machine_seated_row',
    'machine_lat_pulldown',
    'machine_leg_curl',
    'machine_leg_extension',
    'machine_shoulder_press',
    'stationary_bike',
    'treadmill',
    'mat',
    'wall',
  ],
  floorAvailable: true,
  noiseSensitive: false,
};

export const day = (weekday: number, locationId: string, minutes: number, mode: ScheduleDay['mode'] = 'auto'): ScheduleDay => ({
  weekday,
  locationId,
  minutes,
  mode,
});

export function makeProfile(overrides: Partial<Profile> = {}): Profile {
  return {
    schemaVersion: 3,
    id: '0b8f7c1e-4d2a-4c3b-9a1e-2f6d5c4b3a21',
    createdAtUtc: '2026-12-27T10:00:00.000Z',
    updatedAtUtc: '2026-12-27T10:00:00.000Z',
    locale: 'bg',
    timezone: 'Europe/Sofia',
    adultConfirmed: true,
    age: 42,
    goal: 'general_fitness',
    trainingStyle: 'calisthenics',
    styleSuggested: false,
    commandTone: 'calm',
    weightExperience: 'beginner',
    knownExerciseIds: [],
    dailyActivity: 'sedentary',
    chairStandComfort: 'yes',
    wallSupportComfort: 'yes',
    safety: { doctorProhibition: false, symptomsOnExertion: false, currentPain: false, specialConditions: false, unsure: false },
    excludedTags: [],
    locations: [HOME_BARE],
    schedule: [day(1, 'home', 15), day(3, 'home', 15), day(6, 'home', 15)],
    tracking: { weight: false, waist: false, journal: false, watch: false },
    loadSteps: {},
    preferences: { demoMedia: 'video', voiceGuide: 'full' },
    ...overrides,
  };
}

export const PLAN_ID = '6a0c2f3e-1b4d-4e5f-8a9b-0c1d2e3f4a5b';
