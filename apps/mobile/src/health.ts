import { HEALTH_ACCESS, type HealthAccess, type HealthAvailability, type HealthStore } from '@fc/app';
import NativeHealthStore from '../specs/NativeHealthStore';

const isAccess = (key: string): key is HealthAccess => (HEALTH_ACCESS as readonly string[]).includes(key);

function toAvailability(status: string): HealthAvailability {
  return status === 'available' || status === 'update_required' ? status : 'unavailable';
}

/** Health Connect through the FcHealthStore TurboModule. */
export const androidHealthStore: HealthStore = {
  availability: async () => toAvailability(await NativeHealthStore.availability()),
  granted: async () => (await NativeHealthStore.granted()).filter(isAccess),
  requestAccess: async () => (await NativeHealthStore.requestAccess()).filter(isAccess),
  revokeAccess: () => NativeHealthStore.revokeAccess(),
  writeWorkouts: (workouts) => NativeHealthStore.writeWorkouts(workouts),
  writeWeights: (weights) => NativeHealthStore.writeWeights(weights),
  deleteWeights: (ids) => NativeHealthStore.deleteWeights(ids),
  readWeights: (sinceMs) => NativeHealthStore.readWeights(sinceMs),
};
