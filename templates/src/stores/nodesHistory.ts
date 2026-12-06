import { atom, type WritableAtom } from 'nanostores';
import type { NodesContext } from '@/stores/nodes';

export const VERBOSE = false;
// Two patches with the same key merge when they follow each other this closely.
const KEYED_MERGE_WINDOW = 2000;

export enum PatchOp {
  ADD,
  REMOVE,
  REPLACE,
}

export type HistoryPatch = {
  op: PatchOp;
  undo: (ctx: NodesContext) => void;
  redo: (ctx: NodesContext) => void;
};

export class NodesHistory {
  public history: WritableAtom<HistoryPatch[]> = atom([]);
  public headIndex: WritableAtom<number> = atom(0);
  // Set when an undo or redo step throws. History is then frozen: the other
  // steps were recorded on a tree this one no longer leaves behind.
  public replayFailed: WritableAtom<boolean> = atom(false);

  protected _ctx: NodesContext;
  protected _maxBuffer: number;
  public lastPatchTime: number = 0;
  // True from an action's first patch until the tick ends: the patches one
  // action records in a row form one entry.
  private _actionOpen = false;
  // The key the newest entry was started with, if any.
  private _lastKey: string | null = null;

  constructor(ctx: NodesContext, maxBuffer: number) {
    this._ctx = ctx;
    this._maxBuffer = maxBuffer;
  }

  canUndo(): boolean {
    return (
      !this.replayFailed.get() &&
      this.history.get().length > 0 &&
      this.headIndex.get() < this.history.get().length
    );
  }

  canRedo(): boolean {
    return (
      !this.replayFailed.get() &&
      this.history.get().length > 0 &&
      this.headIndex.get() > 0
    );
  }

  // One undo step per user action. A patch joins the newest entry when the
  // same action recorded that entry earlier in this tick, or when both carry
  // the same key (a text commit on the same block) and follow each other
  // within KEYED_MERGE_WINDOW. merge: false always starts a new entry.
  addPatch(patch: HistoryPatch, options?: { merge?: boolean; key?: string }) {
    const now = Date.now();
    const atTip = this.headIndex.get() === 0 && this.history.get().length > 0;
    const sameAction = this._actionOpen;
    const sameKey =
      options?.key !== undefined &&
      options.key === this._lastKey &&
      now - this.lastPatchTime < KEYED_MERGE_WINDOW;
    const shouldMerge =
      options?.merge !== false && atTip && (sameAction || sameKey);

    if (!this._actionOpen) {
      this._actionOpen = true;
      queueMicrotask(() => {
        this._actionOpen = false;
      });
    }

    if (shouldMerge) {
      if (VERBOSE) console.log('[History] Merging patch into the newest entry');

      const currentHistory = [...this.history.get()];
      const previousPatch = currentHistory[0];

      // Create a composite patch that executes both actions
      const mergedPatch: HistoryPatch = {
        op: PatchOp.REPLACE, // Merged operations are generally treated as complex replacements
        undo: (ctx) => {
          // Reverse order: Undo the new action, then undo the old action
          patch.undo(ctx);
          previousPatch.undo(ctx);
        },
        redo: (ctx) => {
          // Forward order: Redo the old action, then redo the new action
          previousPatch.redo(ctx);
          patch.redo(ctx);
        },
      };

      currentHistory[0] = mergedPatch;
      this.history.set(currentHistory);
    } else {
      if (VERBOSE) console.log('[History] Pushing new patch');

      // A new action drops the steps that were undone.
      const newHistory = [
        patch,
        ...this.history.get().slice(this.headIndex.get()),
      ];
      if (newHistory.length > this._maxBuffer) {
        newHistory.pop();
      }

      this.headIndex.set(0);
      this.history.set(newHistory);
      this._lastKey = options?.key ?? null;
    }
    this.lastPatchTime = now;
  }

  undo() {
    if (!this.canUndo()) return;
    const index = this.headIndex.get();
    try {
      this.history.get()[index].undo(this._ctx);
    } catch (error) {
      console.error('[History] Undo failed; history is frozen.', error);
      this.replayFailed.set(true);
      return;
    }
    this.headIndex.set(index + 1);
  }

  redo() {
    if (!this.canRedo()) return;
    const index = this.headIndex.get();
    try {
      this.history.get()[index - 1].redo(this._ctx);
    } catch (error) {
      console.error('[History] Redo failed; history is frozen.', error);
      this.replayFailed.set(true);
      return;
    }
    this.headIndex.set(index - 1);
  }

  clearHistory() {
    this.history.set([]);
    this.headIndex.set(0);
    this.replayFailed.set(false);
    this.lastPatchTime = 0;
    this._actionOpen = false;
    this._lastKey = null;
  }
}
