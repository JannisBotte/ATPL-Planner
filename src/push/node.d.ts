// The few Node built-ins the reminder job (src/push/send.ts) uses; the app itself runs in the browser.
declare module 'node:child_process' {
  export function execFileSync(file: string, args: string[], options?: { stdio?: 'ignore' | 'pipe'; timeout?: number }): unknown;
}
declare module 'node:fs' {
  export function mkdtempSync(prefix: string): string;
  export function mkdirSync(path: string, options: { recursive: boolean }): unknown;
  export function readdirSync(path: string): string[];
  export function readFileSync(path: string, encoding: 'utf8'): string;
  export function writeFileSync(path: string, data: string): void;
  export function rmSync(path: string, options: { recursive: boolean; force: boolean }): void;
}
declare module 'node:os' {
  export function tmpdir(): string;
}
declare module 'node:path' {
  export function join(...parts: string[]): string;
}
