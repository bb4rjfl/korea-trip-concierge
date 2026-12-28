import { DEFAULT_CACHE_TTL_MS } from "./constants.js";

interface Entry<T> {
  value: T;
  expiresAt: number;
}

/**
 * Tiny in-memory TTL cache. Stateless across requests is fine for a single
 * process — this only caches external API responses to protect p99 and reduce
 * upstream load. NOT used for any per-user state (server stays stateless).
 */
export class TtlCache<T> {
  private store = new Map<string, Entry<T>>();
  /**
   * `staleMs`: how long past its time a value may still stand in when the source
   * fails. For things that hold for hours — a festival list, a timetable — and
   * never for arrivals.
   */
  constructor(
    private readonly ttlMs: number = DEFAULT_CACHE_TTL_MS,
    private readonly staleMs = 0,
  ) {}

  get(key: string): T | undefined {
    const e = this.store.get(key);
    if (!e) return undefined;
    if (Date.now() > e.expiresAt) {
      if (Date.now() > e.expiresAt + this.staleMs) this.store.delete(key);
      return undefined;
    }
    return e.value;
  }

  set(key: string, value: T, ttlMs = this.ttlMs): void {
    this.store.set(key, { value, expiresAt: Date.now() + ttlMs });
  }

  /** Get from cache or compute+store via loader. */
  async getOrLoad(key: string, loader: () => Promise<T>): Promise<T> {
    const hit = this.get(key);
    if (hit !== undefined) return hit;
    try {
      const value = await loader();
      this.set(key, value);
      return value;
    } catch (err) {
      const old = this.store.get(key);
      if (old && Date.now() <= old.expiresAt + this.staleMs) return old.value;
      throw err;
    }
  }
}
