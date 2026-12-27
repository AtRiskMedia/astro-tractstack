import { useEffect, useRef, useState } from 'react';
import * as d3 from 'd3';
import { sankey, sankeyLinkHorizontal } from 'd3-sankey';
import { nodeColor, nodeLabel } from '@/utils/journey';

const MAX_HEIGHT = 1600;
const COMPRESSED_HEIGHT = 256;
const MIN_DIAGRAM_WIDTH = 800; // Define a minimum width for the diagram

interface Node {
  name: string;
  id: string;
  // Distinct visitors at the node, counted by the server.
  visitors: number;
  // Its column: the step it belongs to, or 0 for a split before the first.
  step?: number;
}

const visitorCount = (n: number) => `${n} visitor${n === 1 ? '' : 's'}`;

interface Link {
  source: number;
  target: number;
  value: number;
}

interface SankeyData {
  nodes: Node[];
  links: Link[];
  // The columns and their headings, first to last.
  steps?: { step: number; title: string }[];
}

interface SankeyDiagramProps {
  data: SankeyData;
  isLoading?: boolean;
  // Keeps the page where it is when the diagram changes size.
  still?: boolean;
}

const SankeyDiagram = ({
  data,
  isLoading = false,
  still = false,
}: SankeyDiagramProps) => {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const hasScrolledRef = useRef(false);
  const [dimensions, setDimensions] = useState({
    width: MIN_DIAGRAM_WIDTH,
    height: 500,
  });
  const [isExpanded, setIsExpanded] = useState(false);

  useEffect(() => {
    const updateDimensions = () => {
      if (containerRef.current) {
        // Ensure the diagram width is the larger of the container or our defined minimum
        const containerWidth = Math.max(
          MIN_DIAGRAM_WIDTH,
          containerRef.current.offsetWidth
        );
        const nodeCount = data.nodes.length || 1;
        const optimalHeight = nodeCount * (40 + 10) + 50;
        const finalHeight = Math.min(MAX_HEIGHT, optimalHeight);

        setDimensions({
          width: containerWidth,
          height: finalHeight,
        });
      }
    };

    updateDimensions();
    window.addEventListener('resize', updateDimensions);
    return () => window.removeEventListener('resize', updateDimensions);
  }, [data.nodes.length]);

  useEffect(() => {
    // Only scroll on subsequent data changes, not first load
    if (
      data &&
      data.nodes.length > 0 &&
      data.links.length > 0 &&
      containerRef.current
    ) {
      if (still) return;
      if (hasScrolledRef.current) {
        const prefersReducedMotion = window.matchMedia(
          '(prefers-reduced-motion: reduce)'
        ).matches;

        const timeoutId = setTimeout(() => {
          if (containerRef.current) {
            containerRef.current.scrollIntoView({
              behavior: prefersReducedMotion ? 'auto' : 'smooth',
              block: 'start',
              inline: 'nearest',
            });
          }
        }, 100);

        return () => clearTimeout(timeoutId);
      } else {
        // Mark that we've loaded data once
        hasScrolledRef.current = true;
      }
    }
  }, [data.nodes.length, data.links.length]);

  useEffect(() => {
    if (!svgRef.current || !data || !data.nodes.length || !data.links.length) {
      console.warn('SankeyDiagram: Invalid or empty data provided', data);
      return;
    }

    const maxIndex = data.nodes.length - 1;
    const validLinks = data.links.filter((link) => {
      const isValid =
        link.source >= 0 &&
        link.source <= maxIndex &&
        link.target >= 0 &&
        link.target <= maxIndex;
      if (!isValid) {
        console.warn(
          `Invalid link: source=${link.source}, target=${link.target}, maxIndex=${maxIndex}`
        );
      }
      return isValid;
    });

    if (validLinks.length === 0) {
      console.warn('SankeyDiagram: No valid links after validation');
      return;
    }

    const svg = d3.select(svgRef.current);
    svg.selectAll('*').remove();

    const { width, height } = dimensions;

    const margin = { top: 20, bottom: 20 };
    const layoutHeight = height - margin.top - margin.bottom;

    const columns = data.steps || [];
    const sankeyGenerator = sankey<Node, Link>()
      .nodeWidth(20)
      .nodePadding(10)
      .iterations(32)
      // A node stands in its own step's column. Without steps the links place it.
      .nodeAlign((node, count) => {
        const column = columns.findIndex(({ step }) => step === node.step);
        return column === -1
          ? node.sourceLinks?.length
            ? node.depth || 0
            : count - 1
          : column;
      })
      .extent([
        [0, margin.top],
        [width, layoutHeight],
      ]);

    try {
      const { nodes, links } = sankeyGenerator({
        nodes: data.nodes.map((d) => ({ ...d })),
        links: validLinks.map((d) => ({ ...d })),
      });

      const firstColumn = nodes.filter((node) => node.depth === 0);

      const minY = nodes.reduce(
        (min, node) => Math.min(min, node.y0 ?? 0),
        Infinity
      );
      const maxY = nodes.reduce((max, node) => Math.max(max, node.y1 ?? 0), 0);
      const actualHeight = maxY - minY;

      let scale = 1;
      if (actualHeight > layoutHeight) {
        scale = layoutHeight / actualHeight;
      }

      nodes.forEach((node) => {
        node.y0 = margin.top + (node.y0! - margin.top) * scale;
        node.y1 = margin.top + (node.y1! - margin.top) * scale;
      });

      svg
        .attr('width', width)
        .attr('height', height)
        .attr('viewBox', `0 0 ${width} ${height}`);

      svg
        .append('g')
        .selectAll('path')
        .data(links)
        .enter()
        .append('path')
        .attr('d', sankeyLinkHorizontal())
        // Whose stream it is can be told as far as the first shared step.
        .attr('stroke', (d) => {
          const source = d.source as unknown as Node & { depth?: number };
          return source.depth === 0 && firstColumn.length > 1
            ? nodeColor(source)
            : firstColumn.length === 1 && columns.length > 0
              ? nodeColor(firstColumn[0])
              : '#999';
        })
        .attr('stroke-width', (d) => Math.max(1, (d.width || 1) * scale))
        .attr('fill', 'none')
        .attr('opacity', 0.5)
        .append('title')
        .text((d) => {
          const sourceNode = d.source as { index: number };
          const targetNode = d.target as { index: number };
          return `${nodeLabel(data.nodes[sourceNode.index])} → ${nodeLabel(
            data.nodes[targetNode.index]
          )}\n${visitorCount(d.value)}`;
        });

      svg
        .append('g')
        .selectAll('rect')
        .data(nodes)
        .enter()
        .append('rect')
        .attr('x', (d) => d.x0 ?? 0)
        .attr('y', (d) => d.y0 ?? 0)
        .attr('height', (d) => Math.max(0, (d.y1 ?? 0) - (d.y0 ?? 0)))
        .attr('width', sankeyGenerator.nodeWidth())
        .attr('fill', (d) => nodeColor(d))
        .append('title')
        .text((d) => `${nodeLabel(d)}\n${visitorCount(d.visitors)}`);

      svg
        .append('g')
        .selectAll('text')
        .data(nodes)
        .enter()
        .append('text')
        .attr('x', (d) => {
          const x0 = d.x0 ?? 0;
          return x0 < width / 2 ? x0 + sankeyGenerator.nodeWidth() + 5 : x0 - 5;
        })
        .attr('y', (d) => ((d.y0 ?? 0) + (d.y1 ?? 0)) / 2)
        .attr('dy', '0.35em')
        .attr('text-anchor', (d) => ((d.x0 ?? 0) < width / 2 ? 'start' : 'end'))
        .text((d) => nodeLabel(d))
        .style('font-size', needsCompression ? '10px' : '12px')
        .style('fill', '#333');
    } catch (error) {
      console.error('SankeyDiagram: Error generating Sankey diagram', error);
    }
  }, [data, dimensions]);

  const needsCompression = !isExpanded && dimensions.height > COMPRESSED_HEIGHT;
  const displayHeight = needsCompression
    ? COMPRESSED_HEIGHT
    : dimensions.height;

  const handleExpand = () => {
    setIsExpanded(!isExpanded);
  };

  return (
    <div ref={containerRef} className="relative w-full">
      <div className="mb-3 flex items-center justify-between">
        <div className="text-sm text-gray-600">
          {data.nodes.length} nodes • {data.links.length} connections
        </div>
        <button
          onClick={handleExpand}
          className="flex items-center space-x-1 rounded-md bg-gray-100 px-3 py-1 text-sm font-bold text-gray-700 transition-colors hover:bg-gray-200"
        >
          {isExpanded ? (
            <>
              <span>Compress view</span>
              <svg
                className="h-4 w-4"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M5 15l7-7 7 7"
                />
              </svg>
            </>
          ) : (
            <>
              <span>Expand diagram ({data.nodes.length} nodes)</span>
              <svg
                className="h-4 w-4"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M19 9l-7 7-7-7"
                />
              </svg>
            </>
          )}
        </button>
      </div>

      {needsCompression && (
        <div className="mb-2 rounded bg-amber-50 px-3 py-2 text-sm text-amber-800">
          <strong>Compressed view</strong> - click anywhere to expand!
        </div>
      )}

      {(data.steps?.length || 0) > 1 && (
        <div className="hidden justify-between gap-2 pb-2 text-sm font-bold text-gray-900 md:flex">
          {data.steps?.map(({ step, title }) => (
            <span key={step}>
              {title || (step === 0 ? 'Who they are' : '')}
            </span>
          ))}
        </div>
      )}

      <div
        className={`overflow-x-auto transition-all duration-300 md:overflow-visible ${
          needsCompression
            ? 'cursor-pointer hover:bg-gray-50 hover:shadow-md'
            : ''
        }`}
        style={{
          height: `${displayHeight}px`,
          overflowY: 'hidden',
        }}
        onClick={needsCompression ? handleExpand : undefined}
        role={needsCompression ? 'button' : undefined}
        tabIndex={needsCompression ? 0 : undefined}
        onKeyDown={
          needsCompression
            ? (e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  handleExpand();
                }
              }
            : undefined
        }
        aria-label={
          needsCompression ? 'Click to expand Sankey diagram' : undefined
        }
      >
        <svg
          ref={svgRef}
          width={dimensions.width}
          height={dimensions.height}
          style={{
            display: 'block',
            minWidth: `${dimensions.width}px`, // Ensure SVG itself doesn't shrink
            height: `${dimensions.height}px`,
            transform: needsCompression
              ? `scaleY(${displayHeight / dimensions.height})`
              : 'scaleY(1)',
            transformOrigin: 'top center',
          }}
          viewBox={`0 0 ${dimensions.width} ${dimensions.height}`}
          preserveAspectRatio="xMidYMid meet"
        ></svg>
      </div>

      <div className="mt-2 text-center text-xs text-gray-500 md:hidden">
        &larr; Scroll to see full journey map &rarr;
      </div>

      {isLoading && (
        <div className="absolute inset-0 flex items-center justify-center rounded bg-black bg-opacity-80">
          <div className="flex items-center space-x-2 text-white">
            <div className="h-6 w-6 animate-spin rounded-full border-2 border-white border-t-transparent"></div>
            <span className="text-sm font-bold">Loading...</span>
          </div>
        </div>
      )}
    </div>
  );
};

export default SankeyDiagram;
