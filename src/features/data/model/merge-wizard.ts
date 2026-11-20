import { useState } from 'react';
import type {
  MergeAnalysisDto,
  MergeDecisionDto,
  MergeReceiptDto,
} from '../../../shared/data-merge/contract';
import { publicErrorOf } from '../../../renderer/lib/invoke-accounting-api';
import { useFailureToast } from '../../../renderer/lib/notifications';
import { useMergeApplyMutation, useMergePickMutation } from '../api/data-merge-api';
import { mergeFailureTitle } from './merge-copy';

/** The user's answers by conflict id. */
export type MergeChoices = ReadonlyMap<string, MergeDecisionDto>;

export type MergeWizardState =
  | { readonly status: 'IDLE' }
  | {
      readonly status: 'ANALYSED';
      readonly analysis: MergeAnalysisDto;
      readonly choices: MergeChoices;
    }
  | { readonly status: 'MERGED'; readonly receipt: MergeReceiptDto };

/**
 * Conflicts the user need not answer any more: the losing record of a chosen «same record», and a
 * collision left with a single record. A fast-feedback copy of the rule main enforces; main
 * revalidates every decision against a fresh plan.
 */
function mootConflictIds(analysis: MergeAnalysisDto, choices: MergeChoices): ReadonlySet<string> {
  const losers = new Set<string>();
  for (const conflict of analysis.conflicts) {
    const choice = choices.get(conflict.id);
    if (conflict.kind === 'UNIQUE_KEY' && choice?.kind === 'SAME_RECORD') {
      for (const { ref } of conflict.members) {
        if (ref.id !== choice.winner.id) losers.add(`${ref.root}:${ref.id}`);
      }
    }
  }
  const moot = new Set<string>();
  for (const conflict of analysis.conflicts) {
    if (conflict.kind === 'VERSIONS') {
      if (losers.has(`${conflict.ref.root}:${conflict.ref.id}`)) moot.add(conflict.id);
    } else if (choices.get(conflict.id)?.kind !== 'SAME_RECORD') {
      const survivors = conflict.members.filter(({ ref }) => !losers.has(`${ref.root}:${ref.id}`));
      if (survivors.length < 2) moot.add(conflict.id);
    }
  }
  return moot;
}

/**
 * Whether a choice settles its conflict. «Different records» settles a collision only once one of
 * the records has been given a new, non-blank key value.
 */
function answers(choice: MergeDecisionDto | undefined): boolean {
  if (choice === undefined) return false;
  if (choice.kind !== 'DISTINCT') return true;
  return choice.newKeyValues.some(({ values }) =>
    values.every((value) => (typeof value === 'string' ? value.trim() !== '' : value !== null)),
  );
}

export type MergeWizard = {
  readonly state: MergeWizardState;
  /** `true` while the dialog, the analysis or the merge is running. */
  readonly isBusy: boolean;
  /** Conflicts that need no answer because of other answers. */
  readonly moot: ReadonlySet<string>;
  /** Conflicts still waiting for the user's answer; «Обʼєднати» needs this empty. */
  readonly unresolved: readonly string[];
  readonly pickSources: () => Promise<void>;
  readonly choose: (decision: MergeDecisionDto) => void;
  /** Takes the suggested version where there is one, for conflicts not answered yet. */
  readonly acceptSuggestions: () => void;
  readonly apply: () => Promise<void>;
  readonly reset: () => void;
};

/**
 * The state of the merge screen: nothing chosen, analysed with the user's answers, or merged.
 * Refusals become toasts here and the functions never throw; an analysis a changed file made
 * stale returns the screen to the start.
 */
export function useMergeWizard(): MergeWizard {
  const pick = useMergePickMutation();
  const applyMerge = useMergeApplyMutation();
  const failureToast = useFailureToast();
  const [state, setState] = useState<MergeWizardState>({ status: 'IDLE' });

  const analysed = state.status === 'ANALYSED' ? state : null;
  const moot =
    analysed === null ? new Set<string>() : mootConflictIds(analysed.analysis, analysed.choices);
  const unresolved =
    analysed === null
      ? []
      : analysed.analysis.conflicts
          .filter(
            (conflict) => !answers(analysed.choices.get(conflict.id)) && !moot.has(conflict.id),
          )
          .map((conflict) => conflict.id);

  async function pickSources(): Promise<void> {
    try {
      const outcome = await pick.mutateAsync();
      if (outcome.status === 'ANALYSED') {
        setState({ status: 'ANALYSED', analysis: outcome.analysis, choices: new Map() });
      }
    } catch (error) {
      failureToast(
        mergeFailureTitle(error, 'Не вдалося проаналізувати копії'),
        'data-merge',
      )(error);
    }
  }

  function choose(decision: MergeDecisionDto): void {
    setState((current) =>
      current.status === 'ANALYSED'
        ? { ...current, choices: new Map(current.choices).set(decision.conflictId, decision) }
        : current,
    );
  }

  function acceptSuggestions(): void {
    setState((current) => {
      if (current.status !== 'ANALYSED') return current;
      const choices = new Map(current.choices);
      for (const conflict of current.analysis.conflicts) {
        if (
          conflict.kind === 'VERSIONS' &&
          conflict.suggestedSourceId !== null &&
          !choices.has(conflict.id)
        ) {
          choices.set(conflict.id, {
            kind: 'VERSION',
            conflictId: conflict.id,
            sourceId: conflict.suggestedSourceId,
          });
        }
      }
      return { ...current, choices };
    });
  }

  async function apply(): Promise<void> {
    if (analysed === null) return;
    try {
      const outcome = await applyMerge.mutateAsync({
        sources: analysed.analysis.sources.map(({ path, checksum }) => ({ path, checksum })),
        decisions: [...analysed.choices.values()],
      });
      setState({ status: 'MERGED', receipt: outcome.receipt });
    } catch (error) {
      failureToast(mergeFailureTitle(error, 'Не вдалося обʼєднати копії'), 'data-merge')(error);
      if (publicErrorOf(error, '')?.code === 'MERGE_SOURCE_CHANGED') {
        setState({ status: 'IDLE' });
      }
    }
  }

  return {
    state,
    isBusy: pick.isPending || applyMerge.isPending,
    moot,
    unresolved,
    pickSources,
    choose,
    acceptSuggestions,
    apply,
    reset: () => setState({ status: 'IDLE' }),
  };
}
