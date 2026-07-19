import type { Message, MessageType, GetMeaningPayload, MeaningResponse, ModelStatus, ModelProgressPayload } from './types';
import type { UserInfo } from './firebase';

interface MessageResponseMap {
  GET_CONTEXTUAL_MEANING: MeaningResponse;
  INIT_MODEL: { success: boolean; error?: string };
  GET_MODEL_STATUS: ModelStatus;
  MODEL_STATUS_UPDATE: void;
  MODEL_PROGRESS: void;
  DELETE_MODEL: { success: boolean; error?: string };
  SWITCH_MODEL: { success: boolean; error?: string };
  SIGN_IN: { success: boolean; user?: UserInfo; error?: string };
  GET_DOWNLOADED_MODELS: Record<string, boolean>;
}

interface MessagePayloadMap {
  GET_CONTEXTUAL_MEANING: GetMeaningPayload;
  INIT_MODEL: { modelKey: string };
  GET_MODEL_STATUS: void;
  MODEL_STATUS_UPDATE: ModelStatus;
  MODEL_PROGRESS: ModelProgressPayload;
  DELETE_MODEL: { modelKey?: string };
  SWITCH_MODEL: { modelKey: string };
  SIGN_IN: void;
  GET_DOWNLOADED_MODELS: void;
}

export async function sendMessage<T extends MessageType>(
  type: T,
  payload?: MessagePayloadMap[T]
): Promise<MessageResponseMap[T]> {
  try {
    return await chrome.runtime.sendMessage({ type, payload });
  } catch (error) {
    // Convert "Extension context invalidated" to a friendlier error
    if (error instanceof Error) {
      const msg = error.message.toLowerCase();
      if (msg.includes('context invalidated') || msg.includes('extension context')) {
        throw new Error('Please reload this webpage');
      }
    }
    throw error;
  }
}

export function createMessage<T extends MessageType>(
  type: T,
  payload?: MessagePayloadMap[T]
): Message<MessagePayloadMap[T]> {
  return { type, payload };
}
