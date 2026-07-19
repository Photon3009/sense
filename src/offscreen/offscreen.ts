import { CreateMLCEngine, MLCEngine, deleteModelAllInfoInCache, hasModelInCache } from '@mlc-ai/web-llm';
import { MODELS, ModelKey } from '../shared/constants';
import type { Message, GetMeaningPayload, MeaningResponse, ExtractedContext } from '../shared/types';

// Note: chrome.storage is not available in offscreen documents
// Caching is handled by the service worker instead

let engine: MLCEngine | null = null;
let currentModelId: string | null = null;

function getModelId(modelKey: string): string {
  const model = MODELS[modelKey as ModelKey];
  return model?.id || MODELS['qwen-0.5b'].id;
}

type ChatMessage = { role: 'system' | 'user' | 'assistant'; content: string };

// System prompt establishes the task precisely and constrains the model's behavior.
const SYSTEM_PROMPT = `You explain what a specific term means AS IT IS USED in a given passage.
Rules:
- Give the precise, correct meaning of the term in this context. For technical terms, use the accurate technical definition - do not guess or generalize.
- Respond in ONE clear sentence. Start directly with the meaning - no preamble, no "In this context", no "This means", no restating the term.
- Base the meaning on how the term is actually used in the passage. Do not invent unrelated meanings.
- If the passage does not clarify it, give the term's most widely accepted meaning.`;

// Few-shot examples anchor both the output format and the "explain-as-used" behavior.
// Small models follow examples far more reliably than instructions alone.
const FEW_SHOT: ChatMessage[] = [
  {
    role: 'user',
    content: `TERM: "bank"\nPASSAGE: "We pulled the canoe onto the muddy bank and set up camp before sunset."`,
  },
  {
    role: 'assistant',
    content: `The sloping ground along the edge of a river or lake.`,
  },
  {
    role: 'user',
    content: `TERM: "regression"\nPASSAGE: "After the update, users reported a regression where the login button stopped responding."`,
  },
  {
    role: 'assistant',
    content: `A previously working feature that breaks again after a code change.`,
  },
];

function buildMessages(context: ExtractedContext): ChatMessage[] {
  const { selectedText, paragraph, surroundingText, nearbyHeadings, pageTitle, pageDomain } = context;

  // Prefer the fuller paragraph for grounding; fall back to surrounding sentences.
  const passage = (paragraph || surroundingText || '').slice(0, 600).trim();
  const section = nearbyHeadings?.length ? nearbyHeadings.slice(0, 3).join(' > ') : '';

  const contextLines = [
    passage ? `PASSAGE: "${passage}"` : '',
    section ? `SECTION: ${section}` : '',
    pageTitle ? `PAGE: ${pageTitle.slice(0, 80)}` : '',
    pageDomain ? `SITE: ${pageDomain}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  return [
    { role: 'system', content: SYSTEM_PROMPT },
    ...FEW_SHOT,
    { role: 'user', content: `TERM: "${selectedText}"\n${contextLines}` },
  ];
}

async function initModel(modelKey: string): Promise<{ success: boolean; error?: string }> {
  const modelId = getModelId(modelKey);

  // If same model is already loaded, return success
  if (engine && currentModelId === modelId) {
    return { success: true };
  }

  // Unload previous engine if exists
  if (engine) {
    try {
      await engine.unload();
    } catch {
      // Ignore unload errors
    }
    engine = null;
    currentModelId = null;
  }

  try {
    engine = await CreateMLCEngine(modelId, {
      initProgressCallback: (progress) => {
        const percent = Math.round(progress.progress * 100);
        chrome.runtime.sendMessage({
          type: 'MODEL_PROGRESS',
          payload: { progress: percent, text: progress.text },
        });
      },
    });

    currentModelId = modelId;

    chrome.runtime.sendMessage({
      type: 'MODEL_STATUS_UPDATE',
      payload: { loaded: true, loading: false, progress: 100, currentModel: modelKey },
    });

    return { success: true };
  } catch (error) {
    const errorMsg = error instanceof Error ? error.message : 'Failed to initialize model';

    chrome.runtime.sendMessage({
      type: 'MODEL_STATUS_UPDATE',
      payload: { loaded: false, loading: false, progress: 0, error: errorMsg },
    });

    return { success: false, error: errorMsg };
  }
}

// Report which models currently have weights cached in the browser.
async function getDownloadedModels(): Promise<Record<string, boolean>> {
  const result: Record<string, boolean> = {};
  for (const [key, model] of Object.entries(MODELS)) {
    try {
      result[key] = await hasModelInCache(model.id);
    } catch {
      result[key] = false;
    }
  }
  return result;
}

// Delete a single model's cached weights (modelKey given), or all models (no modelKey).
async function deleteModel(modelKey?: string): Promise<{ success: boolean; error?: string }> {
  try {
    if (modelKey) {
      const model = MODELS[modelKey as ModelKey];
      if (!model) {
        return { success: false, error: 'Unknown model' };
      }

      // Only unload the engine if the model being deleted is the one in memory.
      if (engine && currentModelId === model.id) {
        try {
          await engine.unload();
        } catch {
          // Ignore unload errors
        }
        engine = null;
        currentModelId = null;
      }

      await deleteModelAllInfoInCache(model.id);
      return { success: true };
    }

    // No modelKey: unload and delete everything.
    if (engine) {
      try {
        await engine.unload();
      } catch {
        // Ignore unload errors
      }
      engine = null;
    }

    for (const [, model] of Object.entries(MODELS)) {
      try {
        await deleteModelAllInfoInCache(model.id);
      } catch {
        // Model might not be cached, ignore
      }
    }

    currentModelId = null;
    return { success: true };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Failed to delete model',
    };
  }
}

async function getContextualMeaning(payload: GetMeaningPayload): Promise<MeaningResponse> {
  const { context } = payload;

  if (!engine) {
    return { meaning: '', error: 'Model not initialized' };
  }

  try {
    const response = await engine.chat.completions.create({
      messages: buildMessages(context),
      max_tokens: 90, // One focused sentence
      temperature: 0.2, // Low: definitions should be factual, not creative
      top_p: 0.9,
    });

    const meaning = response.choices[0]?.message?.content?.trim() || '';

    return { meaning };
  } catch (error) {
    return {
      meaning: '',
      error: error instanceof Error ? error.message : 'Failed to generate response',
    };
  }
}

// Handle messages from service worker
chrome.runtime.onMessage.addListener((message: Message, _sender, sendResponse) => {
  const { type, payload } = message;

  if (type === 'INIT_MODEL') {
    const initPayload = payload as { modelKey: string };
    initModel(initPayload.modelKey).then(sendResponse);
    return true;
  }

  if (type === 'DELETE_MODEL') {
    const p = payload as { modelKey?: string } | undefined;
    deleteModel(p?.modelKey).then(sendResponse);
    return true;
  }

  if (type === 'GET_DOWNLOADED_MODELS') {
    getDownloadedModels().then(sendResponse);
    return true;
  }

  if (type === 'GET_CONTEXTUAL_MEANING') {
    getContextualMeaning(payload as GetMeaningPayload).then(sendResponse);
    return true;
  }

  return false;
});

console.log('[Sense] Offscreen document loaded');
