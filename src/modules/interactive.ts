import type { ActionHandler, GameContext, ModuleRuntime, ModuleScreen } from '../game/context.ts';
import { enterScene } from '../game/flow.ts';
import type { GameState, RunState } from '../game/state.ts';
import { sceneOf } from '../story/types.ts';

export interface Transition<S> {
  slice: S;
  target?: string;
  run?: Partial<RunState>;
}

interface Interaction<S, D> {
  id: string;
  action: string;
  initial(previous?: S): S;
  start(slice: S, data: D, run: RunState, context: GameContext): Transition<S>;
  screen(slice: S, data: D, run: RunState, context: GameContext): ModuleScreen;
  select(slice: S, input: string, data: D, run: RunState, context: GameContext): Transition<S>;
  tick?(slice: S, dtMs: number, data: D): Transition<S>;
  actions?: Record<string, ActionHandler>;
}

export function interactive<S, D>(spec: Interaction<S, D>): ModuleRuntime {
  const { id } = spec;
  const slice = (state: GameState) => state.run.modules[id] as S;
  const data = ({ run }: GameState, context: GameContext): D =>
    sceneOf(context.story, run.scene).actions[run.nextAction - 1]?.data as D;
  const update = (state: GameState, change: Transition<S>) => ({
    ...state, run: { ...state.run, ...change.run, modules: { ...state.run.modules, [id]: change.slice } },
  });
  const apply = (state: GameState, change: Transition<S>, context: GameContext) => {
    const next = update(state, change);
    return change.target ? enterScene(next, change.target, context) : next;
  };
  const screen = (state: GameState, context: GameContext) =>
    spec.screen(slice(state), data(state, context), state.run, context);
  return {
    id, screen,
    initialSlice: previous => spec.initial(previous as S | undefined),
    actions: {
      ...spec.actions,
      [spec.action]: {
        when: 'afterText',
        run(state, raw, context) {
          const change = spec.start(slice(state), raw as D, state.run, context);
          const next = update(state, change);
          return change.target ? { kind: 'goto', state: next, target: change.target } : { kind: 'module', state: next };
        },
      },
    },
    reduce(state, input, context) {
      if (state.run.pending?.module !== id || typeof input !== 'string' ||
          !screen(state, context).buttons.some(b => b.input === input && !b.disabled)) return state;
      return apply(state, spec.select(slice(state), input, data(state, context), state.run, context), context);
    },
    tick(state, dt, context) {
      if (!spec.tick) return state;
      return apply(state, spec.tick(slice(state), dt, data(state, context)), context);
    },
  };
}

export const proceed = { label: 'Continue', input: 'next' };
