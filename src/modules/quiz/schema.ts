import { f } from '../../compiler/fields.ts';
import type { ModuleSchema } from '../../compiler/module-schema.ts';

/** Timed multiple-choice quizzes. */
export const quizSchema: ModuleSchema = {
  id: 'quiz',
  actions: {
    start_quiz: {
      /** Seconds the player has for each question. */
      time_per_question: f.int({ min: 1 }),
      questions: f.list(
        f.object({
          question: f.text('ui', 'log', 'quiz question'),
          answers: f.list(
            f.object({
              text: f.text('ui', 'control', 'quiz answer'),
              correct: f.optional(f.boolean(), false),
            }),
          ),
        }),
      ),
      win_target: f.scene('quiz win target'),
      lose_target: f.scene('quiz lose target'),
    },
  },
  choiceAnnotations: {},
};
