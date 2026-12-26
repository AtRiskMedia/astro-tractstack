import { useState, useCallback, useEffect, useMemo, useRef } from 'react';
import { useUnsavedGuard } from '@/hooks/useUnsavedGuard';

// Form validation error types
export interface FieldErrors {
  [fieldName: string]: string | undefined;
}

// Save operation states
export type SaveState = 'idle' | 'saving' | 'success' | 'error';

// Unsaved changes options
export interface UnsavedChangesOptions {
  /**
   * Message to show when the user follows a link with unsaved changes
   * (reload and tab close show the browser's own text)
   */
  browserWarningMessage?: string;

  /**
   * Whether to ask before the page is left with unsaved changes: on reload,
   * tab close, Back and links
   */
  enableBrowserWarning?: boolean;
}

// Generic form state configuration
export interface FormStateConfig<T> {
  initialData: T;
  validator?: (state: T) => FieldErrors;
  interceptor?: (newState: T, field: keyof T, value: any) => T;
  onSave: (data: T) => Promise<T | void> | T | void; // Now supports returning updated state or void
  unsavedChanges?: UnsavedChangesOptions;
}

// Return type for the useFormState hook
export interface FormStateReturn<T> {
  state: T;
  originalState: T;
  updateField: (field: keyof T, value: any) => void;
  save: () => Promise<void>;
  cancel: () => void;
  resetToState: (newState: T) => void;
  isDirty: boolean;
  isValid: boolean;
  // The errors to show: of a field that was changed and then left, or of every
  // field once a save was tried. isValid is about all of them, shown or not.
  errors: FieldErrors;
  saveState: SaveState;
  errorMessage: string | null;
}

/**
 * The errors of the fields a person has changed and left. An error of part of a
 * field ("menuLinks.0.actionLisp") goes with the field.
 */
export function errorsToShow(
  errors: FieldErrors,
  fields: ReadonlySet<string>
): FieldErrors {
  return Object.fromEntries(
    Object.entries(errors).filter(
      ([key]) => fields.has(key) || fields.has(key.split('.')[0])
    )
  );
}

/**
 * useFormState - Enhanced form state management with proper save state synchronization
 *
 * Provides complete save/cancel/validation workflow with interceptor support
 * and the ability to reset to a new baseline state after successful saves.
 *
 * @param config - Form configuration object
 * @returns Form state management object
 */
export function useFormState<T>(
  config: FormStateConfig<T>
): FormStateReturn<T> {
  const { initialData, validator, interceptor, onSave, unsavedChanges } =
    config;

  // Core state management
  const [state, setState] = useState<T>(initialData);
  const [originalState, setOriginalState] = useState<T>(initialData);

  // Save operation state tracking
  const [saveState, setSaveState] = useState<SaveState>('idle');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Ref to track if we're currently saving to prevent double-saves
  const isSaving = useRef(false);

  // Validation errors
  const allErrors = useMemo(() => {
    return validator ? validator(state) : {};
  }, [state, validator]);

  // Which errors to show. A field changed since the last focus change waits in
  // changedFields; leaving it (or any field) moves it to shownFields.
  const changedFields = useRef(new Set<string>());
  const [shownFields, setShownFields] = useState<ReadonlySet<string>>(
    new Set()
  );
  const [showAll, setShowAll] = useState(false);
  useEffect(() => {
    const onLeave = () => {
      if (changedFields.current.size === 0) return;
      const left = changedFields.current;
      changedFields.current = new Set();
      setShownFields((shown) => new Set([...shown, ...left]));
    };
    document.addEventListener('focusout', onLeave);
    return () => document.removeEventListener('focusout', onLeave);
  }, []);
  const hideErrors = useCallback(() => {
    changedFields.current = new Set();
    setShownFields(new Set());
    setShowAll(false);
  }, []);
  const errors = useMemo(
    () => (showAll ? allErrors : errorsToShow(allErrors, shownFields)),
    [allErrors, shownFields, showAll]
  );

  // Computed properties
  const isDirty = useMemo(() => {
    return JSON.stringify(state) !== JSON.stringify(originalState);
  }, [state, originalState]);

  const isValid = useMemo(() => {
    return Object.keys(allErrors).length === 0;
  }, [allErrors]);

  // Ask before the page is left with unsaved changes. The refs are read when
  // the user leaves. While a save runs, and while its success message shows
  // (isDirty stays true until the baseline moves), nothing is unsaved.
  const isDirtyRef = useRef(isDirty);
  isDirtyRef.current = isDirty;
  const saveStateRef = useRef(saveState);
  saveStateRef.current = saveState;
  const warnOnLeave = unsavedChanges?.enableBrowserWarning === true;
  useUnsavedGuard(
    () =>
      warnOnLeave &&
      isDirtyRef.current &&
      saveStateRef.current !== 'saving' &&
      saveStateRef.current !== 'success',
    unsavedChanges?.browserWarningMessage
  );

  // Update field with optional interceptor
  const updateField = useCallback(
    (field: keyof T, value: any) => {
      // Clear any previous save state when user makes changes
      if (saveState !== 'idle') {
        setSaveState('idle');
        setErrorMessage(null);
      }
      changedFields.current.add(String(field));

      setState((currentState) => {
        const newState = {
          ...currentState,
          [field]: value,
        };

        // Apply interceptor if provided
        if (interceptor) {
          return interceptor(newState, field, value);
        }

        return newState;
      });
    },
    [interceptor, saveState]
  );

  // Enhanced save function with state management
  const save = useCallback(async () => {
    // Prevent double-saves
    if (isSaving.current || saveState === 'saving') {
      return;
    }
    // Nothing is sent: every field at fault is marked, and the first shown.
    if (!isValid) {
      setShowAll(true);
      setTimeout(() => {
        document
          .querySelector('[aria-invalid="true"]')
          ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 0);
      return;
    }

    isSaving.current = true;
    setSaveState('saving');
    setErrorMessage(null);

    try {
      // Call the save function
      const result = await onSave(state);

      // If onSave returns updated state, use it; otherwise use current state
      const updatedState = result && result !== undefined ? result : state;

      // Set success state briefly
      setSaveState('success');

      // After the success feedback period the saved state becomes the
      // baseline. The form is reset to it only when nothing was typed since
      // the save: a change made meanwhile stays, and shows as unsaved.
      setTimeout(() => {
        setOriginalState(updatedState);
        setState((current) => (current === state ? updatedState : current));
        setSaveState((current) => (current === 'success' ? 'idle' : current));
      }, 2000);
    } catch (error) {
      setSaveState('error');
      const message = error instanceof Error ? error.message : 'Save failed';
      setErrorMessage(message);
      console.error('Save failed:', error);
    } finally {
      isSaving.current = false;
    }
  }, [state, isValid, onSave, saveState]);

  // Cancel function - revert to original state
  const cancel = useCallback(() => {
    setState(originalState);
    setSaveState('idle');
    setErrorMessage(null);
    hideErrors();
  }, [originalState, hideErrors]);

  const resetToState = useCallback(
    (newState: T) => {
      setOriginalState(newState);
      setState(newState);
      setSaveState('idle');
      setErrorMessage(null);
      hideErrors();
    },
    [hideErrors]
  );

  return {
    state,
    originalState,
    updateField,
    save,
    cancel,
    resetToState,
    isDirty,
    isValid,
    errors,
    saveState,
    errorMessage,
  };
}
