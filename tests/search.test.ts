import { describe, expect, it } from 'vitest';
import {
  countDomains,
  extractDomain,
  filterRecords,
  matchesQuery,
  topDomains,
} from '../src/shared/search';
import type { ProvenanceRecord } from '../src/shared/types';

function makeRecord(overrides: Partial<ProvenanceRecord> = {}): ProvenanceRecord {
  return {
    id: 'r1',
    downloadId: 1,
    filename: 'invoice-2026.pdf',
    downloadUrl: 'https://www.acme.com/files/invoice.pdf',
    pageUrl: 'https://www.acme.com/billing',
    pageTitle: 'Billing documents',
    contextSnippet: 'Download your monthly invoice',
    domain: 'acme.com',
    mime: 'application/pdf',
    fileSize: 2048,
    createdAt: 1,
    note: 'tax filing',
    tags: ['finance', '2026'],
    ...overrides,
  };
}

describe('extractDomain', () => {
  it('normalizes http and https hostnames', () => {
    expect(extractDomain('https://www.Example.com/path?x=1')).toBe('example.com');
    expect(extractDomain('http://sub.example.co.uk/a')).toBe('sub.example.co.uk');
    expect(extractDomain('https://example.com:8443/x')).toBe('example.com');
  });

  it('returns empty for empty, malformed, or non-http URLs', () => {
    expect(extractDomain('')).toBe('');
    expect(extractDomain(null)).toBe('');
    expect(extractDomain(undefined)).toBe('');
    expect(extractDomain('not a url')).toBe('');
    expect(extractDomain('chrome://extensions')).toBe('');
    expect(extractDomain('file:///tmp/a.pdf')).toBe('');
    expect(extractDomain('about:blank')).toBe('');
  });
});

describe('matchesQuery', () => {
  it('matches on filename, domain, page title, snippet, note, and tags', () => {
    const record = makeRecord();
    for (const term of [
      'invoice',
      'acme',
      'billing',
      'monthly',
      'tax',
      'finance',
    ]) {
      expect(matchesQuery(record, term)).toBe(true);
    }
  });

  it('is case insensitive', () => {
    expect(matchesQuery(makeRecord(), 'INVOICE')).toBe(true);
  });

  it('requires every term to match', () => {
    expect(matchesQuery(makeRecord(), 'invoice finance')).toBe(true);
    expect(matchesQuery(makeRecord(), 'invoice missing')).toBe(false);
  });

  it('treats blank queries as a match', () => {
    expect(matchesQuery(makeRecord(), '')).toBe(true);
    expect(matchesQuery(makeRecord(), '   ')).toBe(true);
  });
});

describe('filterRecords', () => {
  const records = [
    makeRecord({ id: 'a', domain: 'acme.com', createdAt: 3 }),
    makeRecord({
      id: 'b',
      domain: 'github.com',
      filename: 'repo.zip',
      pageTitle: 'GitHub repository',
      note: '',
      tags: [],
      createdAt: 2,
    }),
    makeRecord({
      id: 'c',
      domain: 'acme.com',
      filename: 'receipt.txt',
      pageTitle: 'Receipt',
      note: 'expense',
      tags: ['work'],
      createdAt: 1,
    }),
  ];

  it('filters by keyword', () => {
    expect(filterRecords(records, { query: 'receipt' }).map((r) => r.id)).toEqual([
      'c',
    ]);
  });

  it('filters by domain', () => {
    expect(filterRecords(records, { domain: 'acme.com' }).map((r) => r.id)).toEqual([
      'a',
      'c',
    ]);
  });

  it('combines keyword and domain filters', () => {
    expect(
      filterRecords(records, { query: 'expense', domain: 'acme.com' }).map(
        (r) => r.id,
      ),
    ).toEqual(['c']);
    expect(
      filterRecords(records, { query: 'expense', domain: 'github.com' }),
    ).toEqual([]);
  });

  it('returns everything with no filters', () => {
    expect(filterRecords(records)).toHaveLength(3);
  });
});

describe('domain counts', () => {
  const records = [
    makeRecord({ id: '1', domain: 'acme.com' }),
    makeRecord({ id: '2', domain: 'acme.com' }),
    makeRecord({ id: '3', domain: 'github.com' }),
    makeRecord({ id: '4', domain: 'docs.python.org' }),
    makeRecord({ id: '5', domain: '' }),
  ];

  it('counts domains, ignoring empty ones', () => {
    expect(countDomains(records)).toEqual([
      { domain: 'acme.com', count: 2 },
      { domain: 'docs.python.org', count: 1 },
      { domain: 'github.com', count: 1 },
    ]);
  });

  it('returns the top N for filter chips', () => {
    expect(topDomains(records, 2)).toEqual([
      { domain: 'acme.com', count: 2 },
      { domain: 'docs.python.org', count: 1 },
    ]);
  });
});
