export interface ExtractedContext {
  selectedText: string;
  surroundingText: string;
  paragraph: string;
  pageTitle: string;
  pageUrl: string;
  pageDomain: string;
  nearbyHeadings: string[];
}

export interface SelectionPosition {
  top: number;
  left: number;
  bottom: number;
  right: number;
  width: number;
  height: number;
}

export interface MeaningResponse {
  meaning: string;
  cached?: boolean;
  error?: string;
}

export interface ModelStatus {
  loaded: boolean;
  loading: boolean;
  progress: number;
  currentModel?: string;
  error?: string;
}

export type MessageType =
  | 'GET_CONTEXTUAL_MEANING'
  | 'INIT_MODEL'
  | 'GET_MODEL_STATUS'
  | 'MODEL_STATUS_UPDATE'
  | 'MODEL_PROGRESS'
  | 'DELETE_MODEL'
  | 'SWITCH_MODEL'
  | 'SIGN_IN'
  | 'GET_DOWNLOADED_MODELS';

export interface Message<T = unknown> {
  type: MessageType;
  payload?: T;
}

export interface GetMeaningPayload {
  context: ExtractedContext;
}

export interface ModelProgressPayload {
  progress: number;
  text: string;
}

export type ModifierKey = 'none' | 'alt' | 'ctrl' | 'shift';

export interface Settings {
  modifierKey: ModifierKey;
}
