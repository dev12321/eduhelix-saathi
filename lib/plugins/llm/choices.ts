// What a teacher can choose when improving a simulation with AI, per provider, in
// plain words (no model names). A provider with no entry offers no choices and uses
// its gameplay model and effort.
import type { Effort } from '../config';
import type { ProviderId } from '../types';

export interface Choice<T extends string> { id: T; label: string; hint: string }
export type ModelChoiceId = 'quick' | 'balanced' | 'best';
export interface ImproveChoices {
  models: (Choice<ModelChoiceId> & { model: string })[];
  efforts: Choice<Effort>[];
  defaultModel: ModelChoiceId;
  defaultEffort: Effort;
}

const EFFORTS: Choice<Effort>[] = [
  { id: 'low', label: 'Quick look', hint: 'Fastest. Fine for small changes like colours, sizes or a label.' },
  { id: 'medium', label: 'Think it through', hint: 'Plans the change before drawing. Good for most changes.' },
  { id: 'high', label: 'Think hard', hint: 'Slowest. For big changes, like a new part that moves or a new control.' },
];

const CHOICES: Partial<Record<ProviderId, ImproveChoices>> = {
  anthropic: {
    models: [
      { id: 'quick', label: 'Quick and cheap', hint: 'The same helper children talk to. Lowest cost, a few seconds to a minute.', model: 'claude-haiku-5-5' },
      { id: 'balanced', label: 'Balanced', hint: 'A stronger artist. Better drawings and animation at a moderate cost.', model: 'claude-sonnet-5-5' },
      { id: 'best', label: 'Best quality', hint: 'The most careful artist. Richest result, slowest, and costs the most.', model: 'claude-opus-5-5' },
    ],
    efforts: EFFORTS,
    defaultModel: 'balanced',
    defaultEffort: 'medium',
  },
};

export const improveChoices = (provider: ProviderId | null): ImproveChoices | null => (provider && CHOICES[provider]) || null;

/** The model and effort for a teacher's choice; {} for a provider without choices (gameplay settings). */
export function resolveImproveChoice(provider: ProviderId | null, pick: { model?: unknown; effort?: unknown }): { model?: string; effort?: Effort } {
  const c = improveChoices(provider);
  if (!c) return {};
  const model = c.models.find((m) => m.id === pick.model) ?? c.models.find((m) => m.id === c.defaultModel)!;
  const effort = c.efforts.find((e) => e.id === pick.effort)?.id ?? c.defaultEffort;
  return { model: model.model, effort };
}
