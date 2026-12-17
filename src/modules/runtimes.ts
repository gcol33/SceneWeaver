import type { ModuleRuntime } from '../game/context.ts';
import { coreRuntime } from './core/runtime.ts';

import { quizRuntime } from './quiz/runtime.ts';
import { tarotRuntime } from './tarot/runtime.ts';
import { memoryRuntime } from './memory/runtime.ts';
/** The playing half of every module that has one. */
export const MODULE_RUNTIMES: readonly ModuleRuntime[] = [coreRuntime, memoryRuntime, tarotRuntime, quizRuntime];
