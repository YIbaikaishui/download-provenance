import type { ProvenanceRecord } from './types';

/**
 * Extract a normalized hostname for display. Returns '' for empty,
 * malformed, or non-http(s) URLs (chrome://, about:, file: …).
 */
export function extractDomain(url: string | undefined | null): string {
  if (!url) return '';
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return '';
    return parsed.hostname.replace(/^www\./i, '').toLowerCase();
  } catch {
    return '';
  }
}

export function recordHaystack(record: ProvenanceRecord): string {
  return [
    record.filename,
    record.domain,
    record.pageTitle,
    record.contextSnippet,
    record.note,
    ...record.tags,
  ]
    .join('\n')
    .toLowerCase();
}

/** Every whitespace-separated term must appear somewhere in the record. */
export function matchesQuery(record: ProvenanceRecord, query: string): boolean {
  const normalized = query.trim().toLowerCase();
  if (!normalized) return true;
  const haystack = recordHaystack(record);
  return normalized.split(/\s+/).every((term) => haystack.includes(term));
}

export interface FilterOptions {
  query?: string;
  domain?: string | null;
}

export function filterRecords(
  records: readonly ProvenanceRecord[],
  options: FilterOptions = {},
): ProvenanceRecord[] {
  const { query = '', domain = null } = options;
  return records.filter(
    (record) =>
      (domain === null || record.domain === domain) && matchesQuery(record, query),
  );
}

export interface DomainCount {
  domain: string;
  count: number;
}

export function countDomains(records: readonly ProvenanceRecord[]): DomainCount[] {
  const counts = new Map<string, number>();
  for (const record of records) {
    if (!record.domain) continue;
    counts.set(record.domain, (counts.get(record.domain) ?? 0) + 1);
  }
  return [...counts.entries()]
    .map(([domain, count]) => ({ domain, count }))
    .sort((a, b) => b.count - a.count || a.domain.localeCompare(b.domain));
}

/** Top N non-empty domains for the filter chips. */
export function topDomains(
  records: readonly ProvenanceRecord[],
  n = 5,
): DomainCount[] {
  return countDomains(records).slice(0, n);
}
