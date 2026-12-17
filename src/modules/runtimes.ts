import type { ModuleRuntime } from '../game/context.ts';
import { coreRuntime } from './core/runtime.ts';

/** The playing half of every module that has one. */
export const MODULE_RUNTIMES: readonly ModuleRuntime[] = [coreRuntime];
