import { createRequire } from 'node:module';
import path from 'node:path';

import { describe, expect, it, vi } from 'vitest';

const require = createRequire(import.meta.url);
const IP2Region = require('ip2region').default;
const lookup = new IP2Region({
  ipv4db: path.resolve(import.meta.dirname, '../data/ip2region-v4.db'),
});

describe('bundled IPv4 database', () => {
  it('switches formats while preserving the configured public detail level', async () => {
    const { ip2region } = require('../src/extend/think.js');
    const xdb = path.resolve(
      path.dirname(require.resolve('ip2region-xdb/package.json')),
      'data/ip2region_v4.xdb',
    );
    try {
      for (const file of [xdb, path.resolve(import.meta.dirname, '../data/ip2region-v4.db')]) {
        vi.stubEnv('IP2REGION_DB_V4', file);
        await expect(ip2region('::ffff:120.24.78.68', { level: 'province' })).resolves.toBe(
          '广东省',
        );
        await expect(ip2region('120.24.78.68', { level: 'city', country: true })).resolves.toBe(
          '中国 广东省 深圳市',
        );
      }
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it('locates the reported Tencent address in Hong Kong with the bundled database', () => {
    expect(lookup.search('43.132.141.24')).toMatchObject({
      country: '中国',
      province: '香港特别行政区',
    });
    expect(lookup.search('120.24.78.68')).toMatchObject({ province: '广东省', city: '深圳市' });
    expect(lookup.search('8.8.8.8')).toMatchObject({ country: 'United States' });
  });
});
