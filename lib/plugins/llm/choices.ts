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

/** The two jobs a site-wide setting picks a model for: talking with the child, and drawing simulations. */
export type ModelRole = 'chat' | 'sim';
export interface RolePick { model: ModelChoiceId; effort: Effort }
/** Out of the box: a strong conversationalist that still answers quickly, and the most careful artist. */
export const ROLE_DEFAULTS: Record<ModelRole, RolePick> = {
  chat: { model: 'balanced', effort: 'low' },
  sim: { model: 'best', effort: 'medium' },
};
/** What each choice means for each job, in plain words (the settings page). */
const ROLE_HINTS: Record<ModelRole, Record<ModelChoiceId | Effort, string>> = {
  chat: {
    quick: 'Fastest replies at the lowest cost. Simpler explanations, and it may miss what a child really meant.',
    balanced: 'Warm, clear answers that follow up well. Replies in a few seconds at a moderate cost.',
    best: 'The most thoughtful tutor. Slower replies, so children wait longer, and it costs the most.',
    low: 'Answers straight away. Best for a spoken conversation.',
    medium: 'Thinks for a moment first. Better with tricky doubts; children wait a little longer.',
    high: 'Thinks hard before every reply. Noticeably slow for a voice chat.',
  },
  sim: {
    quick: 'Draws in seconds at the lowest cost. Simpler pictures with fewer moving parts.',
    balanced: 'A stronger artist. Better drawings and animation at a moderate cost.',
    best: 'The most careful artist. Richest and most accurate simulations; slowest, and costs the most.',
    low: 'Draws straight away. Fine for simple pictures.',
    medium: 'Plans the picture before drawing. Good for most topics.',
    high: 'Plans every part carefully. Slowest; for topics with many moving parts.',
  },
};

/** Claude's choices with the hints for one job (no model names). */
export function roleChoices(role: ModelRole): { models: Choice<ModelChoiceId>[]; efforts: Choice<Effort>[] } {
  const c = CHOICES.anthropic!;
  return {
    models: c.models.map((m) => ({ id: m.id, label: m.label, hint: ROLE_HINTS[role][m.id] })),
    efforts: c.efforts.map((e) => ({ id: e.id, label: e.label, hint: ROLE_HINTS[role][e.id] })),
  };
}

/** Conversation, lessons and clarifying questions are "chat"; drawings are "sim". */
export const roleOfTask = (task: string): ModelRole => (task === 'visual' ? 'sim' : 'chat');

/** A pick made valid: unknown values become the role's defaults. */
export function cleanRolePick(role: ModelRole, pick: { model?: unknown; effort?: unknown } | null | undefined): RolePick {
  const c = CHOICES.anthropic!;
  const d = ROLE_DEFAULTS[role];
  return {
    model: c.models.find((m) => m.id === pick?.model)?.id ?? d.model,
    effort: c.efforts.find((e) => e.id === pick?.effort)?.id ?? d.effort,
  };
}

/** The model and effort for a role's pick; {} for a provider without choices (its own configured model). */
export function resolveRolePick(provider: ProviderId | null, pick: RolePick): { model?: string; effort?: Effort } {
  const c = improveChoices(provider);
  if (!c) return {};
  return { model: c.models.find((m) => m.id === pick.model)?.model, effort: pick.effort };
}

export const improveChoices = (provider: ProviderId | null): ImproveChoices | null => (provider && CHOICES[provider]) || null;

/** The model and effort for a teacher's choice; {} for a provider without choices (gameplay settings). */
export function resolveImproveChoice(provider: ProviderId | null, pick: { model?: unknown; effort?: unknown }): { model?: string; effort?: Effort } {
  const c = improveChoices(provider);
  if (!c) return {};
  const model = c.models.find((m) => m.id === pick.model) ?? c.models.find((m) => m.id === c.defaultModel)!;
  const effort = c.efforts.find((e) => e.id === pick.effort)?.id ?? c.defaultEffort;
  return { model: model.model, effort };
}
