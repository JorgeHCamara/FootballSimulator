import { AsyncLocalStorage } from "node:async_hooks";

// Next's server sets this before any of its storage modules load; a script or a plain Node test has to (untrackedRead.ts
// imports one of them, and is now reached through berthData.ts from the refresh job's and the tests' imports).
(globalThis as { AsyncLocalStorage?: typeof AsyncLocalStorage }).AsyncLocalStorage ??= AsyncLocalStorage;
