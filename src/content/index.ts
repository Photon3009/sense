import { createSelectionListener, SelectionEvent } from './selection-listener';
import { extractContext } from './context-extractor';
import { createTooltip, Tooltip, TooltipState } from './tooltip/tooltip';
import { sendMessage } from '../shared/messaging';
import type { ModelStatus } from '../shared/types';

let tooltip: Tooltip | null = null;
let currentSelectionEvent: SelectionEvent | null = null;

function getTooltip(): Tooltip {
  if (!tooltip) {
    tooltip = createTooltip({
      onClose: () => {
        tooltip?.hide();
        currentSelectionEvent = null;
      },
      onInitModel: handleInitModel,
    });
  }
  return tooltip;
}

async function handleInitModel(): Promise<void> {
  try {
    tooltip?.updateState({ type: 'initializing', progress: 0, text: 'Starting model initialization...' });

    const response = await sendMessage('INIT_MODEL');

    if (!response.success) {
      tooltip?.updateState({ type: 'error', message: response.error || 'Failed to initialize model' });
      return;
    }

    // After successful init, retry getting meaning if we have a selection
    if (currentSelectionEvent) {
      await handleSelection(currentSelectionEvent);
    }
  } catch (error) {
    const message = isContextInvalidatedError(error)
      ? 'Please reload this webpage'
      : error instanceof Error ? error.message : 'Failed to initialize model';
    tooltip?.updateState({ type: 'error', message });
  }
}

function isContextInvalidatedError(error: unknown): boolean {
  if (error instanceof Error) {
    const msg = error.message.toLowerCase();
    return msg.includes('context invalidated') || msg.includes('extension context');
  }
  return false;
}

async function handleSelection(event: SelectionEvent): Promise<void> {
  currentSelectionEvent = event;
  const t = getTooltip();

  t.show(event.text, event.position);

  try {
    // First check model status
    const status = await sendMessage('GET_MODEL_STATUS');

    if (!status.loaded && !status.loading) {
      t.updateState({ type: 'init-required', status });
      return;
    }

    if (status.loading) {
      t.updateState({ type: 'initializing', progress: status.progress, text: 'Loading model...' });
      return;
    }

    // Model is loaded, get meaning
    const context = extractContext(event.range, event.text);
    const response = await sendMessage('GET_CONTEXTUAL_MEANING', { context });

    if (response.error) {
      t.updateState({ type: 'error', message: response.error });
    } else {
      t.updateState({ type: 'result', meaning: response.meaning, cached: response.cached });
    }
  } catch (error) {
    const message = isContextInvalidatedError(error)
      ? 'Please reload this webpage'
      : error instanceof Error ? error.message : 'Something went wrong';
    t.updateState({ type: 'error', message });
  }
}

function handleSelectionClear(): void {
  tooltip?.hide();
  currentSelectionEvent = null;
}

// Listen for model progress updates from background
chrome.runtime.onMessage.addListener((message) => {
  if (message.type === 'MODEL_PROGRESS' && tooltip) {
    tooltip.updateState({
      type: 'initializing',
      progress: message.payload.progress,
      text: message.payload.text,
    });
  }

  if (message.type === 'MODEL_STATUS_UPDATE' && tooltip && currentSelectionEvent) {
    const status = message.payload as ModelStatus;
    if (status.loaded) {
      // Model finished loading, retry the current selection
      handleSelection(currentSelectionEvent);
    } else if (status.error) {
      tooltip.updateState({ type: 'error', message: status.error });
    }
  }
});

// Initialize selection listener
createSelectionListener((event) => {
  if (event) {
    handleSelection(event);
  } else {
    handleSelectionClear();
  }
});

console.log('[Sense] Content script loaded');
