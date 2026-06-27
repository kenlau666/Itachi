/**
 * Memory key conventions. Keys are declared before spawn, never improvised
 * (principle #4). The convention is `job/role/index`, which keeps keys unique,
 * sortable, and self-describing.
 */

export function jobKey(job: string, role: string, index: number): string {
  return `${job}/${role}/${index}`;
}

export interface ParsedKey {
  job: string;
  role: string;
  index: number;
}

export function parseKey(key: string): ParsedKey | null {
  const parts = key.split("/");
  if (parts.length !== 3) return null;
  const index = Number.parseInt(parts[2], 10);
  if (!Number.isFinite(index)) return null;
  return { job: parts[0], role: parts[1], index };
}
