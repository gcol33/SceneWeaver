import { interactive } from '../interactive.ts';

interface Quiz {
  questions: { question: string; answers: { text: string; correct: boolean }[] }[];
  time_per_question: number;
  win_target: string;
  lose_target: string;
}

interface Progress {
  index: number;
  remaining: number;
  seen: string[];
}

export const quizRuntime = interactive<Progress, Quiz>({
  id: 'quiz',
  action: 'start_quiz',
  initial: previous => ({ index: 0, remaining: 0, seen: previous?.seen ?? [] }),
  start: ({ seen }, quiz) => ({ slice: { index: 0, remaining: quiz.time_per_question * 1000, seen } }),
  screen({ index, remaining, seen }, quiz) {
    const current = quiz.questions[index] as Quiz['questions'][number];
    return {
      title: 'Question ' + (index + 1) + ' / ' + quiz.questions.length + '   -   ' + Math.ceil(remaining / 1000) + ' s',
      log: [current.question, ''],
      buttons: current.answers.map((answer, i) => ({
        label: (seen.includes(current.question) && answer.correct ? '? ' : '') + answer.text, input: String(i),
      })),
    };
  },
  select(progress, input, quiz) {
    const question = quiz.questions[progress.index] as Quiz['questions'][number];
    const seen = [...new Set([...progress.seen, question.question])];
    const correct = question.answers[Number(input)]?.correct;
    const index = progress.index + 1;
    const slice = { index, seen, remaining: quiz.time_per_question * 1000 };
    if (!correct) return { slice, target: quiz.lose_target };
    return index === quiz.questions.length ? { slice, target: quiz.win_target } : { slice };
  },
  tick(slice, dt, quiz) {
    const remaining = Math.max(0, slice.remaining - dt);
    return { slice: { ...slice, remaining }, target: remaining === 0 ? quiz.lose_target : undefined };
  },
});
