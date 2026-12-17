import type { Field } from './fields.ts';

/** The fields of one scene action type, keyed as authors write them. */
export type ActionFields = Readonly<Record<string, Field<unknown>>>;

/**
 * What a module adds to the scene format: the action types it owns and the
 * choice annotations it understands. The compiler knows no action type or
 * annotation that is not declared through one of these.
 */
export interface ModuleSchema {
  readonly id: string;
  /** Scene actions (`actions: - type: …`) by type name. */
  readonly actions: Readonly<Record<string, ActionFields>>;
  /** Choice annotations (`(name: value)`) by name; each decodes the value text. */
  readonly choiceAnnotations: Readonly<Record<string, Field<unknown>>>;
}

/** Looks up action types and annotations across the registered modules. */
export class SchemaRegistry {
  readonly #actions = new Map<string, { module: string; fields: ActionFields }>();
  readonly #annotations = new Map<string, Field<unknown>>();

  constructor(modules: readonly ModuleSchema[]) {
    for (const module of modules) {
      for (const [type, fields] of Object.entries(module.actions)) {
        const owner = this.#actions.get(type);
        if (owner !== undefined) throw new Error(`Action type "${type}" is declared by ${owner.module} and ${module.id}`);
        this.#actions.set(type, { module: module.id, fields });
      }
      for (const [name, field] of Object.entries(module.choiceAnnotations)) {
        if (this.#annotations.has(name)) throw new Error(`Choice annotation "${name}" is declared twice`);
        this.#annotations.set(name, field);
      }
    }
  }

  action(type: string): { module: string; fields: ActionFields } | undefined {
    return this.#actions.get(type);
  }

  get actionTypes(): string[] {
    return [...this.#actions.keys()];
  }

  annotation(name: string): Field<unknown> | undefined {
    return this.#annotations.get(name);
  }

  get annotationNames(): string[] {
    return [...this.#annotations.keys()];
  }
}
