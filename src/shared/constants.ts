// Available models for user selection
export const MODELS = {
  'qwen-0.5b': {
    id: 'Qwen2-0.5B-Instruct-q4f16_1-MLC',
    name: 'Qwen2 0.5B',
    size: '~300MB',
    description: 'Smaller, faster downloads. Good for basic lookups.',
  },
  'smollm-1.7b': {
    id: 'SmolLM2-1.7B-Instruct-q4f16_1-MLC',
    name: 'SmolLM2 1.7B',
    size: '~900MB',
    description: 'Better quality responses. Recommended for complex text.',
  },
} as const;

export type ModelKey = keyof typeof MODELS;
export const DEFAULT_MODEL: ModelKey = 'qwen-0.5b';

export const SELECTION_DEBOUNCE_MS = 200;
export const MIN_SELECTION_LENGTH = 2;
export const MAX_CONTEXT_LENGTH = 300; // Keep context concise for faster inference

export const TOOLTIP_OFFSET = 8;
export const TOOLTIP_MAX_WIDTH = 400;
export const TOOLTIP_AUTO_HIDE_MS = 30000;

export const STORAGE_KEYS = {
  MODEL_STATUS: 'modelStatus',
  CACHE: 'meaningCache',
  SETTINGS: 'settings',
} as const;
