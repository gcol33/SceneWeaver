import type { ModuleRuntime } from '../game/context.ts';
import { coreRuntime } from './core/runtime.ts';
import { quizRuntime } from './quiz/runtime.ts';
import { tarotRuntime } from './tarot/runtime.ts';
import { memoryRuntime } from './memory/runtime.ts';
import { battleRuntime } from './battle/runtime.ts';

/** The playing half of every module that has one. */
export const MODULE_RUNTIMES: readonly ModuleRuntime[] = [coreRuntime, battleRuntime, memoryRuntime, tarotRuntime, quizRuntime];
