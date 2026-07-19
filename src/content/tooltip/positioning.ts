import { TOOLTIP_OFFSET, TOOLTIP_MAX_WIDTH } from '../../shared/constants';
import type { SelectionPosition } from '../../shared/types';

interface TooltipPosition {
  top: number;
  left: number;
}

export function calculateTooltipPosition(
  selectionPos: SelectionPosition,
  tooltipEl: HTMLElement
): TooltipPosition {
  const viewportWidth = window.innerWidth;
  const viewportHeight = window.innerHeight;
  const scrollY = window.scrollY;
  const scrollX = window.scrollX;

  // Get tooltip dimensions
  const tooltipRect = tooltipEl.getBoundingClientRect();
  const tooltipWidth = Math.min(tooltipRect.width || TOOLTIP_MAX_WIDTH, TOOLTIP_MAX_WIDTH);
  const tooltipHeight = tooltipRect.height || 100;

  // Default: position below selection, centered horizontally
  let top = selectionPos.bottom + TOOLTIP_OFFSET;
  let left = selectionPos.left + (selectionPos.width / 2) - (tooltipWidth / 2);

  // Check if tooltip would go below viewport - flip to top
  const viewportBottom = scrollY + viewportHeight;
  if (top + tooltipHeight > viewportBottom - 20) {
    top = selectionPos.top - tooltipHeight - TOOLTIP_OFFSET;
  }

  // Ensure top is not above viewport
  if (top < scrollY + 10) {
    top = scrollY + 10;
  }

  // Constrain horizontally to viewport
  const maxLeft = scrollX + viewportWidth - tooltipWidth - 10;
  const minLeft = scrollX + 10;
  left = Math.max(minLeft, Math.min(left, maxLeft));

  return { top, left };
}
