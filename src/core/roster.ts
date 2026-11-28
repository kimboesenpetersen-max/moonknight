// Hvem styrer hvilken ridder. Op til 4 pladser; en enhed kan kun styre én ridder ad gangen.
import type { DeviceId } from './input';

export const MAX_PLAYERS = 4;

export class Roster {
  readonly slots: (DeviceId | null)[] = Array(MAX_PLAYERS).fill(null);

  /** Giver enheden den første ledige ridder. Returnerer pladsens nummer, eller -1. */
  join(device: DeviceId): number {
    if (this.slots.includes(device)) return -1;
    const i = this.slots.indexOf(null);
    if (i === -1) return -1;
    this.slots[i] = device;
    return i;
  }

  leave(device: DeviceId): number {
    const i = this.slots.indexOf(device);
    if (i !== -1) this.slots[i] = null;
    return i;
  }

  indexOf(device: DeviceId): number {
    return this.slots.indexOf(device);
  }

  get count(): number {
    return this.slots.filter(Boolean).length;
  }

  get full(): boolean {
    return this.count >= MAX_PLAYERS;
  }
}
