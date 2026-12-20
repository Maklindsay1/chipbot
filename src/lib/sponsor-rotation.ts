/* Pure rotation rules for sponsor slots. No database, no clock, no imports, so
   `npm run check:sponsors` can test exactly the code the app runs.

   A slot holds one sponsor for a whole window. When the window changes, the
   slot moves one step on. That gives every sponsor an equal share over time,
   whatever the number of slots. */

export type SlotState = { window: number; index: number } | null;

export type SlotRotation = {
  /** Sponsor index for this slot. */
  index: number;
  /** True when the slot already had this sponsor in this window. */
  reuse: boolean;
};

/** Read "12345:2" back into a window and an index. */
export function parseSlot(value: string): SlotState {
  if (!value) return null;
  const [windowText, indexText] = value.split(":");
  const window = Number(windowText);
  const index = Number(indexText);
  if (!Number.isInteger(window) || !Number.isInteger(index) || index < 0) return null;
  return { window, index };
}

export function formatSlot(window: number, index: number): string {
  return `${window}:${index}`;
}

function mod(value: number, count: number): number {
  return ((value % count) + count) % count;
}

/** First sponsor this window that no other slot shows, so bots do not match. */
export function startIndex(used: number[], count: number, offset: number): number {
  if (count <= 0) return 0;
  const taken = new Set(used.map((value) => mod(value, count)));
  for (let step = 0; step < count; step += 1) {
    const index = mod(offset + step, count);
    if (!taken.has(index)) return index;
  }
  return mod(offset, count);
}

/**
 * Choose the sponsor for one slot.
 * held: the slot's stored value ("" for a new slot).
 * offset: where a brand-new slot starts (a stable hash of the slot name).
 * used: sponsors other slots show in this window, so a new slot picks a free one.
 */
export function rotateSlot(
  held: string,
  window: number,
  count: number,
  offset: number,
  used: number[] = [],
): SlotRotation {
  if (count <= 0) return { index: 0, reuse: true };
  const state = parseSlot(held);
  if (state && state.window === window) {
    return { index: mod(state.index, count), reuse: true };
  }
  const index = state ? mod(state.index + 1, count) : startIndex(used, count, offset);
  return { index, reuse: false };
}
