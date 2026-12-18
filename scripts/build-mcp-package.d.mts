// Typen für scripts/build-mcp-package.mjs (Task_81, Test tests/unit/mcp/package.test.ts)
export function packageJsonFor<T extends object>(template: T, version: string): T & { version: string };
