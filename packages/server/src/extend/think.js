const fs = require('node:fs');
const { isIP } = require('node:net');

const LegacyIP2Region = require('ip2region').default;
const { IP2Region } = require('ip2region-xdb/node');
const parser = require('ua-parser-js');
const { formatRegion } = require('../service/region-format.js');
const regionDatabase = require('../service/region-database.js');

const preventMessage = 'PREVENT_NEXT_PROCESS';

// Field layout of the bundled ip2region XDB data,
// it is required when opening a custom XDB database.
const IP2REGION_FIELDS = ['country_name', 'region_name', 'city_name', 'isp', 'country_code'];

const parseDatabaseFormat = (data) => {
  // IPIP databases start with a big-endian metadata length followed by JSON metadata.
  if (data.length > 5) {
    const metadataSize = data.readUInt32BE(0);

    if (metadataSize > 0 && metadataSize + 4 < data.length && data[4] === 0x7b) return 'ipip';
  }

  // ip2region XDB structure 2 (IPv4) and 3 (IPv4/IPv6).
  if (data.length > 4 && data.readUInt16LE(2) === 1) {
    const structure = data.readUInt16LE(0);

    if (structure === 2 || structure === 3) return 'xdb';
  }

  return null;
};

const normalizeResult = (result) =>
  result && {
    country: result.country?.name,
    province: result.subdivisions?.[0]?.name,
    city: result.city?.name,
    isp: result.isp,
  };

// The dashboard manages legacy IPv4 .db files. Environment overrides can also
// supply upstream XDB and IPIP databases, independently for each address family.
const createReader = (family, file) => {
  const data = file && fs.readFileSync(file);
  const format = data && parseDatabaseFormat(data);

  if (file && !format) {
    const legacy = new LegacyIP2Region(
      family === 4 ? { ipv4db: file, disableIpv6: true } : { ipv6db: file },
    );
    return (ip) => legacy.search(ip);
  }

  const database = format === 'xdb' ? { format, data, fields: IP2REGION_FIELDS } : { format, data };
  const reader = new IP2Region(
    file ? { databases: { [family]: database } } : { families: [family] },
  );
  return (ip) => normalizeResult(reader.lookup(ip));
};

const readers = new Map();
const getReader = (family) => {
  const file = family === 4 ? regionDatabase.activeFile() : process.env.IP2REGION_DB_V6;
  const cached = readers.get(family);
  if (cached && cached.file === file) return cached.lookup;

  const lookup = createReader(family, file);
  readers.set(family, { file, lookup });
  return lookup;
};

const OS_VERSION_MAP = {
  Windows: {
    'NT 11.0': '11',
  },
};

module.exports = {
  prevent() {
    throw new Error(preventMessage);
  },
  isPrevent(err) {
    return think.isError(err) && err.message === preventMessage;
  },
  findLastIndex(arr, fn) {
    for (let i = arr.length - 1; i >= 0; i--) {
      const ret = fn(arr[i], i, arr);

      if (!ret) {
        continue;
      }

      return i;
    }

    return -1;
  },
  async promiseAllQueue(promises, taskNum) {
    return new Promise((resolve, reject) => {
      if (promises.length === 0) {
        resolve();

        return;
      }

      const ret = [];
      let index = 0;
      let count = 0;

      const runTask = () => {
        const idx = index;

        index += 1;
        if (index > promises.length) {
          return Promise.resolve();
        }

        return promises[idx]
          .then((data) => {
            ret[idx] = data;
            count += 1;
            if (count === promises.length) {
              resolve(ret);
            }

            return runTask();
          })
          .catch(reject);
      };

      for (let i = 0; i < taskNum; i++) {
        runTask();
      }
    });
  },
  async ip2region(ip, { depth = 1, level, country = false } = {}) {
    if (typeof ip !== 'string') return '';
    const addressText = ip.replace(/^::ffff:(?=\d+\.)/iu, '');
    const family = isIP(addressText);
    if (!family) return '';

    try {
      const res = getReader(family)(addressText);

      if (!res) return '';
      if (level) return formatRegion(res, { level, country });

      const { province, city, isp } = res;
      const address = [...new Set([province || res.country, city, isp].filter(Boolean))];
      return address.slice(0, depth).join(' ');
    } catch (err) {
      console.log(err);

      return '';
    }
  },
  uaParser(uaText) {
    const ua = parser(uaText);

    if (OS_VERSION_MAP[ua.os.name]?.[ua.os.version]) {
      ua.os.version = OS_VERSION_MAP[ua.os.name][ua.os.version];
    }

    return ua;
  },
  getLevel(val) {
    const levels = this.config('levels');
    const defaultLevel = 0;

    if (!val) {
      return defaultLevel;
    }

    // oxlint-disable-next-line unicorn/no-array-method-this-argument
    const level = think.findLastIndex(levels, (item) => item <= val);

    return level === -1 ? defaultLevel : level;
  },
  pluginMap(type, callback) {
    const plugins = think.config('plugins');
    const fns = [];

    if (!think.isArray(plugins)) {
      return fns;
    }

    for (const plugin of plugins) {
      if (!plugin?.[type]) {
        continue;
      }

      // oxlint-disable-next-line node/callback-return
      const res = callback(plugin[type]);

      if (!res) {
        continue;
      }

      fns.push(res);
    }

    return fns;
  },
  getPluginMiddlewares() {
    const middlewares = think.pluginMap('middlewares', (middleware) => {
      if (think.isFunction(middleware)) {
        return middleware;
      }

      if (think.isArray(middleware)) {
        return middleware.filter((item) => think.isFunction(item));
      }
    });

    return middlewares.flat();
  },
  getPluginHook(hookName) {
    return think
      .pluginMap('hooks', (hook) => (think.isFunction(hook[hookName]) ? hook[hookName] : null))
      .filter(Boolean);
  },
  buildUrl(path, query = {}) {
    const notEmptyQuery = {};

    for (const key in query) {
      if (!query[key]) {
        continue;
      }

      notEmptyQuery[key] = query[key];
    }

    const notEmptyQueryStr = new URLSearchParams(notEmptyQuery).toString();

    let destUrl = path;

    if (destUrl && notEmptyQueryStr) {
      destUrl += destUrl.includes('?') ? '&' : '?';
    }

    if (notEmptyQueryStr) {
      destUrl += notEmptyQueryStr;
    }

    return destUrl;
  },
};
