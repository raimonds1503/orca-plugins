// The few Node APIs the worker uses, typed here so the plugin needs no @types/node install.
declare const process: { env: Record<string, string | undefined> }
declare const Buffer: { from(data: Uint8Array): { toString(encoding: 'base64'): string } }
declare module 'node:child_process' {
  export function execFile(
    file: string,
    args: readonly string[],
    options: { cwd?: string; env?: Record<string, string | undefined>; timeout?: number; maxBuffer?: number },
    callback: (error: (Error & { code?: unknown }) | null, stdout: string, stderr: string) => void
  ): unknown
}
declare module 'node:fs/promises' {
  export const constants: { X_OK: number }
  export function access(path: string, mode?: number): Promise<void>
  export function readdir(path: string): Promise<string[]>
  export function readFile(path: string): Promise<Uint8Array>
  export function writeFile(path: string, data: string): Promise<void>
  export function realpath(path: string): Promise<string>
  export function mkdir(path: string, options?: { recursive?: boolean }): Promise<unknown>
  export function stat(path: string): Promise<{ size: number; isFile(): boolean; isDirectory(): boolean }>
}
declare module 'node:path' {
  export const delimiter: string
  export function join(...parts: string[]): string
  export function extname(p: string): string
}
