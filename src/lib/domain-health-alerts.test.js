import { describe, expect, it, vi } from 'vitest';
import { emailDomainFailures } from './domain-health-alerts.server';

const at = '2026-12-04T18:21:00.000Z';
const result = (host, name, level = 'fail') => ({ host, checks: [{ name, level, detail: 'Connection failed' }] });

describe('domain health emails', () => {
  for (const name of ['DNS', 'SSL', 'Routing']) {
    it(`alerts for a failed ${name} check with a fix`, async () => {
      const send = vi.fn().mockResolvedValue({ sent: true });
      expect(await emailDomainFailures([result('nameydm.com', name)], 'admin@example.com', at, send)).toEqual([{ host: 'nameydm.com', status: 'sent' }]);
      expect(send).toHaveBeenCalledWith('domain-health-alert', 'admin@example.com', expect.objectContaining({ templateData: expect.objectContaining({ host: 'nameydm.com', failures: [expect.objectContaining({ name, fix: expect.any(String) })] }) }));
    });
  }
  it('does not email healthy or warning-only domains', async () => {
    const send = vi.fn();
    expect(await emailDomainFailures([result('pelluxai.com', 'DNS', 'ok'), result('nameydm.com', 'Routing', 'warn')], 'admin@example.com', at, send)).toEqual([]);
    expect(send).not.toHaveBeenCalled();
  });
  it('sends one alert per failing domain and includes all failed checks', async () => {
    const send = vi.fn().mockResolvedValue({ sent: true });
    await emailDomainFailures([{ host: 'pelluxai.com', checks: [...result('', 'DNS').checks, ...result('', 'SSL').checks] }, result('nameydm.com', 'Routing')], 'admin@example.com', at, send);
    expect(send).toHaveBeenCalledTimes(2);
    expect(send.mock.calls[0]?.[2].templateData.failures.map((failure) => failure.name)).toEqual(['DNS', 'SSL']);
  });
  it('uses stable per-hour keys for retries, separated by recipient and domain', async () => {
    const send = vi.fn().mockResolvedValue({ sent: true });
    const rows = [result('nameydm.com', 'DNS')];
    await emailDomainFailures(rows, 'admin@example.com', at, send);
    await emailDomainFailures(rows, 'admin@example.com', '2026-12-04T18:45:00.000Z', send);
    await emailDomainFailures(rows, 'other@example.com', at, send);
    expect(send.mock.calls[0]?.[2].idempotencyKey).toBe(send.mock.calls[1]?.[2].idempotencyKey);
    expect(send.mock.calls[0]?.[2].idempotencyKey).not.toBe(send.mock.calls[2]?.[2].idempotencyKey);
  });
  it('reports suppression without retrying', async () => {
    const send = vi.fn().mockResolvedValue({ sent: false, reason: 'recipient_suppressed' });
    expect(await emailDomainFailures([result('nameydm.com', 'SSL')], 'admin@example.com', at, send)).toEqual([{ host: 'nameydm.com', status: 'suppressed' }]);
    expect(send).toHaveBeenCalledTimes(1);
  });
  it('keeps checking the other domain if sending fails', async () => {
    const send = vi.fn().mockRejectedValueOnce(new Error('Unavailable')).mockResolvedValueOnce({ sent: true });
    expect(await emailDomainFailures([result('pelluxai.com', 'DNS'), result('nameydm.com', 'SSL')], 'admin@example.com', at, send)).toEqual([{ host: 'pelluxai.com', status: 'failed' }, { host: 'nameydm.com', status: 'sent' }]);
  });
});