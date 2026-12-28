import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import type { AstroIntegrationLogger } from '@/types/astro';

interface InjectFilesConfig {
  includeExamples?: boolean;
  enableMultiTenant?: boolean;
}

/**
 * Injects template files into the project directory, organizing them into functional groups.
 * Skips or overwrites files based on configuration and protection status.
 * @param resolve - Function to resolve template file paths
 * @param logger - Astro integration logger for logging operations
 * @param config - Configuration options for including examples and enabling multi-tenant features
 */
export async function injectTemplateFiles(
  resolve: (path: string) => string,
  logger: AstroIntegrationLogger,
  config?: InjectFilesConfig
): Promise<void> {
  logger.info('TractStack: Injecting template files');

  // File groupings organized by functionality
  const templateFiles = [
    // Core Configuration
    {
      src: resolve('../templates/env.example'),
      dest: 'env.example',
    },
    {
      src: resolve('../templates/prettierrc'),
      dest: '.prettierrc',
    },
    {
      src: resolve('../templates/prettierignore'),
      dest: '.prettierignore',
    },
    {
      src: resolve('../templates/gitignore'),
      dest: '.gitignore',
    },
    {
      src: resolve('../templates/tailwind.config.cjs'),
      dest: 'tailwind.config.cjs',
    },
    {
      src: resolve('../templates/src/constants.ts'),
      dest: 'src/constants.ts',
    },
    {
      src: resolve('../templates/src/constants/stopWords.ts'),
      dest: 'src/constants/stopWords.ts',
    },
    {
      src: resolve('../templates/src/constants/bunnyVideo.ts'),
      dest: 'src/constants/bunnyVideo.ts',
    },
    {
      src: resolve('../templates/src/constants/youtubeVideo.ts'),
      dest: 'src/constants/youtubeVideo.ts',
    },
    {
      src: resolve('../templates/src/constants/codehooks.ts'),
      dest: 'src/constants/codehooks.ts',
    },
    {
      src: resolve('../templates/src/constants/spanTypes.ts'),
      dest: 'src/constants/spanTypes.ts',
    },
    {
      src: resolve('../templates/src/constants/buttonStyles.ts'),
      dest: 'src/constants/buttonStyles.ts',
    },
    {
      src: resolve('../templates/src/constants/pageRecipes.ts'),
      dest: 'src/constants/pageRecipes.ts',
    },
    {
      src: resolve('../templates/src/pages/media/[...slug].astro'),
      dest: 'src/pages/media/[...slug].astro',
    },
    {
      src: resolve('../templates/src/pages/custom/[...slug].astro'),
      dest: 'src/pages/custom/[...slug].astro',
    },

    // Types
    {
      src: resolve('../templates/src/types/astro.ts'),
      dest: 'src/types/astro.ts',
    },
    {
      src: resolve('../astro.d.ts'),
      dest: 'astro.d.ts',
    },
    {
      src: resolve('../templates/src/types/tractstack.ts'),
      dest: 'src/types/tractstack.ts',
    },
    {
      src: resolve('../templates/src/types/pageRecipe.ts'),
      dest: 'src/types/pageRecipe.ts',
    },

    // Compositor types
    {
      src: resolve('../templates/src/types/compositorTypes.ts'),
      dest: 'src/types/compositorTypes.ts',
    },
    {
      src: resolve('../templates/src/types/nodeProps.ts'),
      dest: 'src/types/nodeProps.ts',
    },
    // Compositor components
    {
      src: resolve('../templates/src/components/compositor/Compositor.tsx'),
      dest: 'src/components/compositor/Compositor.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/compositor/PanelVisibilityWrapper.tsx'
      ),
      dest: 'src/components/compositor/PanelVisibilityWrapper.tsx',
    },
    {
      src: resolve('../templates/src/components/compositor/Node.tsx'),
      dest: 'src/components/compositor/Node.tsx',
    },
    {
      src: resolve('../templates/src/components/compositor/ToolDragLayer.tsx'),
      dest: 'src/components/compositor/ToolDragLayer.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/compositor/tools/NodeOverlay.tsx'
      ),
      dest: 'src/components/compositor/tools/NodeOverlay.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/compositor/tools/PaneOverlay.tsx'
      ),
      dest: 'src/components/compositor/tools/PaneOverlay.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/compositor/nodes/RenderChildren.tsx'
      ),
      dest: 'src/components/compositor/nodes/RenderChildren.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/compositor/nodes/CreativePane.tsx'
      ),
      dest: 'src/components/compositor/nodes/CreativePane.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/compositor/nodes/GridLayout.tsx'
      ),
      dest: 'src/components/compositor/nodes/GridLayout.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/compositor/nodes/GhostInsertBlock.tsx'
      ),
      dest: 'src/components/compositor/nodes/GhostInsertBlock.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/compositor/nodes/StoryFragment.tsx'
      ),
      dest: 'src/components/compositor/nodes/StoryFragment.tsx',
    },
    {
      src: resolve('../templates/src/components/compositor/nodes/Pane.tsx'),
      dest: 'src/components/compositor/nodes/Pane.tsx',
    },
    {
      src: resolve('../templates/src/components/compositor/nodes/Markdown.tsx'),
      dest: 'src/components/compositor/nodes/Markdown.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/compositor/nodes/BgPaneWrapper.tsx'
      ),
      dest: 'src/components/compositor/nodes/BgPaneWrapper.tsx',
    },
    {
      src: resolve('../templates/src/components/compositor/nodes/Widget.tsx'),
      dest: 'src/components/compositor/nodes/Widget.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/compositor/nodes/TagElement.tsx'
      ),
      dest: 'src/components/compositor/nodes/TagElement.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/compositor/nodes/tagElements/TabIndicator.tsx'
      ),
      dest: 'src/components/compositor/nodes/tagElements/TabIndicator.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/compositor/nodes/tagElements/NodeBasicTag.tsx'
      ),
      dest: 'src/components/compositor/nodes/tagElements/NodeBasicTag.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/compositor/nodes/tagElements/NodeText.tsx'
      ),
      dest: 'src/components/compositor/nodes/tagElements/NodeText.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/compositor/nodes/tagElements/NodeAnchorComponent.tsx'
      ),
      dest: 'src/components/compositor/nodes/tagElements/NodeAnchorComponent.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/compositor/nodes/tagElements/NodeA.tsx'
      ),
      dest: 'src/components/compositor/nodes/tagElements/NodeA.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/compositor/nodes/tagElements/NodeButton.tsx'
      ),
      dest: 'src/components/compositor/nodes/tagElements/NodeButton.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/compositor/nodes/tagElements/NodeImg.tsx'
      ),
      dest: 'src/components/compositor/nodes/tagElements/NodeImg.tsx',
    },
    // Edit widgets
    {
      src: resolve('../templates/src/components/edit/widgets/BeliefWidget.tsx'),
      dest: 'src/components/edit/widgets/BeliefWidget.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/edit/widgets/InteractiveDisclosureWidget.tsx'
      ),
      dest: 'src/components/edit/widgets/InteractiveDisclosureWidget.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/edit/widgets/IdentifyAsWidget.tsx'
      ),
      dest: 'src/components/edit/widgets/IdentifyAsWidget.tsx',
    },
    {
      src: resolve('../templates/src/components/edit/widgets/ToggleWidget.tsx'),
      dest: 'src/components/edit/widgets/ToggleWidget.tsx',
    },
    {
      src: resolve('../templates/src/components/edit/widgets/BunnyWidget.tsx'),
      dest: 'src/components/edit/widgets/BunnyWidget.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/edit/widgets/BunnyImportModal.tsx'
      ),
      dest: 'src/components/edit/widgets/BunnyImportModal.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/edit/widgets/YouTubeWidget.tsx'
      ),
      dest: 'src/components/edit/widgets/YouTubeWidget.tsx',
    },
    // Compositor fields
    {
      src: resolve('../templates/src/components/fields/SingleParam.tsx'),
      dest: 'src/components/fields/SingleParam.tsx',
    },
    {
      src: resolve('../templates/src/components/fields/BooleanParam.tsx'),
      dest: 'src/components/fields/BooleanParam.tsx',
    },
    {
      src: resolve('../templates/src/components/fields/MultiParam.tsx'),
      dest: 'src/components/fields/MultiParam.tsx',
    },
    {
      src: resolve('../templates/src/components/fields/ImageUpload.tsx'),
      dest: 'src/components/fields/ImageUpload.tsx',
    },
    {
      src: resolve('../templates/src/components/fields/ArtpackImage.tsx'),
      dest: 'src/components/fields/ArtpackImage.tsx',
    },
    {
      src: resolve('../templates/src/components/fields/BackgroundImage.tsx'),
      dest: 'src/components/fields/BackgroundImage.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/fields/BackgroundImageWrapper.tsx'
      ),
      dest: 'src/components/fields/BackgroundImageWrapper.tsx',
    },
    {
      src: resolve('../templates/src/components/fields/ColorPickerCombo.tsx'),
      dest: 'src/components/fields/ColorPickerCombo.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/fields/PaneBreakCollectionSelector.tsx'
      ),
      dest: 'src/components/fields/PaneBreakCollectionSelector.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/fields/PaneBreakShapeSelector.tsx'
      ),
      dest: 'src/components/fields/PaneBreakShapeSelector.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/fields/SelectedTailwindClass.tsx'
      ),
      dest: 'src/components/fields/SelectedTailwindClass.tsx',
    },
    {
      src: resolve('../templates/src/components/fields/ViewportComboBox.tsx'),
      dest: 'src/components/fields/ViewportComboBox.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/fields/BunnyMomentSelector.tsx'
      ),
      dest: 'src/components/fields/BunnyMomentSelector.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/fields/ActionBuilderTimeSelector.tsx'
      ),
      dest: 'src/components/fields/ActionBuilderTimeSelector.tsx',
    },
    // Compositor elements
    {
      src: resolve(
        '../templates/src/components/compositor/elements/Belief.tsx'
      ),
      dest: 'src/components/compositor/elements/Belief.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/compositor/elements/ToggleBelief.tsx'
      ),
      dest: 'src/components/compositor/elements/ToggleBelief.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/compositor/elements/IdentifyAs.tsx'
      ),
      dest: 'src/components/compositor/elements/IdentifyAs.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/compositor/elements/BunnyVideo.tsx'
      ),
      dest: 'src/components/compositor/elements/BunnyVideo.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/compositor/elements/YouTubeWrapper.tsx'
      ),
      dest: 'src/components/compositor/elements/YouTubeWrapper.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/compositor/elements/BgVisualBreak.tsx'
      ),
      dest: 'src/components/compositor/elements/BgVisualBreak.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/compositor/elements/BgImage.tsx'
      ),
      dest: 'src/components/compositor/elements/BgImage.tsx',
    },
    {
      src: resolve('../templates/src/components/compositor/elements/Svg.tsx'),
      dest: 'src/components/compositor/elements/Svg.tsx',
    },
    // Compositor panels
    {
      src: resolve(
        '../templates/src/components/edit/storyfragment/StoryFragmentConfigPanel.tsx'
      ),
      dest: 'src/components/edit/storyfragment/StoryFragmentConfigPanel.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/edit/storyfragment/StoryFragmentPanel_title.tsx'
      ),
      dest: 'src/components/edit/storyfragment/StoryFragmentPanel_title.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/edit/storyfragment/StoryFragmentPanel_striping.tsx'
      ),
      dest: 'src/components/edit/storyfragment/StoryFragmentPanel_striping.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/edit/storyfragment/StoryFragmentPanel_slug.tsx'
      ),
      dest: 'src/components/edit/storyfragment/StoryFragmentPanel_slug.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/edit/storyfragment/StoryFragmentPanel_menu.tsx'
      ),
      dest: 'src/components/edit/storyfragment/StoryFragmentPanel_menu.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/edit/storyfragment/StoryFragmentPanel_og.tsx'
      ),
      dest: 'src/components/edit/storyfragment/StoryFragmentPanel_og.tsx',
    },
    {
      src: resolve('../templates/src/components/edit/pane/AddPanePanel.tsx'),
      dest: 'src/components/edit/pane/AddPanePanel.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/edit/pane/AddPanePanel_break.tsx'
      ),
      dest: 'src/components/edit/pane/AddPanePanel_break.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/edit/pane/AddPanePanel_codehook.tsx'
      ),
      dest: 'src/components/edit/pane/AddPanePanel_codehook.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/edit/pane/RestylePaneModal.tsx'
      ),
      dest: 'src/components/edit/pane/RestylePaneModal.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/edit/pane/AiRestylePaneModal.tsx'
      ),
      dest: 'src/components/edit/pane/AiRestylePaneModal.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/edit/pane/StoryRewriteModal.tsx'
      ),
      dest: 'src/components/edit/pane/StoryRewriteModal.tsx',
    },
    {
      src: resolve('../templates/src/components/edit/pane/IngestWarnings.tsx'),
      dest: 'src/components/edit/pane/IngestWarnings.tsx',
    },
    {
      src: resolve('../templates/src/components/edit/pane/PaneReview.tsx'),
      dest: 'src/components/edit/pane/PaneReview.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/edit/pane/steps/CopyInputStep.tsx'
      ),
      dest: 'src/components/edit/pane/steps/CopyInputStep.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/edit/pane/steps/AiCreativeDesignStep.tsx'
      ),
      dest: 'src/components/edit/pane/steps/AiCreativeDesignStep.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/edit/pane/steps/AiStandardDesignStep.tsx'
      ),
      dest: 'src/components/edit/pane/steps/AiStandardDesignStep.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/edit/pane/steps/AiLibraryCopyStep.tsx'
      ),
      dest: 'src/components/edit/pane/steps/AiLibraryCopyStep.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/edit/pane/steps/AiRefineDesignStep.tsx'
      ),
      dest: 'src/components/edit/pane/steps/AiRefineDesignStep.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/edit/pane/steps/DesignLibraryStep.tsx'
      ),
      dest: 'src/components/edit/pane/steps/DesignLibraryStep.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/edit/pane/steps/AiDesignStep.tsx'
      ),
      dest: 'src/components/edit/pane/steps/AiDesignStep.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/edit/pane/steps/CreativeInjectStep.tsx'
      ),
      dest: 'src/components/edit/pane/steps/CreativeInjectStep.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/edit/pane/AddPanePanel_newCustomCopy.tsx'
      ),
      dest: 'src/components/edit/pane/AddPanePanel_newCustomCopy.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/edit/pane/AddPanePanel_new.tsx'
      ),
      dest: 'src/components/edit/pane/AddPanePanel_new.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/edit/pane/AddPanePanel_reuse.tsx'
      ),
      dest: 'src/components/edit/pane/AddPanePanel_reuse.tsx',
    },
    {
      src: resolve('../templates/src/components/edit/pane/ConfigPanePanel.tsx'),
      dest: 'src/components/edit/pane/ConfigPanePanel.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/edit/pane/PanePanel_impression.tsx'
      ),
      dest: 'src/components/edit/pane/PanePanel_impression.tsx',
    },
    {
      src: resolve('../templates/src/components/edit/pane/PanePanel_path.tsx'),
      dest: 'src/components/edit/pane/PanePanel_path.tsx',
    },
    {
      src: resolve('../templates/src/components/edit/pane/PanePanel_title.tsx'),
      dest: 'src/components/edit/pane/PanePanel_title.tsx',
    },
    {
      src: resolve('../templates/src/components/edit/pane/PaneMadeLine.tsx'),
      dest: 'src/components/edit/pane/PaneMadeLine.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/edit/context/ContextPaneConfig.tsx'
      ),
      dest: 'src/components/edit/context/ContextPaneConfig.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/edit/context/ContextPaneConfig_title.tsx'
      ),
      dest: 'src/components/edit/context/ContextPaneConfig_title.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/edit/context/ContextPaneConfig_slug.tsx'
      ),
      dest: 'src/components/edit/context/ContextPaneConfig_slug.tsx',
    },
    // Compositor previews
    {
      src: resolve(
        '../templates/src/components/compositor/preview/PanesPreviewGenerator.tsx'
      ),
      dest: 'src/components/compositor/preview/PanesPreviewGenerator.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/compositor/preview/PaneSnapshotGenerator.tsx'
      ),
      dest: 'src/components/compositor/preview/PaneSnapshotGenerator.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/compositor/preview/OgImagePreview.tsx'
      ),
      dest: 'src/components/compositor/preview/OgImagePreview.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/compositor/preview/ListContentPreview.tsx'
      ),
      dest: 'src/components/compositor/preview/ListContentPreview.tsx',
    },

    // Server side stores
    {
      src: resolve('../templates/src/stores/backend.ts'),
      dest: 'src/stores/backend.ts',
    },
    {
      src: resolve('../templates/src/stores/toolDrag.ts'),
      dest: 'src/stores/toolDrag.ts',
    },
    {
      src: resolve('../templates/src/stores/resources.ts'),
      dest: 'src/stores/resources.ts',
    },
    {
      src: resolve('../templates/src/stores/shopify.ts'),
      dest: 'src/stores/shopify.ts',
    },
    {
      src: resolve('../templates/src/stores/commerce.ts'),
      dest: 'src/stores/commerce.ts',
    },
    {
      src: resolve('../templates/src/stores/bunny.ts'),
      dest: 'src/stores/bunny.ts',
    },
    {
      src: resolve('../templates/src/stores/youtube.ts'),
      dest: 'src/stores/youtube.ts',
    },

    // Compositor stores
    {
      src: resolve('../templates/src/stores/nodes.ts'),
      dest: 'src/stores/nodes.ts',
    },
    {
      src: resolve('../templates/src/stores/notificationSystem.ts'),
      dest: 'src/stores/notificationSystem.ts',
    },
    {
      src: resolve('../templates/src/stores/nodesHistory.ts'),
      dest: 'src/stores/nodesHistory.ts',
    },
    {
      src: resolve('../templates/src/stores/selection.ts'),
      dest: 'src/stores/selection.ts',
    },

    // Compositor utils - etl
    {
      src: resolve('../templates/src/utils/etl/index.ts'),
      dest: 'src/utils/etl/index.ts',
    },
    {
      src: resolve('../templates/src/utils/etl/extractor.ts'),
      dest: 'src/utils/etl/extractor.ts',
    },
    {
      src: resolve('../templates/src/utils/etl/transformer.ts'),
      dest: 'src/utils/etl/transformer.ts',
    },
    {
      src: resolve('../templates/src/utils/etl/loader.ts'),
      dest: 'src/utils/etl/loader.ts',
    },
    // Compositor utils
    {
      src: resolve('../templates/src/utils/compositor/savePipeline.ts'),
      dest: 'src/utils/compositor/savePipeline.ts',
    },
    {
      src: resolve('../templates/src/utils/compositor/toolDragManager.ts'),
      dest: 'src/utils/compositor/toolDragManager.ts',
    },
    {
      src: resolve('../templates/src/utils/compositor/aiPaneParser.ts'),
      dest: 'src/utils/compositor/aiPaneParser.ts',
    },
    {
      src: resolve('../templates/src/utils/compositor/aiGeneration.ts'),
      dest: 'src/utils/compositor/aiGeneration.ts',
    },
    {
      src: resolve('../templates/src/utils/compositor/htmlAst.ts'),
      dest: 'src/utils/compositor/htmlAst.ts',
    },
    {
      src: resolve('../templates/src/utils/compositor/aiPrompts.ts'),
      dest: 'src/utils/compositor/aiPrompts.ts',
    },
    {
      src: resolve('../templates/src/utils/compositor/creativeIngest.ts'),
      dest: 'src/utils/compositor/creativeIngest.ts',
    },
    {
      src: resolve('../templates/src/utils/compositor/ingestReport.ts'),
      dest: 'src/utils/compositor/ingestReport.ts',
    },
    {
      src: resolve('../templates/src/utils/compositor/cssCarry.ts'),
      dest: 'src/utils/compositor/cssCarry.ts',
    },
    {
      src: resolve('../templates/src/utils/compositor/scopeCss.ts'),
      dest: 'src/utils/compositor/scopeCss.ts',
    },
    {
      src: resolve('../templates/src/utils/compositor/paneMade.ts'),
      dest: 'src/utils/compositor/paneMade.ts',
    },
    {
      src: resolve('../templates/src/utils/seoRows.ts'),
      dest: 'src/utils/seoRows.ts',
    },
    {
      src: resolve('../templates/src/utils/siteImages.ts'),
      dest: 'src/utils/siteImages.ts',
    },
    {
      src: resolve('../templates/src/utils/socialCard.ts'),
      dest: 'src/utils/socialCard.ts',
    },
    {
      src: resolve('../templates/src/utils/api/seoConfig.ts'),
      dest: 'src/utils/api/seoConfig.ts',
    },
    {
      src: resolve('../templates/src/utils/compositor/llmErrors.ts'),
      dest: 'src/utils/compositor/llmErrors.ts',
    },
    {
      src: resolve('../templates/src/utils/compositor/pageMeta.ts'),
      dest: 'src/utils/compositor/pageMeta.ts',
    },
    {
      src: resolve('../templates/src/utils/creativeCss.ts'),
      dest: 'src/utils/creativeCss.ts',
    },
    {
      src: resolve('../templates/src/utils/compositor/standardGeneration.ts'),
      dest: 'src/utils/compositor/standardGeneration.ts',
    },
    {
      src: resolve(
        '../templates/src/utils/compositor/nodesMarkdownGenerator.ts'
      ),
      dest: 'src/utils/compositor/nodesMarkdownGenerator.ts',
    },
    {
      src: resolve('../templates/src/utils/compositor/nodesHelper.ts'),
      dest: 'src/utils/compositor/nodesHelper.ts',
    },
    {
      src: resolve('../templates/src/utils/compositor/unwrapPlan.ts'),
      dest: 'src/utils/compositor/unwrapPlan.ts',
    },
    {
      src: resolve('../templates/src/utils/compositor/textShortcuts.ts'),
      dest: 'src/utils/compositor/textShortcuts.ts',
    },
    {
      src: resolve('../templates/src/utils/compositor/markdownCopy.ts'),
      dest: 'src/utils/compositor/markdownCopy.ts',
    },
    {
      src: resolve('../templates/src/utils/compositor/selectionRange.ts'),
      dest: 'src/utils/compositor/selectionRange.ts',
    },
    {
      src: resolve('../templates/src/utils/compositor/allowInsert.ts'),
      dest: 'src/utils/compositor/allowInsert.ts',
    },
    {
      src: resolve('../templates/src/utils/compositor/typeGuards.ts'),
      dest: 'src/utils/compositor/typeGuards.ts',
    },
    {
      src: resolve('../templates/src/utils/compositor/designLibraryHelper.ts'),
      dest: 'src/utils/compositor/designLibraryHelper.ts',
    },
    {
      src: resolve('../templates/src/utils/compositor/domHelpers.ts'),
      dest: 'src/utils/compositor/domHelpers.ts',
    },
    {
      src: resolve('../templates/src/utils/compositor/handleClickEvent.ts'),
      dest: 'src/utils/compositor/handleClickEvent.ts',
    },
    {
      src: resolve(
        '../templates/src/utils/compositor/reduceNodesClassNames.ts'
      ),
      dest: 'src/utils/compositor/reduceNodesClassNames.ts',
    },
    {
      src: resolve('../templates/src/utils/compositor/tailwindClasses.ts'),
      dest: 'src/utils/compositor/tailwindClasses.ts',
    },
    {
      src: resolve('../templates/src/utils/compositor/tailwindColors.ts'),
      dest: 'src/utils/compositor/tailwindColors.ts',
    },
    {
      src: resolve('../templates/src/utils/compositor/TemplateNodes.ts'),
      dest: 'src/utils/compositor/TemplateNodes.ts',
    },
    {
      src: resolve('../templates/src/utils/compositor/TemplatePanes.ts'),
      dest: 'src/utils/compositor/TemplatePanes.ts',
    },
    {
      src: resolve('../templates/src/constants/tailwindColors.json'),
      dest: 'src/constants/tailwindColors.json',
    },
    {
      src: resolve('../templates/src/constants/shapes.ts'),
      dest: 'src/constants/shapes.ts',
    },
    {
      src: resolve('../templates/src/constants/beliefs.ts'),
      dest: 'src/constants/beliefs.ts',
    },
    {
      src: resolve('../templates/src/constants/prompts.json'),
      dest: 'src/constants/prompts.json',
    },
    {
      src: resolve('../templates/src/constants/paneContract.json'),
      dest: 'src/constants/paneContract.json',
    },

    // Stores
    {
      src: resolve('../templates/src/stores/storykeep.ts'),
      dest: 'src/stores/storykeep.ts',
    },
    {
      src: resolve('../templates/src/stores/previews.ts'),
      dest: 'src/stores/previews.ts',
    },
    {
      src: resolve('../templates/src/stores/analytics.ts'),
      dest: 'src/stores/analytics.ts',
    },
    {
      src: resolve('../templates/src/stores/orphanAnalysis.ts'),
      dest: 'src/stores/orphanAnalysis.ts',
    },
    {
      src: resolve('../templates/src/stores/navigation.ts'),
      dest: 'src/stores/navigation.ts',
    },

    // Action utilities
    {
      src: resolve('../templates/src/utils/actions/lispLexer.ts'),
      dest: 'src/utils/actions/lispLexer.ts',
    },
    {
      src: resolve('../templates/src/utils/actions/preParse_Action.ts'),
      dest: 'src/utils/actions/preParse_Action.ts',
    },
    {
      src: resolve('../templates/src/utils/actions/preParse_Impression.ts'),
      dest: 'src/utils/actions/preParse_Impression.ts',
    },
    {
      src: resolve('../templates/src/utils/actions/preParse_Bunny.ts'),
      dest: 'src/utils/actions/preParse_Bunny.ts',
    },

    {
      src: resolve('../templates/src/utils/backend.ts'),
      dest: 'src/utils/backend.ts',
    },
    {
      src: resolve('../templates/src/utils/api.ts'),
      dest: 'src/utils/api.ts',
    },
    {
      src: resolve('../templates/src/utils/tenantResolver.ts'),
      dest: 'src/utils/tenantResolver.ts',
    },
    {
      src: resolve('../templates/src/utils/sandboxToken.ts'),
      dest: 'src/utils/sandboxToken.ts',
    },
    {
      src: resolve('../templates/src/utils/api/brandConfig.ts'),
      dest: 'src/utils/api/brandConfig.ts',
    },
    {
      src: resolve('../templates/src/utils/auth.ts'),
      dest: 'src/utils/auth.ts',
    },
    {
      src: resolve('../templates/src/utils/safeUrl.ts'),
      dest: 'src/utils/safeUrl.ts',
    },
    {
      src: resolve('../templates/src/utils/jsonLd.ts'),
      dest: 'src/utils/jsonLd.ts',
    },
    {
      src: resolve('../templates/src/utils/siteLang.ts'),
      dest: 'src/utils/siteLang.ts',
    },
    {
      src: resolve('../templates/src/utils/rssFeed.ts'),
      dest: 'src/utils/rssFeed.ts',
    },
    {
      src: resolve('../templates/src/utils/traceId.ts'),
      dest: 'src/utils/traceId.ts',
    },
    {
      src: resolve('../templates/src/utils/helpers.ts'),
      dest: 'src/utils/helpers.ts',
    },
    {
      src: resolve('../templates/src/utils/useInterval.ts'),
      dest: 'src/utils/useInterval.ts',
    },
    {
      src: resolve('../templates/src/utils/profileStorage.ts'),
      dest: 'src/utils/profileStorage.ts',
    },
    {
      src: resolve('../templates/src/utils/api/fileHelpers.ts'),
      dest: 'src/utils/api/fileHelpers.ts',
    },
    {
      src: resolve('../templates/src/utils/api/brandHelpers.ts'),
      dest: 'src/utils/api/brandHelpers.ts',
    },
    {
      src: resolve('../templates/src/utils/api/advancedConfig.ts'),
      dest: 'src/utils/api/advancedConfig.ts',
    },
    {
      src: resolve('../templates/src/utils/api/domains.ts'),
      dest: 'src/utils/api/domains.ts',
    },
    {
      src: resolve('../templates/src/utils/domainNames.ts'),
      dest: 'src/utils/domainNames.ts',
    },
    {
      src: resolve('../templates/src/utils/goBackend.ts'),
      dest: 'src/utils/goBackend.ts',
    },
    {
      src: resolve('../templates/src/utils/api/bunnyConfig.ts'),
      dest: 'src/utils/api/bunnyConfig.ts',
    },
    {
      src: resolve('../templates/src/utils/api/youtubeConfig.ts'),
      dest: 'src/utils/api/youtubeConfig.ts',
    },
    {
      src: resolve('../templates/src/utils/api/featuresConfig.ts'),
      dest: 'src/utils/api/featuresConfig.ts',
    },
    {
      src: resolve('../templates/src/utils/youtubeViews.ts'),
      dest: 'src/utils/youtubeViews.ts',
    },
    {
      src: resolve('../templates/src/hooks/useImportedYouTubeVideos.ts'),
      dest: 'src/hooks/useImportedYouTubeVideos.ts',
    },
    {
      src: resolve('../templates/src/utils/api/advancedHelpers.ts'),
      dest: 'src/utils/api/advancedHelpers.ts',
    },
    {
      src: resolve('../templates/src/utils/api/adminsConfig.ts'),
      dest: 'src/utils/api/adminsConfig.ts',
    },
    {
      src: resolve('../templates/src/utils/api/resourceConfig.ts'),
      dest: 'src/utils/api/resourceConfig.ts',
    },
    {
      src: resolve('../templates/src/utils/api/resourceHelpers.ts'),
      dest: 'src/utils/api/resourceHelpers.ts',
    },
    {
      src: resolve('../templates/src/utils/api/bookingHelpers.ts'),
      dest: 'src/utils/api/bookingHelpers.ts',
    },
    {
      src: resolve('../templates/src/utils/api/codewordReset.ts'),
      dest: 'src/utils/api/codewordReset.ts',
    },
    {
      src: resolve('../templates/src/utils/api/salesHelpers.ts'),
      dest: 'src/utils/api/salesHelpers.ts',
    },
    {
      src: resolve('../templates/src/utils/api/menuHelpers.ts'),
      dest: 'src/utils/api/menuHelpers.ts',
    },
    {
      src: resolve('../templates/src/utils/api/menuConfig.ts'),
      dest: 'src/utils/api/menuConfig.ts',
    },
    {
      src: resolve('../templates/src/utils/api/redirectConfig.ts'),
      dest: 'src/utils/api/redirectConfig.ts',
    },
    {
      src: resolve('../templates/src/utils/api/campaignConfig.ts'),
      dest: 'src/utils/api/campaignConfig.ts',
    },
    {
      src: resolve('../templates/src/utils/journey.ts'),
      dest: 'src/utils/journey.ts',
    },
    {
      src: resolve('../templates/src/utils/pagesView.ts'),
      dest: 'src/utils/pagesView.ts',
    },
    {
      src: resolve('../templates/src/utils/formBlocks.ts'),
      dest: 'src/utils/formBlocks.ts',
    },
    {
      src: resolve('../templates/src/utils/api/mailingList.ts'),
      dest: 'src/utils/api/mailingList.ts',
    },
    {
      src: resolve('../templates/src/utils/api/fontConfig.ts'),
      dest: 'src/utils/api/fontConfig.ts',
    },
    {
      src: resolve('../templates/src/utils/api/beliefHelpers.ts'),
      dest: 'src/utils/api/beliefHelpers.ts',
    },
    {
      src: resolve('../templates/src/utils/api/beliefConfig.ts'),
      dest: 'src/utils/api/beliefConfig.ts',
    },

    // Layouts
    {
      src: resolve('../templates/src/layouts/Layout.astro'),
      dest: 'src/layouts/Layout.astro',
    },

    // Pages
    {
      src: resolve('../templates/src/pages/[...slug].astro'),
      dest: 'src/pages/[...slug].astro',
    },
    {
      src: resolve('../templates/src/pages/context/[...contextSlug].astro'),
      dest: 'src/pages/context/[...contextSlug].astro',
    },
    {
      src: resolve(
        '../templates/src/pages/context/[...contextSlug]/edit.astro'
      ),
      dest: 'src/pages/context/[...contextSlug]/edit.astro',
    },
    {
      src: resolve('../templates/src/pages/sandbox.astro'),
      dest: 'src/pages/sandbox.astro',
    },
    {
      src: resolve('../templates/src/pages/storykeep.astro'),
      dest: 'src/pages/storykeep.astro',
    },
    {
      src: resolve('../templates/src/pages/storykeep/pages.astro'),
      dest: 'src/pages/storykeep/pages.astro',
    },
    {
      src: resolve('../templates/src/pages/storykeep/manage.astro'),
      dest: 'src/pages/storykeep/manage.astro',
    },
    {
      src: resolve('../templates/src/pages/storykeep/branding.astro'),
      dest: 'src/pages/storykeep/branding.astro',
    },
    {
      src: resolve('../templates/src/pages/storykeep/advanced.astro'),
      dest: 'src/pages/storykeep/advanced.astro',
    },
    {
      src: resolve('../templates/src/pages/storykeep/extend.astro'),
      dest: 'src/pages/storykeep/extend.astro',
    },
    {
      src: resolve('../templates/src/pages/storykeep/shopify.astro'),
      dest: 'src/pages/storykeep/shopify.astro',
    },
    {
      src: resolve('../templates/src/pages/storykeep/bookings.astro'),
      dest: 'src/pages/storykeep/bookings.astro',
    },
    {
      src: resolve('../templates/src/pages/storykeep/transcripts.astro'),
      dest: 'src/pages/storykeep/transcripts.astro',
    },
    {
      src: resolve('../templates/src/pages/storykeep/youtube.astro'),
      dest: 'src/pages/storykeep/youtube.astro',
    },
    {
      src: resolve('../templates/src/pages/maint.astro'),
      dest: 'src/pages/maint.astro',
    },
    {
      src: resolve('../templates/src/pages/cart.astro'),
      dest: 'src/pages/cart.astro',
    },
    {
      src: resolve('../templates/src/pages/cart/reset.astro'),
      dest: 'src/pages/cart/reset.astro',
    },
    {
      src: resolve('../templates/src/components/commerce/CartReset.tsx'),
      dest: 'src/components/commerce/CartReset.tsx',
    },
    {
      src: resolve('../templates/src/pages/privacy.astro'),
      dest: 'src/pages/privacy.astro',
    },
    {
      src: resolve('../templates/src/pages/terms.astro'),
      dest: 'src/pages/terms.astro',
    },
    {
      src: resolve('../templates/src/pages/404.astro'),
      dest: 'src/pages/404.astro',
    },
    {
      src: resolve('../templates/src/pages/llms.txt.ts'),
      dest: 'src/pages/llms.txt.ts',
    },
    {
      src: resolve('../templates/src/pages/robots.txt.ts'),
      dest: 'src/pages/robots.txt.ts',
    },
    {
      src: resolve('../templates/src/pages/sitemap.xml.ts'),
      dest: 'src/pages/sitemap.xml.ts',
    },
    {
      src: resolve('../templates/src/pages/api/staging.ts'),
      dest: 'src/pages/api/staging.ts',
    },
    {
      src: resolve('../templates/src/pages/rss.xml.ts'),
      dest: 'src/pages/rss.xml.ts',
    },
    {
      src: resolve('../templates/src/pages/api/shopify/getProducts.ts'),
      dest: 'src/pages/api/shopify/getProducts.ts',
    },
    {
      src: resolve('../templates/src/pages/api/bunny/getVideos.ts'),
      dest: 'src/pages/api/bunny/getVideos.ts',
    },
    {
      src: resolve('../templates/src/pages/api/youtube/getVideos.ts'),
      dest: 'src/pages/api/youtube/getVideos.ts',
    },
    {
      src: resolve('../templates/src/pages/api/youtube/getCurrentBroadcast.ts'),
      dest: 'src/pages/api/youtube/getCurrentBroadcast.ts',
    },
    {
      src: resolve('../templates/src/pages/api/shopify/createCart.ts'),
      dest: 'src/pages/api/shopify/createCart.ts',
    },
    {
      src: resolve('../templates/src/pages/api/tailwind.ts'),
      dest: 'src/pages/api/tailwind.ts',
    },
    {
      src: resolve('../templates/src/pages/api/css.ts'),
      dest: 'src/pages/api/css.ts',
    },
    {
      src: resolve('../templates/src/pages/api/sandbox.ts'),
      dest: 'src/pages/api/sandbox.ts',
    },
    {
      src: resolve('../templates/src/pages/api/extend/stamp.ts'),
      dest: 'src/pages/api/extend/stamp.ts',
    },

    // Authentication Pages
    {
      src: resolve('../templates/src/pages/storykeep/login.astro'),
      dest: 'src/pages/storykeep/login.astro',
    },
    {
      src: resolve('../templates/src/pages/storykeep/logout.astro'),
      dest: 'src/pages/storykeep/logout.astro',
    },
    {
      src: resolve('../templates/src/pages/storykeep/forgot.astro'),
      dest: 'src/pages/storykeep/forgot.astro',
    },
    {
      src: resolve('../templates/src/pages/storykeep/reset.astro'),
      dest: 'src/pages/storykeep/reset.astro',
    },
    {
      src: resolve('../templates/src/pages/storykeep/account.astro'),
      dest: 'src/pages/storykeep/account.astro',
    },
    {
      src: resolve('../templates/src/pages/storykeep/profile.astro'),
      dest: 'src/pages/storykeep/profile.astro',
    },

    // API Routes
    {
      src: resolve('../templates/src/pages/api/booking/list.ts'),
      dest: 'src/pages/api/booking/list.ts',
    },
    {
      src: resolve('../templates/src/pages/api/sales/list.ts'),
      dest: 'src/pages/api/sales/list.ts',
    },
    {
      src: resolve('../templates/src/pages/api/sales/metrics.ts'),
      dest: 'src/pages/api/sales/metrics.ts',
    },
    {
      src: resolve('../templates/src/pages/api/booking/metrics.ts'),
      dest: 'src/pages/api/booking/metrics.ts',
    },
    {
      src: resolve('../templates/src/pages/api/booking/cancel.ts'),
      dest: 'src/pages/api/booking/cancel.ts',
    },
    {
      src: resolve('../templates/src/pages/api/booking/confirm.ts'),
      dest: 'src/pages/api/booking/confirm.ts',
    },
    {
      src: resolve('../templates/src/pages/api/booking/release.ts'),
      dest: 'src/pages/api/booking/release.ts',
    },
    {
      src: resolve('../templates/src/pages/api/booking/availability.ts'),
      dest: 'src/pages/api/booking/availability.ts',
    },
    {
      src: resolve('../templates/src/pages/api/booking/hold.ts'),
      dest: 'src/pages/api/booking/hold.ts',
    },
    {
      src: resolve('../templates/src/pages/api/auth/profile.ts'),
      dest: 'src/pages/api/auth/profile.ts',
    },
    {
      src: resolve('../templates/src/pages/api/auth/decode.ts'),
      dest: 'src/pages/api/auth/decode.ts',
    },
    {
      src: resolve('../templates/src/pages/api/auth/login.ts'),
      dest: 'src/pages/api/auth/login.ts',
    },
    {
      src: resolve('../templates/src/pages/api/auth/logout.ts'),
      dest: 'src/pages/api/auth/logout.ts',
    },
    {
      src: resolve('../templates/src/pages/api/google/oauth/start.ts'),
      dest: 'src/pages/api/google/oauth/start.ts',
    },
    {
      src: resolve('../templates/src/pages/api/google/oauth/disconnect.ts'),
      dest: 'src/pages/api/google/oauth/disconnect.ts',
    },
    {
      src: resolve('../templates/src/pages/api/google/oauth/callback.ts'),
      dest: 'src/pages/api/google/oauth/callback.ts',
    },
    {
      src: resolve('../templates/src/pages/api/orphan-analysis.ts'),
      dest: 'src/pages/api/orphan-analysis.ts',
    },

    // Base Components
    {
      src: resolve('../templates/src/components/Header.astro'),
      dest: 'src/components/Header.astro',
    },
    {
      src: resolve('../templates/src/components/Footer.astro'),
      dest: 'src/components/Footer.astro',
    },
    {
      src: resolve('../templates/src/components/RememberBar.astro'),
      dest: 'src/components/RememberBar.astro',
    },
    {
      src: resolve('../templates/src/components/StagingBanner.astro'),
      dest: 'src/components/StagingBanner.astro',
    },
    {
      src: resolve('../templates/src/components/Menu.tsx'),
      dest: 'src/components/Menu.tsx',
    },
    {
      src: resolve('../templates/src/components/Fragment.astro'),
      dest: 'src/components/Fragment.astro',
    },
    // Search Components
    {
      src: resolve('../templates/src/components/search/SearchWrapper.tsx'),
      dest: 'src/components/search/SearchWrapper.tsx',
    },
    {
      src: resolve('../templates/src/components/search/SearchModal.tsx'),
      dest: 'src/components/search/SearchModal.tsx',
    },
    {
      src: resolve('../templates/src/components/search/SearchResults.tsx'),
      dest: 'src/components/search/SearchResults.tsx',
    },
    {
      src: resolve('../templates/src/hooks/usePaneFragments.ts'),
      dest: 'src/hooks/usePaneFragments.ts',
    },
    {
      src: resolve('../templates/src/hooks/useSearch.ts'),
      dest: 'src/hooks/useSearch.ts',
    },
    {
      src: resolve('../templates/src/hooks/useBunnyPlayer.ts'),
      dest: 'src/hooks/useBunnyPlayer.ts',
    },
    // Profile Components
    {
      src: resolve('../templates/src/components/profile/ProfileConsent.tsx'),
      dest: 'src/components/profile/ProfileConsent.tsx',
    },
    {
      src: resolve('../templates/src/components/profile/ProfileSwitch.tsx'),
      dest: 'src/components/profile/ProfileSwitch.tsx',
    },
    {
      src: resolve('../templates/src/components/profile/ProfileCreate.tsx'),
      dest: 'src/components/profile/ProfileCreate.tsx',
    },
    {
      src: resolve('../templates/src/components/profile/ProfileEdit.tsx'),
      dest: 'src/components/profile/ProfileEdit.tsx',
    },
    {
      src: resolve('../templates/src/components/profile/ProfileUnlock.tsx'),
      dest: 'src/components/profile/ProfileUnlock.tsx',
    },
    {
      src: resolve('../templates/src/components/profile/ProfileForgot.tsx'),
      dest: 'src/components/profile/ProfileForgot.tsx',
    },
    {
      src: resolve('../templates/src/components/profile/ProfileReset.tsx'),
      dest: 'src/components/profile/ProfileReset.tsx',
    },
    {
      src: resolve('../templates/src/components/profile/ProfileLeave.tsx'),
      dest: 'src/components/profile/ProfileLeave.tsx',
    },

    // Form System
    {
      src: resolve('../templates/src/hooks/useFormState.ts'),
      dest: 'src/hooks/useFormState.ts',
    },
    {
      src: resolve('../templates/src/hooks/useUnsavedGuard.ts'),
      dest: 'src/hooks/useUnsavedGuard.ts',
    },
    {
      src: resolve('../templates/src/hooks/useRevealOnChange.ts'),
      dest: 'src/hooks/useRevealOnChange.ts',
    },
    {
      src: resolve('../templates/src/utils/unsavedGuard.ts'),
      dest: 'src/utils/unsavedGuard.ts',
    },
    {
      src: resolve('../templates/src/constants/brandThemes.ts'),
      dest: 'src/constants/brandThemes.ts',
    },
    {
      src: resolve('../templates/src/types/formTypes.ts'),
      dest: 'src/types/formTypes.ts',
    },
    {
      src: resolve('../templates/src/components/form/ParagraphArrayInput.tsx'),
      dest: 'src/components/form/ParagraphArrayInput.tsx',
    },
    {
      src: resolve('../templates/src/components/form/StringInput.tsx'),
      dest: 'src/components/form/StringInput.tsx',
    },
    {
      src: resolve('../templates/src/components/form/StringArrayInput.tsx'),
      dest: 'src/components/form/StringArrayInput.tsx',
    },
    {
      src: resolve('../templates/src/components/form/BooleanToggle.tsx'),
      dest: 'src/components/form/BooleanToggle.tsx',
    },
    {
      src: resolve('../templates/src/components/form/EnumSelect.tsx'),
      dest: 'src/components/form/EnumSelect.tsx',
    },
    {
      src: resolve('../templates/src/components/form/ColorPicker.tsx'),
      dest: 'src/components/form/ColorPicker.tsx',
    },
    {
      src: resolve('../templates/src/components/form/FileUpload.tsx'),
      dest: 'src/components/form/FileUpload.tsx',
    },
    {
      src: resolve('../templates/src/components/form/NumberInput.tsx'),
      dest: 'src/components/form/NumberInput.tsx',
    },
    {
      src: resolve('../templates/src/components/form/DateTimeInput.tsx'),
      dest: 'src/components/form/DateTimeInput.tsx',
    },
    {
      src: resolve('../templates/src/components/form/UnsavedChangesBar.tsx'),
      dest: 'src/components/form/UnsavedChangesBar.tsx',
    },
    {
      src: resolve('../templates/src/components/form/ActionBuilderField.tsx'),
      dest: 'src/components/form/ActionBuilderField.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/form/ActionBuilderBeliefSelector.tsx'
      ),
      dest: 'src/components/form/ActionBuilderBeliefSelector.tsx',
    },
    {
      src: resolve('../templates/src/components/form/MagicPathBuilder.tsx'),
      dest: 'src/components/form/MagicPathBuilder.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/form/ActionBuilderSlugSelector.tsx'
      ),
      dest: 'src/components/form/ActionBuilderSlugSelector.tsx',
    },

    // Brand Form Components
    {
      src: resolve(
        '../templates/src/components/form/brand/BrandColorsSection.tsx'
      ),
      dest: 'src/components/form/brand/BrandColorsSection.tsx',
    },
    {
      src: resolve('../templates/src/components/form/brand/FontsSection.tsx'),
      dest: 'src/components/form/brand/FontsSection.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/form/brand/BrandAssetsSection.tsx'
      ),
      dest: 'src/components/form/brand/BrandAssetsSection.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/form/brand/SiteConfigSection.tsx'
      ),
      dest: 'src/components/form/brand/SiteConfigSection.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/form/brand/SocialLinksSection.tsx'
      ),
      dest: 'src/components/form/brand/SocialLinksSection.tsx',
    },
    {
      src: resolve('../templates/src/components/form/brand/SEOSection.tsx'),
      dest: 'src/components/form/brand/SEOSection.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/form/bookings/SchedulingSection.tsx'
      ),
      dest: 'src/components/form/bookings/SchedulingSection.tsx',
    },
    {
      src: resolve('../templates/src/components/form/bookings/WeeklyHours.tsx'),
      dest: 'src/components/form/bookings/WeeklyHours.tsx',
    },
    {
      src: resolve('../templates/src/components/form/bookings/timezones.ts'),
      dest: 'src/components/form/bookings/timezones.ts',
    },

    // Advanced Configuration Components
    {
      src: resolve(
        '../templates/src/components/form/advanced/AuthConfigSection.tsx'
      ),
      dest: 'src/components/form/advanced/AuthConfigSection.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/form/advanced/APIConfigSection.tsx'
      ),
      dest: 'src/components/form/advanced/APIConfigSection.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/form/advanced/TextServiceForm.tsx'
      ),
      dest: 'src/components/form/advanced/TextServiceForm.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/form/advanced/HostedPoints.tsx'
      ),
      dest: 'src/components/form/advanced/HostedPoints.tsx',
    },
    {
      src: resolve('../templates/src/components/form/advanced/PaymentBack.tsx'),
      dest: 'src/components/form/advanced/PaymentBack.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/form/advanced/HostedButtons.tsx'
      ),
      dest: 'src/components/form/advanced/HostedButtons.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/storykeep/widgets/FreeDays.tsx'
      ),
      dest: 'src/components/storykeep/widgets/FreeDays.tsx',
    },
    {
      src: resolve('../templates/src/utils/hosted.ts'),
      dest: 'src/utils/hosted.ts',
    },
    {
      src: resolve('../templates/src/constants/textServices.ts'),
      dest: 'src/constants/textServices.ts',
    },
    {
      src: resolve(
        '../templates/src/components/form/advanced/CapabilitiesPanel.tsx'
      ),
      dest: 'src/components/form/advanced/CapabilitiesPanel.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/form/advanced/BookingScheduleDialog.tsx'
      ),
      dest: 'src/components/form/advanced/BookingScheduleDialog.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/form/advanced/YouTubePrivacyPolicy.tsx'
      ),
      dest: 'src/components/form/advanced/YouTubePrivacyPolicy.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/form/advanced/SiteUserManagementSection.tsx'
      ),
      dest: 'src/components/form/advanced/SiteUserManagementSection.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/form/advanced/ContentExportSection.tsx'
      ),
      dest: 'src/components/form/advanced/ContentExportSection.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/form/advanced/StagingSection.tsx'
      ),
      dest: 'src/components/form/advanced/StagingSection.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/form/advanced/DomainsSection.tsx'
      ),
      dest: 'src/components/form/advanced/DomainsSection.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/form/advanced/DomainsWizard.tsx'
      ),
      dest: 'src/components/form/advanced/DomainsWizard.tsx',
    },

    // StoryKeep Dashboard Components
    {
      src: resolve(
        '../templates/src/components/storykeep/StoryKeepBackdrop.astro'
      ),
      dest: 'src/components/storykeep/StoryKeepBackdrop.astro',
    },
    {
      src: resolve('../templates/src/components/storykeep/Dashboard.tsx'),
      dest: 'src/components/storykeep/Dashboard.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/storykeep/state/BrandingWrapper.tsx'
      ),
      dest: 'src/components/storykeep/state/BrandingWrapper.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/storykeep/state/FetchAnalytics.tsx'
      ),
      dest: 'src/components/storykeep/state/FetchAnalytics.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/storykeep/widgets/YourStoryKeep.tsx'
      ),
      dest: 'src/components/storykeep/widgets/YourStoryKeep.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/storykeep/widgets/FirstRun.tsx'
      ),
      dest: 'src/components/storykeep/widgets/FirstRun.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/storykeep/widgets/AskVisitors.tsx'
      ),
      dest: 'src/components/storykeep/widgets/AskVisitors.tsx',
    },
    {
      src: resolve('../templates/src/utils/press/api.ts'),
      dest: 'src/utils/press/api.ts',
    },
    {
      src: resolve('../templates/src/utils/press/bring.ts'),
      dest: 'src/utils/press/bring.ts',
    },
    {
      src: resolve('../templates/src/utils/press/checks.ts'),
      dest: 'src/utils/press/checks.ts',
    },
    {
      src: resolve('../templates/src/utils/press/look.ts'),
      dest: 'src/utils/press/look.ts',
    },
    {
      src: resolve('../templates/src/utils/press/make.ts'),
      dest: 'src/utils/press/make.ts',
    },
    {
      src: resolve('../templates/src/utils/press/lists.ts'),
      dest: 'src/utils/press/lists.ts',
    },
    {
      src: resolve('../templates/src/utils/press/cards.ts'),
      dest: 'src/utils/press/cards.ts',
    },
    {
      src: resolve('../templates/src/utils/press/run.ts'),
      dest: 'src/utils/press/run.ts',
    },
    {
      src: resolve('../templates/src/utils/press/save.ts'),
      dest: 'src/utils/press/save.ts',
    },
    {
      src: resolve('../templates/src/utils/press/show.ts'),
      dest: 'src/utils/press/show.ts',
    },
    {
      src: resolve('../templates/src/utils/press/unpack.ts'),
      dest: 'src/utils/press/unpack.ts',
    },
    {
      src: resolve('../templates/src/utils/press/words.ts'),
      dest: 'src/utils/press/words.ts',
    },
    {
      src: resolve('../templates/src/components/press/Progress.tsx'),
      dest: 'src/components/press/Progress.tsx',
    },
    {
      src: resolve('../templates/src/components/press/PathsCheck.tsx'),
      dest: 'src/components/press/PathsCheck.tsx',
    },
    {
      src: resolve('../templates/src/components/press/Learning.tsx'),
      dest: 'src/components/press/Learning.tsx',
    },
    {
      src: resolve('../templates/src/components/press/Cards.tsx'),
      dest: 'src/components/press/Cards.tsx',
    },
    {
      src: resolve('../templates/src/components/press/DraftFrame.tsx'),
      dest: 'src/components/press/DraftFrame.tsx',
    },
    {
      src: resolve('../templates/src/components/press/PressBuild.tsx'),
      dest: 'src/components/press/PressBuild.tsx',
    },
    {
      src: resolve('../templates/src/components/press/PressStart.tsx'),
      dest: 'src/components/press/PressStart.tsx',
    },
    {
      src: resolve('../templates/src/components/press/StartScreen.tsx'),
      dest: 'src/components/press/StartScreen.tsx',
    },
    {
      src: resolve('../templates/src/components/press/WhoYouAre.tsx'),
      dest: 'src/components/press/WhoYouAre.tsx',
    },
    {
      src: resolve('../templates/src/components/press/styles.ts'),
      dest: 'src/components/press/styles.ts',
    },
    {
      src: resolve('../templates/src/constants/pressLinks.ts'),
      dest: 'src/constants/pressLinks.ts',
    },
    {
      src: resolve(
        '../templates/src/components/storykeep/widgets/MakeItYours.tsx'
      ),
      dest: 'src/components/storykeep/widgets/MakeItYours.tsx',
    },
    {
      src: resolve('../templates/src/pages/storykeep/start.astro'),
      dest: 'src/pages/storykeep/start.astro',
    },
    {
      src: resolve('../templates/src/utils/press/pack.ts'),
      dest: 'src/utils/press/pack.ts',
    },
    {
      src: resolve('../templates/src/utils/press/sandboxSite.ts'),
      dest: 'src/utils/press/sandboxSite.ts',
    },
    {
      src: resolve('../templates/src/components/sandbox/KeepThis.tsx'),
      dest: 'src/components/sandbox/KeepThis.tsx',
    },
    {
      src: resolve('../templates/src/components/sandbox/SandboxDays.tsx'),
      dest: 'src/components/sandbox/SandboxDays.tsx',
    },
    {
      src: resolve('../templates/src/components/sandbox/SandboxBar.tsx'),
      dest: 'src/components/sandbox/SandboxBar.tsx',
    },
    {
      src: resolve('../templates/src/components/sandbox/SandboxStart.tsx'),
      dest: 'src/components/sandbox/SandboxStart.tsx',
    },
    {
      src: resolve('../templates/src/components/sandbox/SandboxEditor.tsx'),
      dest: 'src/components/sandbox/SandboxEditor.tsx',
    },
    {
      src: resolve('../templates/src/utils/compositor/visitorQuestion.ts'),
      dest: 'src/utils/compositor/visitorQuestion.ts',
    },
    {
      src: resolve(
        '../templates/src/components/edit/storyfragment/PublishedButton.tsx'
      ),
      dest: 'src/components/edit/storyfragment/PublishedButton.tsx',
    },
    {
      src: resolve('../templates/src/utils/api/pagePublish.ts'),
      dest: 'src/utils/api/pagePublish.ts',
    },
    {
      src: resolve(
        '../templates/src/components/storykeep/PreparingFeature.tsx'
      ),
      dest: 'src/components/storykeep/PreparingFeature.tsx',
    },
    {
      src: resolve('../templates/src/hooks/useTabFromUrl.ts'),
      dest: 'src/hooks/useTabFromUrl.ts',
    },
    {
      src: resolve('../templates/src/utils/resourceTypes.ts'),
      dest: 'src/utils/resourceTypes.ts',
    },
    {
      src: resolve('../templates/src/utils/compositor/blockPage.ts'),
      dest: 'src/utils/compositor/blockPage.ts',
    },
    {
      src: resolve('../templates/src/components/form/FullScreenDialog.tsx'),
      dest: 'src/components/form/FullScreenDialog.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/storykeep/widgets/SetupDialog.tsx'
      ),
      dest: 'src/components/storykeep/widgets/SetupDialog.tsx',
    },
    {
      src: resolve('../templates/src/utils/scrollToSection.ts'),
      dest: 'src/utils/scrollToSection.ts',
    },
    {
      src: resolve('../templates/src/utils/setupReturn.ts'),
      dest: 'src/utils/setupReturn.ts',
    },
    {
      src: resolve('../templates/src/utils/setupSteps.ts'),
      dest: 'src/utils/setupSteps.ts',
    },
    {
      src: resolve(
        '../templates/src/components/storykeep/Dashboard_Advanced.tsx'
      ),
      dest: 'src/components/storykeep/Dashboard_Advanced.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/storykeep/Dashboard_Account.tsx'
      ),
      dest: 'src/components/storykeep/Dashboard_Account.tsx',
    },
    {
      src: resolve('../templates/src/components/storykeep/extend/Extend.tsx'),
      dest: 'src/components/storykeep/extend/Extend.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/storykeep/extend/ExtendEditorModal.tsx'
      ),
      dest: 'src/components/storykeep/extend/ExtendEditorModal.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/storykeep/extend/RebuildModal.tsx'
      ),
      dest: 'src/components/storykeep/extend/RebuildModal.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/storykeep/extend/ExtendPublishBar.tsx'
      ),
      dest: 'src/components/storykeep/extend/ExtendPublishBar.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/storykeep/extend/ExtendTree.tsx'
      ),
      dest: 'src/components/storykeep/extend/ExtendTree.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/storykeep/extend/CodeEditor.tsx'
      ),
      dest: 'src/components/storykeep/extend/CodeEditor.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/storykeep/extend/AssetPreview.tsx'
      ),
      dest: 'src/components/storykeep/extend/AssetPreview.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/storykeep/extend/extendFetch.ts'
      ),
      dest: 'src/components/storykeep/extend/extendFetch.ts',
    },
    {
      src: resolve(
        '../templates/src/components/storykeep/extend/ExtendGuide.tsx'
      ),
      dest: 'src/components/storykeep/extend/ExtendGuide.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/storykeep/extend/extendGuideContent.ts'
      ),
      dest: 'src/components/storykeep/extend/extendGuideContent.ts',
    },
    {
      src: resolve(
        '../templates/src/components/storykeep/Dashboard_Shopify.tsx'
      ),
      dest: 'src/components/storykeep/Dashboard_Shopify.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/storykeep/Dashboard_Bookings.tsx'
      ),
      dest: 'src/components/storykeep/Dashboard_Bookings.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/storykeep/Dashboard_Transcripts.tsx'
      ),
      dest: 'src/components/storykeep/Dashboard_Transcripts.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/storykeep/Dashboard_YouTube.tsx'
      ),
      dest: 'src/components/storykeep/Dashboard_YouTube.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/storykeep/shopify/ShopifyDashboard.tsx'
      ),
      dest: 'src/components/storykeep/shopify/ShopifyDashboard.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/storykeep/bookings/BookingsDashboard_BookingFunnel.tsx'
      ),
      dest: 'src/components/storykeep/bookings/BookingsDashboard_BookingFunnel.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/storykeep/bookings/PaidBookingsAlert.tsx'
      ),
      dest: 'src/components/storykeep/bookings/PaidBookingsAlert.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/storykeep/bookings/BookingsDashboard_Bookings.tsx'
      ),
      dest: 'src/components/storykeep/bookings/BookingsDashboard_Bookings.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/storykeep/bookings/BookingsDashboard_Schedule.tsx'
      ),
      dest: 'src/components/storykeep/bookings/BookingsDashboard_Schedule.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/storykeep/shopify/ShopifyDashboard_Products.tsx'
      ),
      dest: 'src/components/storykeep/shopify/ShopifyDashboard_Products.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/storykeep/bookings/BookingsDashboard_Services.tsx'
      ),
      dest: 'src/components/storykeep/bookings/BookingsDashboard_Services.tsx',
    },
    {
      src: resolve('../templates/src/components/storykeep/FeatureEmails.tsx'),
      dest: 'src/components/storykeep/FeatureEmails.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/storykeep/shopify/ShopifyDashboard_Sales.tsx'
      ),
      dest: 'src/components/storykeep/shopify/ShopifyDashboard_Sales.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/storykeep/email-builder/EmailBuilder.tsx'
      ),
      dest: 'src/components/storykeep/email-builder/EmailBuilder.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/storykeep/email-builder/Blocks.tsx'
      ),
      dest: 'src/components/storykeep/email-builder/Blocks.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/storykeep/email-builder/PropertyPanel.tsx'
      ),
      dest: 'src/components/storykeep/email-builder/PropertyPanel.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/storykeep/email-builder/PreviewModal.tsx'
      ),
      dest: 'src/components/storykeep/email-builder/PreviewModal.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/storykeep/recipe-builder/RecipeList.tsx'
      ),
      dest: 'src/components/storykeep/recipe-builder/RecipeList.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/storykeep/recipe-builder/RecipeBuilder.tsx'
      ),
      dest: 'src/components/storykeep/recipe-builder/RecipeBuilder.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/storykeep/recipe-builder/SectionPanel.tsx'
      ),
      dest: 'src/components/storykeep/recipe-builder/SectionPanel.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/storykeep/recipe-builder/DesignPicker.tsx'
      ),
      dest: 'src/components/storykeep/recipe-builder/DesignPicker.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/storykeep/recipe-builder/TestRunModal.tsx'
      ),
      dest: 'src/components/storykeep/recipe-builder/TestRunModal.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/storykeep/video-page/VideoPageSetup.tsx'
      ),
      dest: 'src/components/storykeep/video-page/VideoPageSetup.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/storykeep/video-page/VideoPageWizard.tsx'
      ),
      dest: 'src/components/storykeep/video-page/VideoPageWizard.tsx',
    },
    {
      src: resolve('../templates/src/utils/compositor/videoPageAssembler.ts'),
      dest: 'src/utils/compositor/videoPageAssembler.ts',
    },
    {
      src: resolve('../templates/src/utils/compositor/breakColours.ts'),
      dest: 'src/utils/compositor/breakColours.ts',
    },
    {
      src: resolve('../templates/src/utils/compositor/striping.ts'),
      dest: 'src/utils/compositor/striping.ts',
    },
    {
      src: resolve('../templates/src/utils/compositor/contrast.ts'),
      dest: 'src/utils/compositor/contrast.ts',
    },
    {
      src: resolve('../templates/src/utils/compositor/storyUpdate.ts'),
      dest: 'src/utils/compositor/storyUpdate.ts',
    },
    {
      src: resolve('../templates/src/utils/compositor/storyChanges.ts'),
      dest: 'src/utils/compositor/storyChanges.ts',
    },
    {
      src: resolve(
        '../templates/src/components/storykeep/transcript/TranscriptWorkspace.tsx'
      ),
      dest: 'src/components/storykeep/transcript/TranscriptWorkspace.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/storykeep/transcript/TranscriptView.tsx'
      ),
      dest: 'src/components/storykeep/transcript/TranscriptView.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/storykeep/transcript/TranscriptToolbar.tsx'
      ),
      dest: 'src/components/storykeep/transcript/TranscriptToolbar.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/storykeep/transcript/MomentList.tsx'
      ),
      dest: 'src/components/storykeep/transcript/MomentList.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/storykeep/transcript/TranscriptPlayer.tsx'
      ),
      dest: 'src/components/storykeep/transcript/TranscriptPlayer.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/storykeep/transcript/transcriptUtils.ts'
      ),
      dest: 'src/components/storykeep/transcript/transcriptUtils.ts',
    },
    {
      src: resolve(
        '../templates/src/components/storykeep/shopify/ShopifyDashboard_Search.tsx'
      ),
      dest: 'src/components/storykeep/shopify/ShopifyDashboard_Search.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/storykeep/Dashboard_Analytics.tsx'
      ),
      dest: 'src/components/storykeep/Dashboard_Analytics.tsx',
    },
    {
      src: resolve('../templates/src/components/storykeep/LeadsListModal.tsx'),
      dest: 'src/components/storykeep/LeadsListModal.tsx',
    },
    {
      src: resolve('../templates/src/components/storykeep/CampaignsModal.tsx'),
      dest: 'src/components/storykeep/CampaignsModal.tsx',
    },
    {
      src: resolve('../templates/src/components/storykeep/EpinetSteps.tsx'),
      dest: 'src/components/storykeep/EpinetSteps.tsx',
    },
    {
      src: resolve('../templates/src/components/storykeep/TrafficSlices.tsx'),
      dest: 'src/components/storykeep/TrafficSlices.tsx',
    },
    {
      src: resolve('../templates/src/components/storykeep/BuildInfoCard.tsx'),
      dest: 'src/components/storykeep/BuildInfoCard.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/storykeep/Dashboard_Branding.tsx'
      ),
      dest: 'src/components/storykeep/Dashboard_Branding.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/storykeep/Dashboard_Activity.tsx'
      ),
      dest: 'src/components/storykeep/Dashboard_Activity.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/storykeep/widgets/ResponsiveLine.tsx'
      ),
      dest: 'src/components/storykeep/widgets/ResponsiveLine.tsx',
    },

    // Content Management Components
    {
      src: resolve(
        '../templates/src/components/storykeep/controls/content/ManageContent.tsx'
      ),
      dest: 'src/components/storykeep/controls/content/ManageContent.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/storykeep/controls/content/PagesView.tsx'
      ),
      dest: 'src/components/storykeep/controls/content/PagesView.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/storykeep/controls/content/PaneTable.tsx'
      ),
      dest: 'src/components/storykeep/controls/content/PaneTable.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/storykeep/controls/content/ProductTable.tsx'
      ),
      dest: 'src/components/storykeep/controls/content/ProductTable.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/storykeep/controls/content/RedirectTable.tsx'
      ),
      dest: 'src/components/storykeep/controls/content/RedirectTable.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/storykeep/controls/content/SeoTable.tsx'
      ),
      dest: 'src/components/storykeep/controls/content/SeoTable.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/storykeep/controls/UsageCell.tsx'
      ),
      dest: 'src/components/storykeep/controls/UsageCell.tsx',
    },

    // Menu Management Components
    {
      src: resolve(
        '../templates/src/components/storykeep/controls/content/MenuTable.tsx'
      ),
      dest: 'src/components/storykeep/controls/content/MenuTable.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/storykeep/controls/content/MenuForm.tsx'
      ),
      dest: 'src/components/storykeep/controls/content/MenuForm.tsx',
    },

    // Resource Management Components
    {
      src: resolve(
        '../templates/src/components/storykeep/controls/content/ResourceBulkIngest.tsx'
      ),
      dest: 'src/components/storykeep/controls/content/ResourceBulkIngest.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/storykeep/controls/content/ResourceForm.tsx'
      ),
      dest: 'src/components/storykeep/controls/content/ResourceForm.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/storykeep/controls/content/ResourceTable.tsx'
      ),
      dest: 'src/components/storykeep/controls/content/ResourceTable.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/storykeep/controls/content/TranscriptsTable.tsx'
      ),
      dest: 'src/components/storykeep/controls/content/TranscriptsTable.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/storykeep/controls/content/TranscriptRecovery.tsx'
      ),
      dest: 'src/components/storykeep/controls/content/TranscriptRecovery.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/storykeep/controls/content/BunnyLibraryTable.tsx'
      ),
      dest: 'src/components/storykeep/controls/content/BunnyLibraryTable.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/storykeep/controls/content/YouTubeLookupTable.tsx'
      ),
      dest: 'src/components/storykeep/controls/content/YouTubeLookupTable.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/storykeep/controls/content/YouTubeImportedTable.tsx'
      ),
      dest: 'src/components/storykeep/controls/content/YouTubeImportedTable.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/storykeep/controls/content/YouTubeSettingsPanel.tsx'
      ),
      dest: 'src/components/storykeep/controls/content/YouTubeSettingsPanel.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/storykeep/controls/content/YouTubeLookupRows.tsx'
      ),
      dest: 'src/components/storykeep/controls/content/YouTubeLookupRows.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/storykeep/controls/content/YouTubePlaylistsTable.tsx'
      ),
      dest: 'src/components/storykeep/controls/content/YouTubePlaylistsTable.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/storykeep/controls/content/VideoUploadForm.tsx'
      ),
      dest: 'src/components/storykeep/controls/content/VideoUploadForm.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/storykeep/controls/content/KnownResourceTable.tsx'
      ),
      dest: 'src/components/storykeep/controls/content/KnownResourceTable.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/storykeep/controls/content/KnownResourceForm.tsx'
      ),
      dest: 'src/components/storykeep/controls/content/KnownResourceForm.tsx',
    },

    // Belief Management Components
    {
      src: resolve(
        '../templates/src/components/storykeep/controls/content/BeliefTable.tsx'
      ),
      dest: 'src/components/storykeep/controls/content/BeliefTable.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/storykeep/controls/content/BeliefForm.tsx'
      ),
      dest: 'src/components/storykeep/controls/content/BeliefForm.tsx',
    },

    // CodeHook Components
    {
      src: resolve('../templates/src/components/codehooks/ContactForm.tsx'),
      dest: 'src/components/codehooks/ContactForm.tsx',
    },
    {
      src: resolve('../templates/src/constants/listBlocks.ts'),
      dest: 'src/constants/listBlocks.ts',
    },
    {
      src: resolve('../templates/src/utils/listBlocks.ts'),
      dest: 'src/utils/listBlocks.ts',
    },
    {
      src: resolve('../templates/src/utils/api/listCategories.ts'),
      dest: 'src/utils/api/listCategories.ts',
    },
    {
      src: resolve('../templates/src/lib/listBlock.ts'),
      dest: 'src/lib/listBlock.ts',
    },
    {
      src: resolve('../templates/src/components/codehooks/ListBlockParts.tsx'),
      dest: 'src/components/codehooks/ListBlockParts.tsx',
    },
    {
      src: resolve('../templates/src/components/codehooks/PeopleList.tsx'),
      dest: 'src/components/codehooks/PeopleList.tsx',
    },
    {
      src: resolve('../templates/src/components/codehooks/NewsList.tsx'),
      dest: 'src/components/codehooks/NewsList.tsx',
    },
    {
      src: resolve('../templates/src/components/codehooks/EventsList.tsx'),
      dest: 'src/components/codehooks/EventsList.tsx',
    },
    {
      src: resolve('../templates/src/components/codehooks/QuestionsList.tsx'),
      dest: 'src/components/codehooks/QuestionsList.tsx',
    },
    {
      src: resolve('../templates/src/components/codehooks/ListBlock.tsx'),
      dest: 'src/components/codehooks/ListBlock.tsx',
    },
    {
      src: resolve('../templates/src/components/codehooks/ListBlockSetup.tsx'),
      dest: 'src/components/codehooks/ListBlockSetup.tsx',
    },
    {
      src: resolve('../templates/src/components/codehooks/FormBlockSetup.tsx'),
      dest: 'src/components/codehooks/FormBlockSetup.tsx',
    },
    {
      src: resolve('../templates/src/components/codehooks/MailingList.tsx'),
      dest: 'src/components/codehooks/MailingList.tsx',
    },
    {
      src: resolve('../templates/src/components/codehooks/EpinetWrapper.tsx'),
      dest: 'src/components/codehooks/EpinetWrapper.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/codehooks/EpinetDurationSelector.tsx'
      ),
      dest: 'src/components/codehooks/EpinetDurationSelector.tsx',
    },
    {
      src: resolve('../templates/src/components/codehooks/EpinetTableView.tsx'),
      dest: 'src/components/codehooks/EpinetTableView.tsx',
    },
    {
      src: resolve('../templates/src/components/codehooks/SankeyDiagram.tsx'),
      dest: 'src/components/codehooks/SankeyDiagram.tsx',
    },
    {
      src: resolve('../templates/src/components/codehooks/SearchWidget.tsx'),
      dest: 'src/components/codehooks/SearchWidget.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/codehooks/FeaturedArticle.astro'
      ),
      dest: 'src/components/codehooks/FeaturedArticle.astro',
    },
    {
      src: resolve(
        '../templates/src/components/codehooks/FeaturedArticleSetup.tsx'
      ),
      dest: 'src/components/codehooks/FeaturedArticleSetup.tsx',
    },
    {
      src: resolve('../templates/src/components/codehooks/ListContent.astro'),
      dest: 'src/components/codehooks/ListContent.astro',
    },
    {
      src: resolve(
        '../templates/src/components/codehooks/ListContentSetup.tsx'
      ),
      dest: 'src/components/codehooks/ListContentSetup.tsx',
    },

    // CodeHook Blades (partial routes; core hooks overwritable)
    {
      src: resolve(
        '../templates/src/components/codehooks/YouTubeVideoGridSetup.tsx'
      ),
      dest: 'src/components/codehooks/YouTubeVideoGridSetup.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/codehooks/YouTubeSingleSetup.tsx'
      ),
      dest: 'src/components/codehooks/YouTubeSingleSetup.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/codehooks/YouTubeLatestSetup.tsx'
      ),
      dest: 'src/components/codehooks/YouTubeLatestSetup.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/codehooks/YouTubeLiveSetup.tsx'
      ),
      dest: 'src/components/codehooks/YouTubeLiveSetup.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/codehooks/YouTubePlaylistSetup.tsx'
      ),
      dest: 'src/components/codehooks/YouTubePlaylistSetup.tsx',
    },
    {
      src: resolve('../templates/src/pages/codehooks/featured-article.astro'),
      dest: 'src/pages/codehooks/featured-article.astro',
    },
    {
      src: resolve('../templates/src/pages/codehooks/list-content.astro'),
      dest: 'src/pages/codehooks/list-content.astro',
    },
    {
      src: resolve('../templates/src/pages/codehooks/search-widget.astro'),
      dest: 'src/pages/codehooks/search-widget.astro',
    },
    {
      src: resolve('../templates/src/pages/codehooks/epinet.astro'),
      dest: 'src/pages/codehooks/epinet.astro',
    },
    {
      src: resolve('../templates/src/pages/codehooks/[...hookId].astro'),
      dest: 'src/pages/codehooks/[...hookId].astro',
    },

    // Widget Components
    {
      src: resolve('../templates/src/components/widgets/Impression.tsx'),
      dest: 'src/components/widgets/Impression.tsx',
    },
    {
      src: resolve('../templates/src/components/widgets/ImpressionWrapper.tsx'),
      dest: 'src/components/widgets/ImpressionWrapper.tsx',
    },

    // Server Scripts
    {
      src: resolve('../templates/src/lib/storyData.ts'),
      dest: 'src/lib/storyData.ts',
    },
    {
      src: resolve('../templates/src/utils/openingHours.ts'),
      dest: 'src/utils/openingHours.ts',
    },
    {
      src: resolve('../templates/src/lib/beingSetUp.ts'),
      dest: 'src/lib/beingSetUp.ts',
    },
    {
      src: resolve('../templates/src/lib/session.ts'),
      dest: 'src/lib/session.ts',
    },
    {
      src: resolve('../templates/src/lib/arrival.ts'),
      dest: 'src/lib/arrival.ts',
    },
    {
      src: resolve('../templates/src/lib/resources.ts'),
      dest: 'src/lib/resources.ts',
    },
    {
      src: resolve('../templates/src/lib/codeHookHelper.ts'),
      dest: 'src/lib/codeHookHelper.ts',
    },
    {
      src: resolve('../templates/src/lib/codeHookBlades.ts'),
      dest: 'src/lib/codeHookBlades.ts',
    },
    {
      src: resolve('../templates/src/lib/youtubeLive.ts'),
      dest: 'src/lib/youtubeLive.ts',
    },
    {
      src: resolve('../templates/src/lib/featureFlags.ts'),
      dest: 'src/lib/featureFlags.ts',
    },

    // Client Scripts
    {
      src: resolve('../templates/src/client/htmx.min.js'),
      dest: 'public/client/htmx.min.js',
    },
    {
      src: resolve('../templates/src/client/view.js'),
      dest: 'public/client/view.js',
    },
    {
      src: resolve('../templates/src/client/app.js'),
      dest: 'public/client/app.js',
    },

    // StoryKeep Editor (add new section)
    {
      src: resolve('../templates/src/pages/[...slug]/edit.astro'),
      dest: 'src/pages/[...slug]/edit.astro',
    },
    {
      src: resolve('../templates/src/utils/layout.ts'),
      dest: 'src/utils/layout.ts',
    },
    {
      src: resolve('../templates/src/utils/stagingSwitch.ts'),
      dest: 'src/utils/stagingSwitch.ts',
    },

    // StoryKeep Components
    {
      src: resolve('../templates/src/components/edit/Header.tsx'),
      dest: 'src/components/edit/Header.tsx',
    },
    {
      src: resolve('../templates/src/components/edit/ToolMode.tsx'),
      dest: 'src/components/edit/ToolMode.tsx',
    },
    {
      src: resolve('../templates/src/components/edit/ToolBar.tsx'),
      dest: 'src/components/edit/ToolBar.tsx',
    },
    {
      src: resolve('../templates/src/components/edit/SettingsPanel.tsx'),
      dest: 'src/components/edit/SettingsPanel.tsx',
    },
    {
      src: resolve('../templates/src/components/edit/PanelSwitch.tsx'),
      dest: 'src/components/edit/PanelSwitch.tsx',
    },
    {
      src: resolve('../templates/src/components/edit/state/SaveModal.tsx'),
      dest: 'src/components/edit/state/SaveModal.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/edit/state/SaveToLibraryModal.tsx'
      ),
      dest: 'src/components/edit/state/SaveToLibraryModal.tsx',
    },
    {
      src: resolve('../templates/src/components/edit/state/SignInDialog.tsx'),
      dest: 'src/components/edit/state/SignInDialog.tsx',
    },
    {
      src: resolve('../templates/src/components/edit/state/StylesMemory.tsx'),
      dest: 'src/components/edit/state/StylesMemory.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/edit/panels/CreativeImagePanel.tsx'
      ),
      dest: 'src/components/edit/panels/CreativeImagePanel.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/edit/panels/CreativeLinkPanel.tsx'
      ),
      dest: 'src/components/edit/panels/CreativeLinkPanel.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/edit/panels/StyleWordCarouselPanel.tsx'
      ),
      dest: 'src/components/edit/panels/StyleWordCarouselPanel.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/edit/panels/StyleBreakPanel.tsx'
      ),
      dest: 'src/components/edit/panels/StyleBreakPanel.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/edit/panels/StyleCodeHookPanel.tsx'
      ),
      dest: 'src/components/edit/panels/StyleCodeHookPanel.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/edit/panels/StyleElementPanel_add.tsx'
      ),
      dest: 'src/components/edit/panels/StyleElementPanel_add.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/edit/panels/StyleElementPanel_remove.tsx'
      ),
      dest: 'src/components/edit/panels/StyleElementPanel_remove.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/edit/panels/StyleElementPanel.tsx'
      ),
      dest: 'src/components/edit/panels/StyleElementPanel.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/edit/panels/StyleElementPanel_update.tsx'
      ),
      dest: 'src/components/edit/panels/StyleElementPanel_update.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/edit/panels/StyleImagePanel_add.tsx'
      ),
      dest: 'src/components/edit/panels/StyleImagePanel_add.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/edit/panels/StyleImagePanel_remove.tsx'
      ),
      dest: 'src/components/edit/panels/StyleImagePanel_remove.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/edit/panels/StyleImagePanel.tsx'
      ),
      dest: 'src/components/edit/panels/StyleImagePanel.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/edit/panels/StyleImagePanel_update.tsx'
      ),
      dest: 'src/components/edit/panels/StyleImagePanel_update.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/edit/panels/StyleLiElementPanel_add.tsx'
      ),
      dest: 'src/components/edit/panels/StyleLiElementPanel_add.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/edit/panels/StyleLiElementPanel_remove.tsx'
      ),
      dest: 'src/components/edit/panels/StyleLiElementPanel_remove.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/edit/panels/StyleLiElementPanel.tsx'
      ),
      dest: 'src/components/edit/panels/StyleLiElementPanel.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/edit/panels/StyleLiElementPanel_update.tsx'
      ),
      dest: 'src/components/edit/panels/StyleLiElementPanel_update.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/edit/panels/StyleLinkPanel_add.tsx'
      ),
      dest: 'src/components/edit/panels/StyleLinkPanel_add.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/edit/panels/StyleLinkPanel_config.tsx'
      ),
      dest: 'src/components/edit/panels/StyleLinkPanel_config.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/edit/panels/StyleLinkPanel_remove.tsx'
      ),
      dest: 'src/components/edit/panels/StyleLinkPanel_remove.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/edit/panels/StyleLinkPanel.tsx'
      ),
      dest: 'src/components/edit/panels/StyleLinkPanel.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/edit/panels/StyleLinkPanel_update.tsx'
      ),
      dest: 'src/components/edit/panels/StyleLinkPanel_update.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/edit/panels/StyleParentPanel_add.tsx'
      ),
      dest: 'src/components/edit/panels/StyleParentPanel_add.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/edit/panels/StyleParentPanel_deleteLayer.tsx'
      ),
      dest: 'src/components/edit/panels/StyleParentPanel_deleteLayer.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/edit/panels/StyleParentPanel_remove.tsx'
      ),
      dest: 'src/components/edit/panels/StyleParentPanel_remove.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/edit/panels/StyleParentPanel.tsx'
      ),
      dest: 'src/components/edit/panels/StyleParentPanel.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/edit/panels/StyleParentPanel_update.tsx'
      ),
      dest: 'src/components/edit/panels/StyleParentPanel_update.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/edit/panels/StyleWidgetPanel_add.tsx'
      ),
      dest: 'src/components/edit/panels/StyleWidgetPanel_add.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/edit/panels/StyleWidgetPanel_config.tsx'
      ),
      dest: 'src/components/edit/panels/StyleWidgetPanel_config.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/edit/panels/StyleWidgetPanel_remove.tsx'
      ),
      dest: 'src/components/edit/panels/StyleWidgetPanel_remove.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/edit/panels/StyleWidgetPanel.tsx'
      ),
      dest: 'src/components/edit/panels/StyleWidgetPanel.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/edit/panels/StyleWidgetPanel_update.tsx'
      ),
      dest: 'src/components/edit/panels/StyleWidgetPanel_update.tsx',
    },

    // Styles
    {
      src: resolve('../templates/css/custom.css'),
      dest: 'public/styles/custom.css',
    },
    {
      src: resolve('../templates/css/frontend.css'),
      dest: 'public/styles/frontend.css',
    },
    {
      src: resolve('../templates/css/storykeep.css'),
      dest: 'public/styles/storykeep.css',
    },

    // Fonts
    {
      src: resolve('../templates/fonts/Inter-Black.woff2'),
      dest: 'public/fonts/Inter-Black.woff2',
    },
    {
      src: resolve('../templates/fonts/Inter-Bold.woff2'),
      dest: 'public/fonts/Inter-Bold.woff2',
    },
    {
      src: resolve('../templates/fonts/Inter-Regular.woff2'),
      dest: 'public/fonts/Inter-Regular.woff2',
    },

    // Brand Assets
    {
      src: resolve('../templates/brand/static.jpg'),
      dest: 'public/static.jpg',
    },
    {
      src: resolve('../templates/brand/og.png'),
      dest: 'public/brand/og.png',
    },
    {
      src: resolve('../templates/brand/oglogo.png'),
      dest: 'public/brand/oglogo.png',
    },
    {
      src: resolve('../templates/brand/favicon.ico'),
      dest: 'public/brand/favicon.ico',
    },
    {
      src: resolve('../templates/brand/logo.svg'),
      dest: 'public/brand/logo.svg',
    },
    {
      src: resolve('../templates/brand/wordmark.svg'),
      dest: 'public/brand/wordmark.svg',
    },

    // Artpack Assets - kCz
    {
      src: resolve('../templates/artpacks/kCz/captainBreakfast_1080px.webp'),
      dest: 'public/artpacks/kCz/captainBreakfast_1080px.webp',
    },
    {
      src: resolve('../templates/artpacks/kCz/captainBreakfast_1920px.webp'),
      dest: 'public/artpacks/kCz/captainBreakfast_1920px.webp',
    },
    {
      src: resolve('../templates/artpacks/kCz/captainBreakfast_600px.webp'),
      dest: 'public/artpacks/kCz/captainBreakfast_600px.webp',
    },
    {
      src: resolve('../templates/artpacks/kCz/cleanDrips_1080px.webp'),
      dest: 'public/artpacks/kCz/cleanDrips_1080px.webp',
    },
    {
      src: resolve('../templates/artpacks/kCz/cleanDrips_1920px.webp'),
      dest: 'public/artpacks/kCz/cleanDrips_1920px.webp',
    },
    {
      src: resolve('../templates/artpacks/kCz/cleanDrips_600px.webp'),
      dest: 'public/artpacks/kCz/cleanDrips_600px.webp',
    },
    {
      src: resolve('../templates/artpacks/kCz/crispwaves_1080px.webp'),
      dest: 'public/artpacks/kCz/crispwaves_1080px.webp',
    },
    {
      src: resolve('../templates/artpacks/kCz/crispwaves_1920px.webp'),
      dest: 'public/artpacks/kCz/crispwaves_1920px.webp',
    },
    {
      src: resolve('../templates/artpacks/kCz/crispwaves_600px.webp'),
      dest: 'public/artpacks/kCz/crispwaves_600px.webp',
    },
    {
      src: resolve('../templates/artpacks/kCz/dragon_1080px.webp'),
      dest: 'public/artpacks/kCz/dragon_1080px.webp',
    },
    {
      src: resolve('../templates/artpacks/kCz/dragon_1920px.webp'),
      dest: 'public/artpacks/kCz/dragon_1920px.webp',
    },
    {
      src: resolve('../templates/artpacks/kCz/dragon_600px.webp'),
      dest: 'public/artpacks/kCz/dragon_600px.webp',
    },
    {
      src: resolve('../templates/artpacks/kCz/dragonSkin_1080px.webp'),
      dest: 'public/artpacks/kCz/dragonSkin_1080px.webp',
    },
    {
      src: resolve('../templates/artpacks/kCz/dragonSkin_1920px.webp'),
      dest: 'public/artpacks/kCz/dragonSkin_1920px.webp',
    },
    {
      src: resolve('../templates/artpacks/kCz/dragonSkin_600px.webp'),
      dest: 'public/artpacks/kCz/dragonSkin_600px.webp',
    },
    {
      src: resolve('../templates/artpacks/kCz/nightcity_1080px.webp'),
      dest: 'public/artpacks/kCz/nightcity_1080px.webp',
    },
    {
      src: resolve('../templates/artpacks/kCz/nightcity_1920px.webp'),
      dest: 'public/artpacks/kCz/nightcity_1920px.webp',
    },
    {
      src: resolve('../templates/artpacks/kCz/nightcity_600px.webp'),
      dest: 'public/artpacks/kCz/nightcity_600px.webp',
    },
    {
      src: resolve('../templates/artpacks/kCz/pattern1_1080px.webp'),
      dest: 'public/artpacks/kCz/pattern1_1080px.webp',
    },
    {
      src: resolve('../templates/artpacks/kCz/pattern1_1920px.webp'),
      dest: 'public/artpacks/kCz/pattern1_1920px.webp',
    },
    {
      src: resolve('../templates/artpacks/kCz/pattern1_600px.webp'),
      dest: 'public/artpacks/kCz/pattern1_600px.webp',
    },
    {
      src: resolve('../templates/artpacks/kCz/pattern2_1080px.webp'),
      dest: 'public/artpacks/kCz/pattern2_1080px.webp',
    },
    {
      src: resolve('../templates/artpacks/kCz/pattern2_1920px.webp'),
      dest: 'public/artpacks/kCz/pattern2_1920px.webp',
    },
    {
      src: resolve('../templates/artpacks/kCz/pattern2_600px.webp'),
      dest: 'public/artpacks/kCz/pattern2_600px.webp',
    },
    {
      src: resolve('../templates/artpacks/kCz/skindrips_1080px.webp'),
      dest: 'public/artpacks/kCz/skindrips_1080px.webp',
    },
    {
      src: resolve('../templates/artpacks/kCz/skindrips_1920px.webp'),
      dest: 'public/artpacks/kCz/skindrips_1920px.webp',
    },
    {
      src: resolve('../templates/artpacks/kCz/skindrips_600px.webp'),
      dest: 'public/artpacks/kCz/skindrips_600px.webp',
    },
    {
      src: resolve('../templates/artpacks/kCz/slimetime_1080px.webp'),
      dest: 'public/artpacks/kCz/slimetime_1080px.webp',
    },
    {
      src: resolve('../templates/artpacks/kCz/slimetime_1920px.webp'),
      dest: 'public/artpacks/kCz/slimetime_1920px.webp',
    },
    {
      src: resolve('../templates/artpacks/kCz/slimetime_600px.webp'),
      dest: 'public/artpacks/kCz/slimetime_600px.webp',
    },
    {
      src: resolve('../templates/artpacks/kCz/snake_1080px.webp'),
      dest: 'public/artpacks/kCz/snake_1080px.webp',
    },
    {
      src: resolve('../templates/artpacks/kCz/snake_1920px.webp'),
      dest: 'public/artpacks/kCz/snake_1920px.webp',
    },
    {
      src: resolve('../templates/artpacks/kCz/snake_600px.webp'),
      dest: 'public/artpacks/kCz/snake_600px.webp',
    },
    {
      src: resolve('../templates/artpacks/kCz/toxicshock_1080px.webp'),
      dest: 'public/artpacks/kCz/toxicshock_1080px.webp',
    },
    {
      src: resolve('../templates/artpacks/kCz/toxicshock_1920px.webp'),
      dest: 'public/artpacks/kCz/toxicshock_1920px.webp',
    },
    {
      src: resolve('../templates/artpacks/kCz/toxicshock_600px.webp'),
      dest: 'public/artpacks/kCz/toxicshock_600px.webp',
    },
    {
      src: resolve('../templates/artpacks/kCz/tractstack_1080px.webp'),
      dest: 'public/artpacks/kCz/tractstack_1080px.webp',
    },
    {
      src: resolve('../templates/artpacks/kCz/tractstack_1920px.webp'),
      dest: 'public/artpacks/kCz/tractstack_1920px.webp',
    },
    {
      src: resolve('../templates/artpacks/kCz/tractstack_600px.webp'),
      dest: 'public/artpacks/kCz/tractstack_600px.webp',
    },
    {
      src: resolve('../templates/artpacks/kCz/tripdrips_1080px.webp'),
      dest: 'public/artpacks/kCz/tripdrips_1080px.webp',
    },
    {
      src: resolve('../templates/artpacks/kCz/tripdrips_1920px.webp'),
      dest: 'public/artpacks/kCz/tripdrips_1920px.webp',
    },
    {
      src: resolve('../templates/artpacks/kCz/tripdrips_600px.webp'),
      dest: 'public/artpacks/kCz/tripdrips_600px.webp',
    },
    {
      src: resolve('../templates/artpacks/kCz/wavedrips_1080px.webp'),
      dest: 'public/artpacks/kCz/wavedrips_1080px.webp',
    },
    {
      src: resolve('../templates/artpacks/kCz/wavedrips_1920px.webp'),
      dest: 'public/artpacks/kCz/wavedrips_1920px.webp',
    },
    {
      src: resolve('../templates/artpacks/kCz/wavedrips_600px.webp'),
      dest: 'public/artpacks/kCz/wavedrips_600px.webp',
    },

    // Artpack Assets - t8k
    {
      src: resolve('../templates/artpacks/t8k/beach_1080px.webp'),
      dest: 'public/artpacks/t8k/beach_1080px.webp',
    },
    {
      src: resolve('../templates/artpacks/t8k/beach_1920px.webp'),
      dest: 'public/artpacks/t8k/beach_1920px.webp',
    },
    {
      src: resolve('../templates/artpacks/t8k/beach_600px.webp'),
      dest: 'public/artpacks/t8k/beach_600px.webp',
    },
    {
      src: resolve('../templates/artpacks/t8k/blast_1080px.webp'),
      dest: 'public/artpacks/t8k/blast_1080px.webp',
    },
    {
      src: resolve('../templates/artpacks/t8k/blast_1920px.webp'),
      dest: 'public/artpacks/t8k/blast_1920px.webp',
    },
    {
      src: resolve('../templates/artpacks/t8k/blast_600px.webp'),
      dest: 'public/artpacks/t8k/blast_600px.webp',
    },
    {
      src: resolve('../templates/artpacks/t8k/bokeh_1080px.webp'),
      dest: 'public/artpacks/t8k/bokeh_1080px.webp',
    },
    {
      src: resolve('../templates/artpacks/t8k/bokeh_1920px.webp'),
      dest: 'public/artpacks/t8k/bokeh_1920px.webp',
    },
    {
      src: resolve('../templates/artpacks/t8k/bokeh_600px.webp'),
      dest: 'public/artpacks/t8k/bokeh_600px.webp',
    },
    {
      src: resolve('../templates/artpacks/t8k/cartoon_1080px.webp'),
      dest: 'public/artpacks/t8k/cartoon_1080px.webp',
    },
    {
      src: resolve('../templates/artpacks/t8k/cartoon_1920px.webp'),
      dest: 'public/artpacks/t8k/cartoon_1920px.webp',
    },
    {
      src: resolve('../templates/artpacks/t8k/cartoon_600px.webp'),
      dest: 'public/artpacks/t8k/cartoon_600px.webp',
    },
    {
      src: resolve('../templates/artpacks/t8k/darkeggshell_1080px.webp'),
      dest: 'public/artpacks/t8k/darkeggshell_1080px.webp',
    },
    {
      src: resolve('../templates/artpacks/t8k/darkeggshell_1920px.webp'),
      dest: 'public/artpacks/t8k/darkeggshell_1920px.webp',
    },
    {
      src: resolve('../templates/artpacks/t8k/darkeggshell_600px.webp'),
      dest: 'public/artpacks/t8k/darkeggshell_600px.webp',
    },
    {
      src: resolve('../templates/artpacks/t8k/explosion_1080px.webp'),
      dest: 'public/artpacks/t8k/explosion_1080px.webp',
    },
    {
      src: resolve('../templates/artpacks/t8k/explosion_1920px.webp'),
      dest: 'public/artpacks/t8k/explosion_1920px.webp',
    },
    {
      src: resolve('../templates/artpacks/t8k/explosion_600px.webp'),
      dest: 'public/artpacks/t8k/explosion_600px.webp',
    },
    {
      src: resolve('../templates/artpacks/t8k/floral_1080px.webp'),
      dest: 'public/artpacks/t8k/floral_1080px.webp',
    },
    {
      src: resolve('../templates/artpacks/t8k/floral_1920px.webp'),
      dest: 'public/artpacks/t8k/floral_1920px.webp',
    },
    {
      src: resolve('../templates/artpacks/t8k/floral_600px.webp'),
      dest: 'public/artpacks/t8k/floral_600px.webp',
    },
    {
      src: resolve('../templates/artpacks/t8k/flower_1080px.webp'),
      dest: 'public/artpacks/t8k/flower_1080px.webp',
    },
    {
      src: resolve('../templates/artpacks/t8k/flower_1920px.webp'),
      dest: 'public/artpacks/t8k/flower_1920px.webp',
    },
    {
      src: resolve('../templates/artpacks/t8k/flower_600px.webp'),
      dest: 'public/artpacks/t8k/flower_600px.webp',
    },
    {
      src: resolve('../templates/artpacks/t8k/foliage_1080px.webp'),
      dest: 'public/artpacks/t8k/foliage_1080px.webp',
    },
    {
      src: resolve('../templates/artpacks/t8k/foliage_1920px.webp'),
      dest: 'public/artpacks/t8k/foliage_1920px.webp',
    },
    {
      src: resolve('../templates/artpacks/t8k/foliage_600px.webp'),
      dest: 'public/artpacks/t8k/foliage_600px.webp',
    },
    {
      src: resolve('../templates/artpacks/t8k/mist_1080px.webp'),
      dest: 'public/artpacks/t8k/mist_1080px.webp',
    },
    {
      src: resolve('../templates/artpacks/t8k/mist_1920px.webp'),
      dest: 'public/artpacks/t8k/mist_1920px.webp',
    },
    {
      src: resolve('../templates/artpacks/t8k/mist_600px.webp'),
      dest: 'public/artpacks/t8k/mist_600px.webp',
    },
    {
      src: resolve('../templates/artpacks/t8k/portal_1080px.webp'),
      dest: 'public/artpacks/t8k/portal_1080px.webp',
    },
    {
      src: resolve('../templates/artpacks/t8k/portal_1920px.webp'),
      dest: 'public/artpacks/t8k/portal_1920px.webp',
    },
    {
      src: resolve('../templates/artpacks/t8k/portal_600px.webp'),
      dest: 'public/artpacks/t8k/portal_600px.webp',
    },
    {
      src: resolve('../templates/artpacks/t8k/storytime_1080px.webp'),
      dest: 'public/artpacks/t8k/storytime_1080px.webp',
    },
    {
      src: resolve('../templates/artpacks/t8k/storytime_1920px.webp'),
      dest: 'public/artpacks/t8k/storytime_1920px.webp',
    },
    {
      src: resolve('../templates/artpacks/t8k/storytime_600px.webp'),
      dest: 'public/artpacks/t8k/storytime_600px.webp',
    },
    {
      src: resolve('../templates/artpacks/t8k/tacky_1080px.webp'),
      dest: 'public/artpacks/t8k/tacky_1080px.webp',
    },
    {
      src: resolve('../templates/artpacks/t8k/tacky_1920px.webp'),
      dest: 'public/artpacks/t8k/tacky_1920px.webp',
    },
    {
      src: resolve('../templates/artpacks/t8k/tacky_600px.webp'),
      dest: 'public/artpacks/t8k/tacky_600px.webp',
    },
    {
      src: resolve('../templates/artpacks/t8k/wallpaper_1080px.webp'),
      dest: 'public/artpacks/t8k/wallpaper_1080px.webp',
    },
    {
      src: resolve('../templates/artpacks/t8k/wallpaper_1920px.webp'),
      dest: 'public/artpacks/t8k/wallpaper_1920px.webp',
    },
    {
      src: resolve('../templates/artpacks/t8k/wallpaper_600px.webp'),
      dest: 'public/artpacks/t8k/wallpaper_600px.webp',
    },

    // Add Mode icons
    {
      src: resolve('../templates/icons/h2.svg'),
      dest: 'public/icons/h2.svg',
    },
    {
      src: resolve('../templates/icons/h3.svg'),
      dest: 'public/icons/h3.svg',
    },
    {
      src: resolve('../templates/icons/h4.svg'),
      dest: 'public/icons/h4.svg',
    },
    {
      src: resolve('../templates/icons/h5.svg'),
      dest: 'public/icons/h5.svg',
    },
    {
      src: resolve('../templates/icons/image.svg'),
      dest: 'public/icons/image.svg',
    },
    {
      src: resolve('../templates/icons/link.svg'),
      dest: 'public/icons/link.svg',
    },
    {
      src: resolve('../templates/icons/p.svg'),
      dest: 'public/icons/p.svg',
    },
    {
      src: resolve('../templates/icons/li.svg'),
      dest: 'public/icons/li.svg',
    },
    {
      src: resolve('../templates/icons/code.svg'),
      dest: 'public/icons/code.svg',
    },

    // Social Icons
    {
      src: resolve('../templates/socials/codepen.svg'),
      dest: 'public/socials/codepen.svg',
    },
    {
      src: resolve('../templates/socials/discord.svg'),
      dest: 'public/socials/discord.svg',
    },
    {
      src: resolve('../templates/socials/facebook.svg'),
      dest: 'public/socials/facebook.svg',
    },
    {
      src: resolve('../templates/socials/github.svg'),
      dest: 'public/socials/github.svg',
    },
    {
      src: resolve('../templates/socials/instagram.svg'),
      dest: 'public/socials/instagram.svg',
    },
    {
      src: resolve('../templates/socials/linkedin.svg'),
      dest: 'public/socials/linkedin.svg',
    },
    {
      src: resolve('../templates/socials/mail.svg'),
      dest: 'public/socials/mail.svg',
    },
    {
      src: resolve('../templates/socials/rumble.svg'),
      dest: 'public/socials/rumble.svg',
    },
    {
      src: resolve('../templates/socials/tiktok.svg'),
      dest: 'public/socials/tiktok.svg',
    },
    {
      src: resolve('../templates/socials/twitch.svg'),
      dest: 'public/socials/twitch.svg',
    },
    {
      src: resolve('../templates/socials/twitter.svg'),
      dest: 'public/socials/twitter.svg',
    },
    {
      src: resolve('../templates/socials/x.svg'),
      dest: 'public/socials/x.svg',
    },
    {
      src: resolve('../templates/socials/youtube.svg'),
      dest: 'public/socials/youtube.svg',
    },

    // Multi-Tenant Features (Conditional)
    ...(config?.enableMultiTenant
      ? [
          // Middleware
          {
            src: resolve('../templates/src/middleware.ts'),
            dest: 'src/middleware.ts',
          },
        ]
      : []),

    // Manual Setup Wizard
    {
      src: resolve('../templates/src/utils/api/setupHelpers.ts'),
      dest: 'src/utils/api/setupHelpers.ts',
    },
    {
      src: resolve('../templates/src/utils/api/emailHelpers.ts'),
      dest: 'src/utils/api/emailHelpers.ts',
    },
    {
      src: resolve('../templates/src/utils/api/recipeHelpers.ts'),
      dest: 'src/utils/api/recipeHelpers.ts',
    },
    {
      src: resolve('../templates/src/utils/api/transcriptHelpers.ts'),
      dest: 'src/utils/api/transcriptHelpers.ts',
    },
    {
      src: resolve(
        '../templates/src/components/storykeep/widgets/InitWizard.tsx'
      ),
      dest: 'src/components/storykeep/widgets/InitWizard.tsx',
    },
    {
      src: resolve('../templates/src/pages/storykeep/init.astro'),
      dest: 'src/pages/storykeep/init.astro',
    },

    // Build stamp (concierge-written; create once, never overwrite)
    {
      src: resolve('../templates/src/generated/buildStamp.ts'),
      dest: 'src/generated/buildStamp.ts',
      protected: true,
    },

    // Custom Components (Conditional)
    {
      src: resolve('../templates/custom/minimal/HeaderWidget.astro'),
      dest: 'src/custom/HeaderWidget.astro',
      protected: true,
    },
    {
      src: resolve('../templates/custom/sandbox.ts'),
      dest: 'src/custom/sandbox.ts',
      protected: true,
    },
    {
      src: resolve('../templates/custom/customHelpers.ts'),
      dest: 'src/custom/customHelpers.ts',
      protected: true,
    },
    {
      src: resolve('../templates/src/components/commerce/cartMessages.ts'),
      dest: 'src/components/commerce/cartMessages.ts',
    },
    {
      src: resolve('../templates/src/components/shopify/shopifyHelpers.ts'),
      dest: 'src/components/shopify/shopifyHelpers.ts',
    },
    {
      src: resolve('../templates/src/components/commerce/commerceHelpers.ts'),
      dest: 'src/components/commerce/commerceHelpers.ts',
    },
    {
      src: resolve('../templates/src/components/commerce/appointmentMode.ts'),
      dest: 'src/components/commerce/appointmentMode.ts',
    },
    {
      src: resolve(
        '../templates/src/components/shopify/ShopifyProductGrid.tsx'
      ),
      dest: 'src/components/shopify/ShopifyProductGrid.tsx',
    },
    {
      src: resolve('../templates/src/components/commerce/ServiceList.tsx'),
      dest: 'src/components/commerce/ServiceList.tsx',
    },
    {
      src: resolve('../templates/src/components/commerce/CartIcon.tsx'),
      dest: 'src/components/commerce/CartIcon.tsx',
    },
    {
      src: resolve('../templates/src/components/commerce/CartManager.tsx'),
      dest: 'src/components/commerce/CartManager.tsx',
    },
    {
      src: resolve('../templates/src/components/commerce/CartModal.tsx'),
      dest: 'src/components/commerce/CartModal.tsx',
    },
    {
      src: resolve('../templates/src/components/commerce/CheckoutModal.tsx'),
      dest: 'src/components/commerce/CheckoutModal.tsx',
    },
    {
      src: resolve('../templates/src/components/commerce/Cart.tsx'),
      dest: 'src/components/commerce/Cart.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/commerce/NativeBookingCalendar.tsx'
      ),
      dest: 'src/components/commerce/NativeBookingCalendar.tsx',
    },
    {
      src: resolve('../templates/src/components/codehooks/YouTubeEmbed.tsx'),
      dest: 'src/components/codehooks/YouTubeEmbed.tsx',
    },
    {
      src: resolve(
        '../templates/src/components/codehooks/YouTubeVideoGrid.tsx'
      ),
      dest: 'src/components/codehooks/YouTubeVideoGrid.tsx',
    },
    {
      src: resolve('../templates/src/components/codehooks/YouTubeSingle.astro'),
      dest: 'src/components/codehooks/YouTubeSingle.astro',
    },
    {
      src: resolve('../templates/src/components/codehooks/YouTubeLatest.astro'),
      dest: 'src/components/codehooks/YouTubeLatest.astro',
    },
    {
      src: resolve('../templates/src/components/codehooks/YouTubeLive.tsx'),
      dest: 'src/components/codehooks/YouTubeLive.tsx',
    },
    {
      src: resolve('../templates/src/components/codehooks/YouTubePlaylist.tsx'),
      dest: 'src/components/codehooks/YouTubePlaylist.tsx',
    },

    // CodeHook Blades (core feature hooks; overwritten by every install)
    {
      src: resolve(
        '../templates/src/pages/codehooks/shopify-product-grid.astro'
      ),
      dest: 'src/pages/codehooks/shopify-product-grid.astro',
    },
    {
      src: resolve('../templates/src/pages/codehooks/service-list.astro'),
      dest: 'src/pages/codehooks/service-list.astro',
    },
    {
      src: resolve('../templates/src/pages/codehooks/contact-form.astro'),
      dest: 'src/pages/codehooks/contact-form.astro',
    },
    {
      src: resolve('../templates/src/pages/codehooks/people-list.astro'),
      dest: 'src/pages/codehooks/people-list.astro',
    },
    {
      src: resolve('../templates/src/pages/codehooks/news-list.astro'),
      dest: 'src/pages/codehooks/news-list.astro',
    },
    {
      src: resolve('../templates/src/pages/codehooks/events-list.astro'),
      dest: 'src/pages/codehooks/events-list.astro',
    },
    {
      src: resolve('../templates/src/pages/codehooks/questions-list.astro'),
      dest: 'src/pages/codehooks/questions-list.astro',
    },
    {
      src: resolve('../templates/src/pages/codehooks/mailing-list.astro'),
      dest: 'src/pages/codehooks/mailing-list.astro',
    },
    {
      src: resolve('../templates/src/pages/codehooks/youtube-video-grid.astro'),
      dest: 'src/pages/codehooks/youtube-video-grid.astro',
    },
    {
      src: resolve('../templates/src/pages/codehooks/youtube-single.astro'),
      dest: 'src/pages/codehooks/youtube-single.astro',
    },
    {
      src: resolve('../templates/src/pages/codehooks/youtube-latest.astro'),
      dest: 'src/pages/codehooks/youtube-latest.astro',
    },
    {
      src: resolve('../templates/src/pages/codehooks/youtube-live.astro'),
      dest: 'src/pages/codehooks/youtube-live.astro',
    },
    {
      src: resolve('../templates/src/pages/codehooks/youtube-playlist.astro'),
      dest: 'src/pages/codehooks/youtube-playlist.astro',
    },

    // Example Components (Conditional)
    ...(config?.includeExamples
      ? [
          {
            src: resolve('../templates/custom/with-examples/CustomHero.astro'),
            dest: 'src/custom/CustomHero.astro',
            protected: true,
          },
          {
            src: resolve('../templates/src/pages/codehooks/custom-hero.astro'),
            dest: 'src/pages/codehooks/custom-hero.astro',
            protected: true,
          },
        ]
      : []),
  ];

  // A missing source is a packaging mistake: stop before anything is written.
  const missing = templateFiles.filter((file) => !existsSync(file.src));
  if (missing.length > 0) {
    throw new Error(
      `TractStack: the package is missing ${missing.map((file) => file.src).join(', ')}`
    );
  }

  // Write each file, and stop at the end if any could not be written
  const failed: string[] = [];
  for (const file of templateFiles) {
    try {
      const destDir = dirname(file.dest);
      if (!existsSync(destDir)) {
        mkdirSync(destDir, { recursive: true });
      }

      // Determine if file should be overwritten
      const shouldOverwrite =
        !file.protected &&
        (file.dest === 'tailwind.config.cjs' ||
          file.dest.startsWith('src/components/codehooks/') ||
          file.dest.startsWith('src/components/widgets/') ||
          file.dest.startsWith('src/') ||
          file.dest.startsWith('public/client/') ||
          file.dest === '.gitignore');

      if (!existsSync(file.dest) || shouldOverwrite) {
        // Not copyFileSync: it deletes a target that another user of the group owns.
        writeFileSync(file.dest, readFileSync(file.src));
        logger.info(`Updated ${file.dest}`);
      } else if (file.protected) {
        logger.info(`Protected: ${file.dest} (skipped overwrite)`);
      } else {
        logger.info(`Skipped existing ${file.dest}`);
      }
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      logger.error(`Failed to write ${file.dest}: ${message}`);
      failed.push(file.dest);
    }
  }
  if (failed.length > 0) {
    throw new Error(`TractStack: could not write ${failed.join(', ')}`);
  }
}
