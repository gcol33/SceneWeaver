import type { ModuleSchema } from '../compiler/module-schema.ts';
import { battleSchema } from './battle/schema.ts';
import { coreSchema } from './core/schema.ts';
import { memorySchema } from './memory/schema.ts';
import { quizSchema } from './quiz/schema.ts';
import { tarotSchema } from './tarot/schema.ts';

/** The scene-format half of every module. */
export const MODULE_SCHEMAS: readonly ModuleSchema[] = [coreSchema, battleSchema, quizSchema, tarotSchema, memorySchema];
