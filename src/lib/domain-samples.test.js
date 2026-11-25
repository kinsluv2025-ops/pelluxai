import { describe, expect, it } from 'vitest';
import { makeDomainSamples } from './domain-samples';
import { domainPriceSchema } from './domain-price';

describe('requested example domain listings', () => {
  it('accepts 99 cents and rejects prices below it', () => {
    expect(domainPriceSchema.safeParse(99).success).toBe(true);
    expect(domainPriceSchema.safeParse(98).success).toBe(false);
  });
  it('creates exactly 1,000 unique names', () => {
    const rows = makeDomainSamples();
    expect(rows).toHaveLength(1000);
    expect(new Set(rows.map(row => row.name)).size).toBe(1000);
  });
  it('prices every example at $0.99', () => {
    expect(makeDomainSamples().every(row => row.price_cents === 99)).toBe(true);
  });
  it('keeps every example a non-purchasable sample', () => {
    expect(makeDomainSamples().every(row => row.is_demo === true)).toBe(true);
  });
  it('includes 500 .com and 500 .ai names', () => {
    expect(makeDomainSamples().filter(row => row.name.endsWith('.com'))).toHaveLength(500);
    expect(makeDomainSamples().filter(row => row.name.endsWith('.ai'))).toHaveLength(500);
  });
});