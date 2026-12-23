// The part of Cloudflare's runtime the reminder service (src/push/worker.ts) uses.
declare module 'cloudflare:workers' {
  export class DurableObject<Env> {
    protected ctx: { storage: { get<T>(key: string): Promise<T | undefined>; put(key: string, value: unknown): Promise<void> } };
    protected env: Env;
    constructor(ctx: unknown, env: Env);
  }
}
