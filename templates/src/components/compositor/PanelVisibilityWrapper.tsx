import { useEffect, useRef, useState, type ReactNode } from 'react';
import { getCtx, type NodesContext } from '@/stores/nodes';

interface PanelVisibilityWrapperProps {
  nodeId: string;
  panelType: string;
  // The panel's own bar or form, drawn above the content. It is part of what
  // is watched: a form that pushes its pane down the page is still in view.
  panel?: ReactNode;
  children: ReactNode;
  ctx?: NodesContext;
}

/**
 * Wrapper component that handles automatically closing panels when they scroll out of view:
 * a panel closes once none of its bar, form and content is on screen.
 */
const PanelVisibilityWrapper = ({
  nodeId,
  panelType,
  panel,
  children,
  ctx,
}: PanelVisibilityWrapperProps) => {
  const wrapperRef = useRef<HTMLDivElement>(null);
  const nodesCtx = ctx || getCtx();

  // Track active panel state for this specific component
  const [isActive, setIsActive] = useState(false);

  // Setup effect to track active panel state
  useEffect(() => {
    // Create a function to check if this panel is active
    const checkIfActive = () => {
      const activePaneMode = nodesCtx.activePaneMode.get();
      return (
        activePaneMode.panel === panelType && activePaneMode.paneId === nodeId
      );
    };

    // Set initial state
    setIsActive(checkIfActive());

    // Subscribe to changes in the active panel mode
    const unsubscribe = nodesCtx.activePaneMode.subscribe(() => {
      setIsActive(checkIfActive());
    });

    return () => {
      unsubscribe();
    };
  }, [nodeId, panelType, nodesCtx]);

  // Setup intersection observer
  useEffect(() => {
    const currentWrapper = wrapperRef.current;
    if (!currentWrapper) return;

    // Skip intersection observer for 'add' panels - they behave differently
    if (panelType === 'add') {
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        // Add delay to prevent immediate closing during panel activation
        if (isActive) {
          setTimeout(() => {
            // Double-check the panel is still active before closing
            const currentActiveMode = nodesCtx.activePaneMode.get();
            const stillActive =
              currentActiveMode.panel === panelType &&
              currentActiveMode.paneId === nodeId;
            if (!entries[0].isIntersecting && stillActive) {
              nodesCtx.closeAllPanels();
            }
          }, 100); // Small delay to allow panel to render
        }
      },
      { threshold: 0 }
    );

    observer.observe(currentWrapper);
    return () => observer.disconnect();
  }, [nodeId, panelType, nodesCtx, isActive]);

  return (
    <div
      ref={wrapperRef}
      data-panel-type={panelType}
      data-node-id={nodeId}
      data-active={isActive}
    >
      {panel}
      <div className="pt-6">{children}</div>
    </div>
  );
};

export default PanelVisibilityWrapper;
