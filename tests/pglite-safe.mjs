import { PGlite as RawPGlite } from '@electric-sql/pglite';

const activeEntries = new Set();

export class PGlite {
  constructor(dataDir, options = {}) {
    this._entry = { instance: null, closed: false };
    this._closed = false;
    this._dataDir = dataDir;
    this._options = {
      relaxedDurability: true,
      ...options,
    };

    const previous = Array.from(activeEntries);
    activeEntries.clear();
    activeEntries.add(this._entry);

    this._prevCleanup = (async () => {
      for (const prev of previous) {
        if (prev.closed) continue;
        prev.closed = true;
        try {
          if (prev.instance && !prev.instance.closed) {
            await prev.instance.close();
          }
        } catch {}
        prev.instance = null;
      }
      if (typeof globalThis.gc === 'function') {
        try {
          globalThis.gc();
        } catch {}
      }
    })();
  }

  async _ensureInstance() {
    if (!this._inner) {
      await this._prevCleanup;
      this._inner = this._dataDir
        ? new RawPGlite(this._dataDir, this._options)
        : new RawPGlite(this._options);
      this._entry.instance = this._inner;
      await this._inner.waitReady;
    }
    return this._inner;
  }

  async exec(sql, opts) {
    const inst = await this._ensureInstance();
    return inst.exec(sql, opts);
  }

  async query(sql, params, opts) {
    const inst = await this._ensureInstance();
    return inst.query(sql, params, opts);
  }

  async close() {
    if (this._closed) return;
    this._closed = true;
    this._entry.closed = true;
    activeEntries.delete(this._entry);
    try {
      if (this._inner && !this._inner.closed) {
        await this._inner.close();
      }
    } catch {}
    this._inner = null;
    this._entry.instance = null;
    if (typeof globalThis.gc === 'function') {
      try {
        globalThis.gc();
      } catch {}
    }
  }
}
