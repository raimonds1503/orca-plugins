// The few Node APIs the worker uses, typed here so the plugin needs no @types/node install.
declare namespace NodeJS {
  interface ErrnoException extends Error {
    code?: string | number
  }
  type ProcessEnv = Record<string, string | undefined>
}
declare const process: { env: NodeJS.ProcessEnv }
declare module 'node:child_process' {
  export function execFile(
    file: string,
    args: readonly string[],
    options: { env?: NodeJS.ProcessEnv; timeout?: number; maxBuffer?: number },
    callback: (error: Error | null, stdout: string, stderr: string) => void
  ): unknown
}
declare module 'node:fs/promises' {
  export const constants: { X_OK: number }
  export function access(path: string, mode?: number): Promise<void>
  export function readdir(path: string): Promise<string[]>
  export function realpath(path: string): Promise<string>
}
declare module 'node:os' {
  export function homedir(): string
}
declare module 'node:path' {
  export const delimiter: string
  export function dirname(p: string): string
  export function join(...parts: string[]): string
}
