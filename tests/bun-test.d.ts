declare module "bun:test" {
  export function describe(name: string, fn: () => void | Promise<void>): void;
  export function test(name: string, fn: () => void | Promise<void>): void;
  export const it: typeof test;

  interface Matchers<T = unknown> {
    toBe(expected: T): void;
    toBeGreaterThan(expected: number): void;
    toEqual(expected: unknown): void;
    toContain(expected: string): void;
    toThrow(expected?: string | RegExp): void;
    not: Matchers<T>;
    rejects: {
      toThrow(expected?: string | RegExp): Promise<void>;
    };
  }

  export function expect<T>(value: T): Matchers<T>;
}
