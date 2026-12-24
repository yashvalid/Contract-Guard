interface ParsedSemVer {
  major: number;
  minor: number;
  patch: number;
  prerelease: string[];
}

const SEMVER_RE = /^v?(\d+)(?:\.(\d+))?(?:\.(\d+))?(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/;

export function parseSemVer(version: string): ParsedSemVer | null {
  const match = SEMVER_RE.exec((version || "").trim());
  if (!match) return null;
  return {
    major: Number(match[1]),
    minor: match[2] !== undefined ? Number(match[2]) : 0,
    patch: match[3] !== undefined ? Number(match[3]) : 0,
    prerelease: match[4] ? match[4].split(".") : [],
  };
}

/**
 * Compares two version strings using SemVer 2.0.0 precedence.
 * Returns > 0 if `a > b`, < 0 if `a < b`, 0 if equal.
 */
export function compareSemVer(a: string, b: string): number {
  const pa = parseSemVer(a);
  const pb = parseSemVer(b);

  if (pa && pb) {
    if (pa.major !== pb.major) return pa.major - pb.major;
    if (pa.minor !== pb.minor) return pa.minor - pb.minor;
    if (pa.patch !== pb.patch) return pa.patch - pb.patch;

    // A release version has higher precedence than a pre-release (2.0.0 > 2.0.0-beta.1)
    const aHasPre = pa.prerelease.length > 0;
    const bHasPre = pb.prerelease.length > 0;
    if (!aHasPre && !bHasPre) return 0;
    if (!aHasPre && bHasPre) return 1;
    if (aHasPre && !bHasPre) return -1;

    const len = Math.max(pa.prerelease.length, pb.prerelease.length);
    for (let i = 0; i < len; i++) {
      const segA = pa.prerelease[i];
      const segB = pb.prerelease[i];
      if (segA === undefined) return -1;
      if (segB === undefined) return 1;
      if (segA === segB) continue;

      const numA = /^\d+$/.test(segA) ? Number(segA) : null;
      const numB = /^\d+$/.test(segB) ? Number(segB) : null;
      if (numA !== null && numB !== null) return numA - numB;
      if (numA !== null) return -1;
      if (numB !== null) return 1;
      return segA < segB ? -1 : 1;
    }
    return 0;
  }

  if (pa && !pb) return 1;
  if (!pa && pb) return -1;
  return a.localeCompare(b);
}

export function pickLatestContractRow<T extends { version: string; created_at?: Date | string }>(
  rows: T[]
): T | null {
  if (rows.length === 0) return null;
  return rows.reduce((best, candidate) => {
    const cmp = compareSemVer(candidate.version, best.version);
    if (cmp > 0) return candidate;
    if (cmp < 0) return best;
    const candTime = candidate.created_at ? Date.parse(String(candidate.created_at)) : 0;
    const bestTime = best.created_at ? Date.parse(String(best.created_at)) : 0;
    return candTime > bestTime ? candidate : best;
  });
}

export function normalizeEnvironment(env?: string | null): string {
  const cleaned = (env || "").trim().toLowerCase();
  if (!cleaned) return "production";
  return cleaned.replace(/[^a-z0-9_-]/g, "") || "production";
}
