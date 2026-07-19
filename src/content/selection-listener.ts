import { SELECTION_DEBOUNCE_MS, MIN_SELECTION_LENGTH, STORAGE_KEYS } from '../shared/constants';
import type { SelectionPosition, ModifierKey, Settings } from '../shared/types';

export interface SelectionEvent {
  text: string;
  position: SelectionPosition;
  range: Range;
}

type SelectionCallback = (event: SelectionEvent | null) => void;

async function getModifierKeySetting(): Promise<ModifierKey> {
  try {
    const result = await chrome.storage.local.get(STORAGE_KEYS.SETTINGS);
    const settings: Settings = result[STORAGE_KEYS.SETTINGS] || { modifierKey: 'none' };
    return settings.modifierKey;
  } catch {
    return 'none';
  }
}

function isModifierKeyPressed(event: MouseEvent, modifierKey: ModifierKey): boolean {
  switch (modifierKey) {
    case 'alt':
      return event.altKey;
    case 'ctrl':
      return event.ctrlKey;
    case 'shift':
      return event.shiftKey;
    case 'none':
    default:
      return true; // No modifier required
  }
}

export function createSelectionListener(callback: SelectionCallback): () => void {
  let debounceTimer: ReturnType<typeof setTimeout> | null = null;
  let isSelecting = false;
  let lastMouseEvent: MouseEvent | null = null;

  const handleSelectStart = () => {
    isSelecting = true;
  };

  const handleMouseUp = (event: MouseEvent) => {
    if (!isSelecting) return;
    isSelecting = false;
    lastMouseEvent = event;

    // Clear any pending debounce
    if (debounceTimer) {
      clearTimeout(debounceTimer);
    }

    debounceTimer = setTimeout(async () => {
      const selection = window.getSelection();

      if (!selection || selection.isCollapsed) {
        callback(null);
        return;
      }

      const text = selection.toString().trim();

      if (text.length < MIN_SELECTION_LENGTH) {
        callback(null);
        return;
      }

      // Check if click was inside our tooltip (don't trigger on tooltip clicks)
      const target = lastMouseEvent?.target as HTMLElement;
      if (target?.closest('#sense-tooltip-host')) {
        return;
      }

      // Check if required modifier key is pressed
      const modifierKey = await getModifierKeySetting();
      if (lastMouseEvent && !isModifierKeyPressed(lastMouseEvent, modifierKey)) {
        return; // Modifier key not pressed, don't show tooltip
      }

      const range = selection.getRangeAt(0);
      const rect = range.getBoundingClientRect();

      const position: SelectionPosition = {
        top: rect.top + window.scrollY,
        left: rect.left + window.scrollX,
        bottom: rect.bottom + window.scrollY,
        right: rect.right + window.scrollX,
        width: rect.width,
        height: rect.height,
      };

      callback({ text, position, range });
    }, SELECTION_DEBOUNCE_MS);
  };

  const handleKeyDown = (event: KeyboardEvent) => {
    // Dismiss on Escape
    if (event.key === 'Escape') {
      callback(null);
    }
  };

  document.addEventListener('selectstart', handleSelectStart);
  document.addEventListener('mouseup', handleMouseUp);
  document.addEventListener('keydown', handleKeyDown);

  // Return cleanup function
  return () => {
    if (debounceTimer) {
      clearTimeout(debounceTimer);
    }
    document.removeEventListener('selectstart', handleSelectStart);
    document.removeEventListener('mouseup', handleMouseUp);
    document.removeEventListener('keydown', handleKeyDown);
  };
}
