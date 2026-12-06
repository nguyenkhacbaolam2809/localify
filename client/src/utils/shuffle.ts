/**
 * Generates a Fisher-Yates permutation of queue indices [0..length-1].
 * When `currentIndex` is valid, it is placed at position 0 so remaining tracks
 * play without repeating until the full cycle completes.
 */
export function createShuffledOrder(
  length: number,
  currentIndex: number,
  avoidFirstIndex?: number,
  randomFn: () => number = Math.random,
): number[] {
  if (length <= 0) return [];

  const pool: number[] = [];
  const hasCurrent = currentIndex >= 0 && currentIndex < length;

  for (let i = 0; i < length; i++) {
    if (!hasCurrent || i !== currentIndex) {
      pool.push(i);
    }
  }

  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(randomFn() * (i + 1));
    const tmp = pool[i];
    pool[i] = pool[j];
    pool[j] = tmp;
  }

  if (hasCurrent) {
    return [currentIndex, ...pool];
  }

  if (avoidFirstIndex !== undefined && pool.length > 1 && pool[0] === avoidFirstIndex) {
    const tmp = pool[0];
    pool[0] = pool[1];
    pool[1] = tmp;
  }

  return pool;
}
