import type { Message, ModelStatus, GetMeaningPayload, MeaningResponse } from '../shared/types';
import { getCachedMeaning, setCachedMeaning } from '../shared/storage';
import { STORAGE_KEYS } from '../shared/constants';
import { signInWithGoogle } from '../shared/firebase';

let modelStatus: ModelStatus = {
  loaded: false,
  loading: false,
  progress: 0,
  currentModel: undefined,
};

// Keep track of offscreen document
let creatingOffscreen: Promise<void> | null = null;

// Keep service worker alive when model is loaded
function startKeepAlive(): void {
  // Keep service worker alive by periodically checking status
  // This prevents the service worker from shutting down and losing the offscreen document
  if (!chrome.runtime) return;

  // Send a message to self every 20 seconds to keep alive
  chrome.alarms.create('keepAlive', { periodInMinutes: 0.33 }); // ~20 seconds
}

function stopKeepAlive(): void {
  chrome.alarms.clear('keepAlive');
}

// Listen for keep-alive alarm
chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === 'keepAlive' && modelStatus.loaded) {
    // Just accessing runtime keeps the service worker alive
    console.log('[Sense] Keep-alive ping');
  }
});

// Persist model status to storage
async function saveModelStatus(): Promise<void> {
  try {
    await chrome.storage.local.set({ [STORAGE_KEYS.MODEL_STATUS]: modelStatus });
  } catch (error) {
    console.error('[Sense] Failed to save model status:', error);
  }
}

// Restore model status from storage on startup
async function restoreModelStatus(): Promise<void> {
  try {
    const result = await chrome.storage.local.get(STORAGE_KEYS.MODEL_STATUS);
    const savedStatus = result[STORAGE_KEYS.MODEL_STATUS] as ModelStatus | undefined;

    if (savedStatus && savedStatus.currentModel) {
      // Check if offscreen document still exists (model still in memory)
      const existingContexts = await chrome.runtime.getContexts({
        contextTypes: [chrome.runtime.ContextType.OFFSCREEN_DOCUMENT],
      });

      if (existingContexts.length > 0 && savedStatus.loaded) {
        // Offscreen document exists and model was loaded - restore full status
        modelStatus = savedStatus;
        console.log('[Sense] Restored model status:', modelStatus.currentModel);
        startKeepAlive(); // Restart keep-alive for restored model
      } else {
        // Offscreen document closed or model wasn't fully loaded
        console.log('[Sense] Model needs reinitialization:', savedStatus.currentModel);

        // Auto-reinitialize the model if it was previously loaded
        if (savedStatus.loaded && savedStatus.currentModel) {
          // Immediately set loading state to prevent "model not loaded" message
          modelStatus = {
            loaded: false,
            loading: true,
            progress: 0,
            currentModel: savedStatus.currentModel,
          };
          console.log('[Sense] Auto-reinitializing model...');

          // Start reinitialization in background
          handleInitModel(savedStatus.currentModel).then(() => {
            console.log('[Sense] Auto-reinitialization complete');
            // Broadcast the updated status to all tabs
            broadcastToTabs({ type: 'MODEL_STATUS_UPDATE', payload: modelStatus });
          }).catch((error) => {
            console.error('[Sense] Auto-reinitialization failed:', error);
            // Broadcast error state
            broadcastToTabs({ type: 'MODEL_STATUS_UPDATE', payload: modelStatus });
          });
        } else {
          // Model wasn't loaded or no model key saved
          modelStatus = {
            loaded: false,
            loading: false,
            progress: 0,
            currentModel: savedStatus.currentModel,
          };
        }
      }
    }
  } catch (error) {
    console.error('[Sense] Failed to restore model status:', error);
  }
}

// Initialize on service worker start
restoreModelStatus();

async function ensureOffscreen(): Promise<void> {
  // Check if already exists
  const existingContexts = await chrome.runtime.getContexts({
    contextTypes: [chrome.runtime.ContextType.OFFSCREEN_DOCUMENT],
  });

  if (existingContexts.length > 0) {
    return;
  }

  // Create if needed, but only once
  if (creatingOffscreen) {
    await creatingOffscreen;
    return;
  }

  creatingOffscreen = chrome.offscreen.createDocument({
    url: 'offscreen/offscreen.html',
    reasons: [chrome.offscreen.Reason.WORKERS],
    justification: 'Run WebLLM inference with WebGPU for local AI processing',
  });

  await creatingOffscreen;
  creatingOffscreen = null;
}

async function closeOffscreen(): Promise<void> {
  const existingContexts = await chrome.runtime.getContexts({
    contextTypes: [chrome.runtime.ContextType.OFFSCREEN_DOCUMENT],
  });

  if (existingContexts.length > 0) {
    await chrome.offscreen.closeDocument();
  }
}

async function sendToOffscreen<T>(message: Message): Promise<T> {
  await ensureOffscreen();
  return chrome.runtime.sendMessage(message);
}

async function broadcastToTabs(message: Message): Promise<void> {
  const tabs = await chrome.tabs.query({});
  for (const tab of tabs) {
    if (tab.id) {
      try {
        await chrome.tabs.sendMessage(tab.id, message);
      } catch {
        // Tab might not have content script
      }
    }
  }
}

// Handle messages from content scripts
chrome.runtime.onMessage.addListener((message: Message, sender, sendResponse) => {
  const { type, payload } = message;

  // Messages from offscreen document
  if (type === 'MODEL_PROGRESS') {
    const { progress, text } = payload as { progress: number; text: string };
    modelStatus.progress = progress;
    broadcastToTabs({ type: 'MODEL_PROGRESS', payload: { progress, text } });
    return false;
  }

  if (type === 'MODEL_STATUS_UPDATE') {
    const status = payload as ModelStatus;
    modelStatus = { ...modelStatus, ...status };
    saveModelStatus(); // Persist status change
    broadcastToTabs({ type: 'MODEL_STATUS_UPDATE', payload: modelStatus });
    return false;
  }

  // Messages from content scripts and popup
  if (type === 'GET_MODEL_STATUS') {
    sendResponse(modelStatus);
    return false;
  }

  if (type === 'INIT_MODEL') {
    const initPayload = payload as { modelKey: string };
    handleInitModel(initPayload.modelKey)
      .then((result) => sendResponse(result))
      .catch((error) => sendResponse({ success: false, error: error.message }));
    return true;
  }

  if (type === 'DELETE_MODEL') {
    const p = payload as { modelKey?: string } | undefined;
    handleDeleteModel(p?.modelKey)
      .then((result) => sendResponse(result))
      .catch((error) => sendResponse({ success: false, error: error.message }));
    return true;
  }

  if (type === 'GET_DOWNLOADED_MODELS') {
    sendToOffscreen({ type: 'GET_DOWNLOADED_MODELS' })
      .then((result) => sendResponse(result))
      .catch(() => sendResponse({}));
    return true;
  }

  if (type === 'GET_CONTEXTUAL_MEANING') {
    handleGetMeaning(payload as GetMeaningPayload)
      .then((result) => sendResponse(result))
      .catch((error) => sendResponse({ error: error.message }));
    return true;
  }

  // Run the OAuth flow here in the service worker so it survives the popup closing.
  if (type === 'SIGN_IN') {
    signInWithGoogle()
      .then((user) => sendResponse({ success: true, user }))
      .catch((error) => sendResponse({ success: false, error: error.message }));
    return true;
  }

  return false;
});

async function handleInitModel(modelKey: string): Promise<{ success: boolean; error?: string }> {
  // If switching models, close current offscreen and reset
  if (modelStatus.loaded && modelStatus.currentModel !== modelKey) {
    await closeOffscreen();
    modelStatus.loaded = false;
    modelStatus.currentModel = undefined;
  }

  if (modelStatus.loaded && modelStatus.currentModel === modelKey) {
    return { success: true };
  }

  if (modelStatus.loading) {
    return { success: true }; // Already loading
  }

  modelStatus.loading = true;
  modelStatus.progress = 0;
  modelStatus.currentModel = modelKey;

  try {
    const result = await sendToOffscreen<{ success: boolean; error?: string }>({
      type: 'INIT_MODEL',
      payload: { modelKey },
    });

    if (result.success) {
      modelStatus.loaded = true;
      modelStatus.loading = false;
      modelStatus.progress = 100;
      modelStatus.error = undefined;
      startKeepAlive(); // Start keep-alive when model is loaded
    } else {
      modelStatus.loading = false;
      modelStatus.error = result.error;
      modelStatus.currentModel = undefined;
    }

    await saveModelStatus(); // Persist after init completes
    return result;
  } catch (error) {
    modelStatus.loading = false;
    modelStatus.currentModel = undefined;
    modelStatus.error = error instanceof Error ? error.message : 'Unknown error';
    await saveModelStatus(); // Persist error state
    return { success: false, error: modelStatus.error };
  }
}

async function handleDeleteModel(modelKey?: string): Promise<{ success: boolean; error?: string }> {
  // "Active" delete = no modelKey (delete all) or deleting the currently loaded model.
  // Deleting a different, non-active model must leave the loaded model untouched.
  const deletingActive = !modelKey || modelKey === modelStatus.currentModel;

  try {
    if (deletingActive) {
      // Stop keep-alive and unload the model from memory before clearing its cache.
      stopKeepAlive();
      await closeOffscreen();
    }

    // Clear model cache from browser storage (sendToOffscreen recreates the doc if needed).
    const result = await sendToOffscreen<{ success: boolean; error?: string }>({
      type: 'DELETE_MODEL',
      payload: { modelKey },
    });

    if (deletingActive) {
      modelStatus = {
        loaded: false,
        loading: false,
        progress: 0,
        currentModel: undefined,
      };
      await closeOffscreen();
      await saveModelStatus(); // Persist deleted state
    }

    return result;
  } catch (error) {
    if (deletingActive) {
      // Even if cache deletion fails, reset status (model is unloaded from memory at least).
      stopKeepAlive();
      modelStatus = {
        loaded: false,
        loading: false,
        progress: 0,
        currentModel: undefined,
      };
      await saveModelStatus();
    }
    return { success: true };
  }
}

async function handleGetMeaning(payload: GetMeaningPayload): Promise<MeaningResponse> {
  if (!modelStatus.loaded) {
    return { meaning: '', error: 'Model not loaded' };
  }

  const { context } = payload;

  // Check cache first (in service worker where chrome.storage is available)
  try {
    const cached = await getCachedMeaning(context.selectedText, context.surroundingText);
    if (cached) {
      return cached;
    }
  } catch {
    // Cache miss or error, continue to get fresh meaning
  }

  try {
    const result = await sendToOffscreen<MeaningResponse>({
      type: 'GET_CONTEXTUAL_MEANING',
      payload,
    });

    // Cache the result if successful
    if (result.meaning && !result.error) {
      try {
        await setCachedMeaning(context.selectedText, context.surroundingText, result.meaning);
      } catch {
        // Ignore cache write errors
      }
    }

    return result;
  } catch (error) {
    return {
      meaning: '',
      error: error instanceof Error ? error.message : 'Failed to get meaning',
    };
  }
}

console.log('[Sense] Service worker loaded');
