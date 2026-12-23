// =============================================================
// BGMtag — Fuzzy matching helpers
// =============================================================

export interface FuzzyMatch<T> {
  item: T;
  score: number; // higher is better
}

// Levenshtein-based fuzzy match
export function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  const dp: number[][] = Array.from({ length: m + 1 }, () =>
    new Array(n + 1).fill(0)
  );
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(
        dp[i - 1][j] + 1,
        dp[i][j - 1] + 1,
        dp[i - 1][j - 1] + cost
      );
    }
  }
  return dp[m][n];
}

// Normalized similarity score (0..1, higher is better)
export function similarity(a: string, b: string): number {
  if (!a || !b) return 0;
  const aa = a.toLowerCase().trim();
  const bb = b.toLowerCase().trim();
  if (aa === bb) return 1;
  const dist = levenshtein(aa, bb);
  const longest = Math.max(aa.length, bb.length);
  return longest === 0 ? 1 : 1 - dist / longest;
}

// Find top-N matches above the given threshold
export function findMatches<T>(
  query: string,
  candidates: T[],
  getter: (item: T) => string,
  opts: { topN?: number; threshold?: number } = {}
): FuzzyMatch<T>[] {
  const { topN = 5, threshold = 0.55 } = opts;
  if (!query.trim() || candidates.length === 0) return [];
  return candidates
    .map((item) => ({ item, score: similarity(query, getter(item)) }))
    .filter((m) => m.score >= threshold)
    .sort((a, b) => b.score - a.score)
    .slice(0, topN);
}

// Prefix / substring match (faster for autocomplete)
export function prefixMatches<T>(
  query: string,
  candidates: T[],
  getter: (item: T) => string,
  topN = 8
): T[] {
  const q = query.toLowerCase().trim();
  if (!q) return [];
  const out: { item: T; score: number }[] = [];
  for (const item of candidates) {
    const name = getter(item).toLowerCase();
    if (name.startsWith(q)) {
      out.push({ item, score: 2 });
    } else if (name.includes(q)) {
      out.push({ item, score: 1 });
    }
  }
  return out
    .sort((a, b) => b.score - a.score || getter(a.item).length - getter(b.item).length)
    .slice(0, topN)
    .map((x) => x.item);
}
