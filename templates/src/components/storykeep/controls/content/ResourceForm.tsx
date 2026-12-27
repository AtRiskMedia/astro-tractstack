import { useEffect, useMemo } from 'react';
import { useFormState } from '@/hooks/useFormState';
import { convertToLocalState } from '@/utils/api/resourceHelpers';
import { saveResourceWithStateUpdate } from '@/utils/api/resourceConfig';
import UnsavedChangesBar from '@/components/form/UnsavedChangesBar';
import StringInput from '@/components/form/StringInput';
import ParagraphArrayInput from '@/components/form/ParagraphArrayInput';
import NumberInput from '@/components/form/NumberInput';
import BooleanToggle from '@/components/form/BooleanToggle';
import DateTimeInput from '@/components/form/DateTimeInput';
import FileUpload from '@/components/form/FileUpload';
import EnumSelect from '@/components/form/EnumSelect';
import {
  resourceFormHideFields,
  resourceJsonifyFields,
} from '@/custom/customHelpers';
import {
  BUNNY_VIDEO_CATEGORY,
  BUNNY_VIDEO_READONLY_FIELDS,
} from '@/constants/bunnyVideo';
import {
  YOUTUBE_PLAYLIST_CATEGORY,
  YOUTUBE_PLAYLIST_READONLY_FIELDS,
  YOUTUBE_VIDEO_CATEGORY,
  YOUTUBE_VIDEO_READONLY_FIELDS,
} from '@/constants/youtubeVideo';
import type {
  ResourceConfig,
  ResourceState,
  FieldDefinition,
  FullContentMapItem,
  FieldErrors,
} from '@/types/tractstack';

// Text fields that hold more than a line.
const LONG_FIELDS = ['text', 'answer'];

interface ResourceFormProps {
  resourceData?: ResourceConfig;
  fullContentMap: FullContentMapItem[];
  categorySlug: string;
  categorySchema: Record<string, FieldDefinition>;
  tenantRemoteOnly?: boolean;
  isCreate?: boolean;
  onClose?: (saved: boolean) => void;
  onOpenLinkedProduct?: (resourceId: string) => void;
}

export default function ResourceForm({
  resourceData,
  fullContentMap,
  categorySlug,
  categorySchema,
  tenantRemoteOnly = false,
  isCreate = false,
  onClose,
  onOpenLinkedProduct,
}: ResourceFormProps) {
  const initialData = useMemo(() => {
    const nextInitialData = resourceData
      ? convertToLocalState(resourceData)
      : {
          id: '',
          title: '',
          slug: '',
          categorySlug,
          oneliner: '',
          optionsPayload: {},
          actionLisp: '',
        };

    // 1. Initialize optionsPayload with default values for all schema fields
    // (Only runs if NO existing data is provided)
    if (!resourceData) {
      const defaultOptionsPayload: Record<string, any> = {};

      Object.entries(categorySchema).forEach(([fieldName, fieldDef]) => {
        switch (fieldDef.type) {
          case 'number':
            defaultOptionsPayload[fieldName] =
              fieldDef.defaultValue ?? fieldDef.minNumber ?? 0;
            break;
          case 'boolean':
            defaultOptionsPayload[fieldName] = fieldDef.defaultValue ?? false;
            break;
          case 'string':
            defaultOptionsPayload[fieldName] = fieldDef.defaultValue ?? '';
            break;
          case 'multi':
            defaultOptionsPayload[fieldName] = fieldDef.defaultValue ?? [];
            break;
          case 'date':
            defaultOptionsPayload[fieldName] = fieldDef.defaultValue ?? 0;
            break;
          case 'image':
            defaultOptionsPayload[fieldName] = fieldDef.defaultValue ?? '';
            break;
          default:
            defaultOptionsPayload[fieldName] = fieldDef.defaultValue ?? '';
        }
      });

      nextInitialData.optionsPayload = defaultOptionsPayload;
    }

    // 2. Pre-process JSON fields for display (Pretty Print)
    // This runs for both new and existing records to ensure readability
    if (nextInitialData.optionsPayload) {
      resourceJsonifyFields.forEach((field) => {
        const val = nextInitialData.optionsPayload[field];
        if (val && typeof val === 'string') {
          try {
            // Parse and re-stringify with indentation
            nextInitialData.optionsPayload[field] = JSON.stringify(
              JSON.parse(val),
              null,
              2
            );
          } catch (e) {
            // If it's not valid JSON, leave it as is
            console.warn(`Failed to pretty-print field ${field}`, e);
          }
        }
      });
    }

    return nextInitialData;
  }, [resourceData, categorySlug, categorySchema]);

  const validator = (state: ResourceState): FieldErrors => {
    const errors: FieldErrors = {};

    if (!state.title?.trim()) {
      errors.title = 'Title is required';
    }

    if (!state.slug?.trim()) {
      errors.slug = 'Slug is required';
    } else if (!/^[a-z0-9-]+$/.test(state.slug)) {
      errors.slug =
        'Slug must contain only lowercase letters, numbers, and hyphens';
    } else {
      // Check for duplicate slugs in existing content (excluding current resource)
      const existingItem = fullContentMap.find(
        (existing) =>
          existing.slug === state.slug && existing.id !== resourceData?.id
      );
      if (existingItem) {
        errors.slug = `Slug "${state.slug}" already exists (${existingItem.type})`;
      }
    }

    if (!state.categorySlug?.trim()) {
      errors.categorySlug = 'Category is required';
    }

    return errors;
  };

  const formState = useFormState<ResourceState>({
    initialData,
    validator,
    onSave: async (data) => {
      try {
        // 3. Post-process JSON fields for saving (Minify)
        const dataToSave = { ...data };
        if (dataToSave.optionsPayload) {
          // Create a shallow copy of optionsPayload to avoid mutating form state directly
          dataToSave.optionsPayload = { ...dataToSave.optionsPayload };

          resourceJsonifyFields.forEach((field) => {
            const val = dataToSave.optionsPayload[field];
            if (val && typeof val === 'string') {
              try {
                // Minify back to a compact string
                dataToSave.optionsPayload[field] = JSON.stringify(
                  JSON.parse(val)
                );
              } catch (e) {
                console.error(`Failed to minify field ${field}`, e);
                // Throwing here would stop the save if the user typed invalid JSON
                throw new Error(
                  `Invalid JSON in field "${field}". Please check your syntax.`
                );
              }
            }
          });
        }

        const updatedState = await saveResourceWithStateUpdate(
          window.TRACTSTACK_CONFIG?.tenantId || 'default',
          dataToSave
        );

        // Call success callback after save (original pattern)
        setTimeout(() => {
          onClose?.(true);
        }, 1000);

        return updatedState;
      } catch (error) {
        console.error('Resource save failed:', error);
        throw error;
      }
    },
  });

  const { state, updateField, errors, resetToState } = formState;
  const isServiceCategory = categorySlug === 'service';
  const isProductCategory = categorySlug === 'product';
  const isBunnyVideoCategory = categorySlug === BUNNY_VIDEO_CATEGORY;
  const isYouTubeVideoCategory = categorySlug === YOUTUBE_VIDEO_CATEGORY;
  const isYouTubePlaylistCategory = categorySlug === YOUTUBE_PLAYLIST_CATEGORY;
  // What a YouTube resource is called where the form explains itself.
  const youtubeResourceNoun = isYouTubePlaylistCategory ? 'playlist' : 'video';
  const serviceRemoteOnly = Boolean(state.optionsPayload?.remoteOnly);
  const effectiveServiceRemoteOnly = tenantRemoteOnly || serviceRemoteOnly;
  const serviceGid =
    isServiceCategory && typeof state.optionsPayload?.gid === 'string'
      ? state.optionsPayload.gid
      : '';
  const linkedCanonicalProduct =
    isServiceCategory && serviceGid
      ? fullContentMap.find(
          (item: any) =>
            item.categorySlug === 'product' &&
            typeof item.optionsPayload?.gid === 'string' &&
            item.optionsPayload.gid === serviceGid
        )
      : undefined;
  const productGid =
    isProductCategory && typeof state.optionsPayload?.gid === 'string'
      ? state.optionsPayload.gid
      : '';
  const linkedServiceCount =
    isProductCategory && productGid
      ? fullContentMap.filter(
          (item: any) =>
            item.categorySlug === 'service' &&
            typeof item.optionsPayload?.gid === 'string' &&
            item.optionsPayload.gid === productGid
        ).length
      : 0;
  const formIdentity = `${categorySlug}:${resourceData?.id || 'create'}`;

  useEffect(() => {
    // Keep the mounted form in sync when switching edit targets inside the same modal.
    resetToState(initialData as ResourceState);
  }, [formIdentity, initialData, resetToState]);

  useEffect(() => {
    if (!isServiceCategory) return;
    if (!effectiveServiceRemoteOnly) return;

    const nextPayload = {
      ...state.optionsPayload,
      allowRemote: true,
      remoteOnly: true,
    };
    const needsUpdate =
      state.optionsPayload?.allowRemote !== true ||
      state.optionsPayload?.remoteOnly !== true;
    if (needsUpdate) {
      updateField('optionsPayload', nextPayload);
    }
  }, [
    effectiveServiceRemoteOnly,
    isServiceCategory,
    state.optionsPayload,
    updateField,
  ]);

  // Helper to get category reference options for a field
  const getCategoryReferenceOptions = (belongsToCategory: string) => {
    return fullContentMap
      .filter(
        (item) =>
          item.categorySlug === belongsToCategory &&
          !(
            belongsToCategory === 'service' && (item as any).optionsPayload?.gid
          )
      )
      .map((item) => ({
        value: item.slug,
        label: item.title,
      }));
  };

  const updateOptionsField = (fieldName: string, value: any) => {
    updateField('optionsPayload', {
      ...state.optionsPayload,
      [fieldName]: value,
    });
  };

  const handleCancel = () => {
    onClose?.(false);
  };

  const renderDynamicField = (fieldName: string, fieldDef: FieldDefinition) => {
    if (fieldName === 'gid' && !isServiceCategory) {
      return null;
    }

    // bunny-video, youtube-video and youtube-playlist system fields are owned
    // by the backend: show them read-only.
    if (
      (isBunnyVideoCategory &&
        BUNNY_VIDEO_READONLY_FIELDS.includes(fieldName)) ||
      (isYouTubeVideoCategory &&
        YOUTUBE_VIDEO_READONLY_FIELDS.includes(fieldName)) ||
      (isYouTubePlaylistCategory &&
        YOUTUBE_PLAYLIST_READONLY_FIELDS.includes(fieldName))
    ) {
      const rawValue = state.optionsPayload?.[fieldName];
      // A date field holds unix seconds.
      const displayValue =
        rawValue === undefined || rawValue === null
          ? ''
          : fieldDef.type === 'date' && typeof rawValue === 'number'
            ? rawValue > 0
              ? new Date(rawValue * 1000).toLocaleString()
              : ''
            : String(rawValue);
      const fieldLabel = fieldName.charAt(0).toUpperCase() + fieldName.slice(1);
      const readOnlyClasses =
        'block w-full cursor-default rounded-md border-0 bg-gray-50 px-3 py-1.5 text-gray-700 shadow-sm ring-1 ring-inset ring-gray-300 md:text-sm md:leading-6';
      return (
        <div key={fieldName} className="space-y-2">
          <label
            htmlFor={`field-${fieldName}-readonly`}
            className="block text-sm font-bold text-gray-700"
          >
            {fieldLabel}
          </label>
          {fieldName === 'bunnyData' || fieldName === 'youtubeData' ? (
            <textarea
              id={`field-${fieldName}-readonly`}
              rows={6}
              value={displayValue}
              readOnly
              className={`${readOnlyClasses} font-mono text-xs`}
            />
          ) : (
            <input
              id={`field-${fieldName}-readonly`}
              type="text"
              value={displayValue}
              readOnly
              className={readOnlyClasses}
            />
          )}
        </div>
      );
    }

    if (isServiceCategory && fieldName === 'gid') {
      return (
        <div key={fieldName} className="space-y-2">
          <label
            htmlFor="field-gid-readonly"
            className="block text-sm font-bold text-gray-700"
          >
            Gid
          </label>
          <input
            id="field-gid-readonly"
            type="text"
            value={serviceGid}
            readOnly
            className="block w-full cursor-default rounded-md border-0 bg-gray-50 px-3 py-1.5 text-gray-700 shadow-sm ring-1 ring-inset ring-gray-300 md:text-sm md:leading-6"
          />
          {linkedCanonicalProduct && onOpenLinkedProduct && (
            <button
              type="button"
              onClick={() => onOpenLinkedProduct(linkedCanonicalProduct.id)}
              className="text-xs font-bold text-cyan-700 underline hover:text-cyan-900"
            >
              Open linked product
            </button>
          )}
        </div>
      );
    }

    if (
      !isServiceCategory &&
      (fieldName === 'allowRemote' || fieldName === 'remoteOnly')
    ) {
      return null;
    }

    if (
      resourceFormHideFields.includes(fieldName)
      // && initialData.optionsPayload?.[fieldName]
    ) {
      return null;
    }

    const fieldValue = state.optionsPayload[fieldName];
    const fieldError = errors?.[`optionsPayload.${fieldName}`];

    if (resourceJsonifyFields.includes(fieldName)) {
      return (
        <div key={fieldName} className="space-y-1">
          <label
            htmlFor={`field-${fieldName}`}
            className="block text-sm font-bold text-gray-700"
          >
            {fieldName.charAt(0).toUpperCase() + fieldName.slice(1)}
          </label>
          <div className="relative">
            <textarea
              id={`field-${fieldName}`}
              rows={12}
              className={`block w-full rounded-md font-mono text-xs shadow-sm ${
                fieldError
                  ? 'border-red-300 focus:border-red-500 focus:ring-red-500'
                  : 'border-gray-300 focus:border-cyan-500 focus:ring-cyan-500'
              }`}
              value={fieldValue || ''}
              onChange={(e) => updateOptionsField(fieldName, e.target.value)}
              placeholder="{}"
            />
          </div>
          {fieldError ? (
            <p className="mt-1 text-sm text-red-600">{fieldError}</p>
          ) : (
            <p className="mt-1 text-xs text-gray-500">
              Raw JSON configuration. Edits are validated on save.
            </p>
          )}
        </div>
      );
    }

    switch (fieldDef.type) {
      case 'string':
        // Check if this string field references another category
        if (fieldDef.belongsToCategory) {
          const options = getCategoryReferenceOptions(
            fieldDef.belongsToCategory
          );
          return (
            <EnumSelect
              key={fieldName}
              label={fieldName.charAt(0).toUpperCase() + fieldName.slice(1)}
              value={fieldValue || ''}
              onChange={(value) => updateOptionsField(fieldName, value)}
              options={options}
              error={fieldError}
              required={!fieldDef.optional}
            />
          );
        }

        // The long words of a person, a notice, an event or a question; and any text that
        // has lines, which a one-line box would run together.
        if (
          LONG_FIELDS.includes(fieldName) ||
          String(fieldValue || '').includes('\n')
        ) {
          return (
            <div key={fieldName} className="space-y-1">
              <label
                htmlFor={`field-${fieldName}`}
                className="block text-sm font-bold text-gray-700"
              >
                {fieldName.charAt(0).toUpperCase() + fieldName.slice(1)}
              </label>
              <textarea
                id={`field-${fieldName}`}
                rows={6}
                value={fieldValue || ''}
                onChange={(event) =>
                  updateOptionsField(fieldName, event.target.value)
                }
                className="block w-full rounded-md border-0 px-3 py-1.5 text-gray-900 shadow-sm ring-1 ring-inset ring-gray-300 focus:ring-2 focus:ring-inset focus:ring-cyan-600"
              />
              {fieldError && (
                <p className="text-sm text-red-600">{fieldError}</p>
              )}
            </div>
          );
        }

        return (
          <StringInput
            key={fieldName}
            label={fieldName.charAt(0).toUpperCase() + fieldName.slice(1)}
            value={fieldValue || ''}
            onChange={(value) => updateOptionsField(fieldName, value)}
            error={fieldError}
            required={!fieldDef.optional}
          />
        );

      case 'multi':
        return (
          <ParagraphArrayInput
            key={fieldName}
            label={fieldName.charAt(0).toUpperCase() + fieldName.slice(1)}
            value={fieldValue || []}
            onChange={(value) => updateOptionsField(fieldName, value)}
            error={fieldError}
            required={!fieldDef.optional}
            placeholder={`Enter ${fieldName} paragraph...`}
            minRows={2}
            maxRows={8}
          />
        );

      case 'number':
        return (
          <NumberInput
            key={fieldName}
            label={fieldName.charAt(0).toUpperCase() + fieldName.slice(1)}
            value={
              fieldValue !== undefined && fieldValue !== null
                ? fieldValue
                : (fieldDef.defaultValue ?? 0)
            }
            onChange={(value) => updateOptionsField(fieldName, value)}
            error={fieldError}
            required={!fieldDef.optional}
            min={fieldDef.minNumber}
            max={fieldDef.maxNumber}
          />
        );

      case 'boolean':
        if (isServiceCategory && fieldName === 'allowRemote') {
          const locked = effectiveServiceRemoteOnly;
          return (
            <BooleanToggle
              key={fieldName}
              label="Allow Remote"
              value={locked ? true : Boolean(fieldValue)}
              onChange={(value) =>
                updateOptionsField(fieldName, locked ? true : Boolean(value))
              }
              error={fieldError}
              disabled={locked}
              description={
                locked
                  ? 'Locked to true because remoteOnly is enabled at tenant or service scope.'
                  : undefined
              }
            />
          );
        }
        if (isServiceCategory && fieldName === 'remoteOnly') {
          const locked = tenantRemoteOnly;
          return (
            <BooleanToggle
              key={fieldName}
              label="Remote Only"
              value={locked ? true : Boolean(fieldValue)}
              onChange={(value) => {
                const next = Boolean(value);
                updateOptionsField(fieldName, locked ? true : next);
                if (next || locked) {
                  updateOptionsField('allowRemote', true);
                }
              }}
              error={fieldError}
              disabled={locked}
              description={
                locked
                  ? 'Locked to true because tenant scheduling is set to remoteOnly.'
                  : 'When enabled, this service can only be booked remotely.'
              }
            />
          );
        }

        if (isProductCategory && fieldName === 'sharedServiceFee') {
          const isLocked = Boolean(fieldValue) && linkedServiceCount > 0;
          return (
            <BooleanToggle
              key={fieldName}
              label="SharedServiceFee"
              value={
                fieldValue !== undefined && fieldValue !== null
                  ? fieldValue
                  : (fieldDef.defaultValue ?? false)
              }
              onChange={(value) => updateOptionsField(fieldName, value)}
              error={fieldError}
              disabled={isLocked}
              description={
                isLocked
                  ? 'Locked because this product gid is linked by one or more services.'
                  : undefined
              }
            />
          );
        }

        return (
          <BooleanToggle
            key={fieldName}
            label={fieldName.charAt(0).toUpperCase() + fieldName.slice(1)}
            value={
              fieldValue !== undefined && fieldValue !== null
                ? fieldValue
                : (fieldDef.defaultValue ?? false)
            }
            onChange={(value) => updateOptionsField(fieldName, value)}
            error={fieldError}
          />
        );

      case 'date':
        return (
          <DateTimeInput
            key={fieldName}
            label={fieldName.charAt(0).toUpperCase() + fieldName.slice(1)}
            value={fieldValue || 0}
            onChange={(value) => updateOptionsField(fieldName, value)}
            error={fieldError}
            required={!fieldDef.optional}
          />
        );

      case 'image': {
        let fileUploadValue = ''; // Default to an empty string.

        if (typeof fieldValue === 'string') {
          // Case 1: The value is a string (Base64 URI).
          fileUploadValue = fieldValue;
        } else if (
          fieldValue &&
          typeof fieldValue === 'object' &&
          fieldValue.src
        ) {
          // already saved, url
          fileUploadValue = fieldValue.src;
        }

        return (
          <FileUpload
            key={fieldName}
            label={fieldName.charAt(0).toUpperCase() + fieldName.slice(1)}
            value={fileUploadValue}
            onChange={(value) => updateOptionsField(fieldName, value)}
            accept="image/*"
            showPreview={true}
            error={fieldError}
            required={!fieldDef.optional}
          />
        );
      }

      default:
        return (
          <div key={fieldName} className="text-sm text-gray-600">
            {fieldName} ({fieldDef.type}) - Unsupported field type
          </div>
        );
    }
  };

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="border-b border-gray-200 pb-4">
        <h2 className="text-2xl font-bold text-gray-900">
          {isCreate ? 'Create' : 'Edit'}{' '}
          {categorySlug.charAt(0).toUpperCase() + categorySlug.slice(1)}
        </h2>
        <p className="mt-2 text-sm text-gray-600">
          {isCreate
            ? `Create a new ${categorySlug}.`
            : `Edit the ${categorySlug} configuration.`}
        </p>
      </div>

      <div className="space-y-6">
        {/* Core resource fields */}
        {isYouTubeVideoCategory || isYouTubePlaylistCategory || productGid ? (
          <div className="space-y-2">
            <label
              htmlFor="field-title-readonly"
              className="block text-sm font-bold text-gray-700"
            >
              Title
            </label>
            <input
              id="field-title-readonly"
              type="text"
              value={state.title}
              readOnly
              className="block w-full cursor-default rounded-md border-0 bg-gray-50 px-3 py-1.5 text-gray-700 shadow-sm ring-1 ring-inset ring-gray-300 md:text-sm md:leading-6"
            />
            <p className="text-xs text-gray-500">
              {productGid ? (
                "The title is the product's title in Shopify. Change it in Shopify."
              ) : (
                <>
                  The title is the {youtubeResourceNoun}'s title on YouTube.
                  Change it in YouTube Studio.
                </>
              )}
            </p>
          </div>
        ) : (
          <StringInput
            label="Title"
            value={state.title}
            onChange={(value: string) => updateField('title', value)}
            error={errors?.title}
            placeholder="Enter title"
            required
          />
        )}

        {isBunnyVideoCategory ||
        isYouTubeVideoCategory ||
        isYouTubePlaylistCategory ? (
          <div className="space-y-2">
            <label
              htmlFor="field-slug-readonly"
              className="block text-sm font-bold text-gray-700"
            >
              Slug
            </label>
            <input
              id="field-slug-readonly"
              type="text"
              value={state.slug}
              readOnly
              className="block w-full cursor-default rounded-md border-0 bg-gray-50 px-3 py-1.5 text-gray-700 shadow-sm ring-1 ring-inset ring-gray-300 md:text-sm md:leading-6"
            />
            <p className="text-xs text-gray-500">
              Set when the {youtubeResourceNoun} is imported. It does not
              change.
            </p>
          </div>
        ) : (
          <StringInput
            label="Slug"
            value={state.slug}
            onChange={(value: string) => updateField('slug', value)}
            error={errors?.slug}
            placeholder="Enter unique slug"
            required
          />
        )}

        <StringInput
          label="One-liner"
          value={state.oneliner}
          onChange={(value: string) => updateField('oneliner', value)}
          error={errors?.oneliner}
          placeholder="Brief description"
        />

        {/* Dynamic fields based on category schema */}
        {Object.entries(categorySchema).length > 0 && (
          <div className="space-y-6">
            <h3 className="text-lg font-bold text-gray-900">
              {categorySlug.charAt(0).toUpperCase() + categorySlug.slice(1)}{' '}
              Fields
            </h3>
            {Object.entries(categorySchema).map(([fieldName, fieldDef]) =>
              renderDynamicField(fieldName, fieldDef)
            )}
          </div>
        )}
      </div>

      {/* Save/Cancel Bar */}
      <UnsavedChangesBar
        formState={{
          ...formState,
          isDirty: isCreate || formState.isDirty,
          cancel: handleCancel,
        }}
        message="You have unsaved resource changes"
        saveLabel="Save Resource"
        cancelLabel="Discard Changes"
      />

      {/* Cancel Navigation Button */}
      <div className="flex justify-start">
        <button
          type="button"
          onClick={handleCancel}
          className="text-sm font-bold text-gray-600 hover:text-gray-800"
        >
          ← Back to Resource List
        </button>
      </div>
    </div>
  );
}
