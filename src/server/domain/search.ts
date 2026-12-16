// Pure rules of smart search (US-11b). The SQL that uses them is in src/lib/products.ts.

/** At most this many words of a search are used; more add little and cost more. */
export const MAX_SEARCH_WORDS = 8;

/** Words this long or longer may match with typos; shorter ones only as written ("mug" ≠ "must"). */
export const FUZZY_MIN_LENGTH = 4;

/**
 * pg_trgm word similarity a word needs to count as a typo match (0–1). 0.45 lets "lether" find
 * "Leather" (0.5) and "cerramic" find "Ceramic" (0.7).
 */
export const WORD_SIMILARITY_THRESHOLD = 0.45;

/** How much a match counts, by where it is found: the product name counts most. */
export const SEARCH_WEIGHTS = { name: 3, category: 2, store: 2, description: 1 } as const;

/** Live search suggestions start at this many characters and show at most this many products. */
export const MIN_SUGGEST_LENGTH = 2;
export const SUGGESTION_LIMIT = 6;

/**
 * The words of a search: lower case, each once, in the order typed, at most 8.
 * Every word must match on its own, in any order ("mug ceramic" finds "Ceramic Mug Set").
 */
export function searchWords(q: string): string[] {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  return [...new Set(words)].slice(0, MAX_SEARCH_WORDS);
}

/** Whether a word may match with typos (long enough for trigrams to mean something). */
export function allowsTypos(word: string): boolean {
  return [...word].length >= FUZZY_MIN_LENGTH;
}
