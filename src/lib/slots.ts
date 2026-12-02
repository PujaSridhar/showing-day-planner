import { formatHour } from "./time";

/** Daytime showing slots, two hours each, Toronto time. */
export const SLOT_STARTS = [10, 12, 14, 16] as const;
export type SlotStart = (typeof SLOT_STARTS)[number];
export const SLOT_HOURS = 2;

export const isSlotStart = (value: unknown): value is SlotStart =>
  typeof value === "number" && (SLOT_STARTS as readonly number[]).includes(value);

/** 14 -> "2–4 PM", 10 -> "10 AM–12 PM" */
export function slotLabel(start: number): string {
  const end = start + SLOT_HOURS;
  const a = formatHour(start);
  const b = formatHour(end);
  return a.slice(-2) === b.slice(-2) ? `${a.slice(0, -3)}–${b}` : `${a}–${b}`;
}
