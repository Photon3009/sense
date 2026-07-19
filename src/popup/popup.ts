import { sendMessage } from '../shared/messaging';
import { MODELS, ModelKey } from '../shared/constants';
import type { ModelStatus } from '../shared/types';
import { requestSignIn, onAuthChange, type UserInfo } from '../shared/firebase';

const statusDot = document.getElementById('status-dot') as HTMLElement;
const statusText = document.getElementById('status-text') as HTMLElement;
const modelSelectSection = document.getElementById('model-select-section') as HTMLElement;
const initBtn = document.getElementById('init-btn') as HTMLButtonElement;
const progressSection = document.getElementById('progress-section') as HTMLElement;
const progressFill = document.getElementById('progress-fill') as HTMLElement;
const progressPercent = document.getElementById('progress-percent') as HTMLElement;
const progressText = document.getElementById('progress-text') as HTMLElement;
const cancelDownloadBtn = document.getElementById('cancel-download-btn') as HTMLButtonElement;
const readySection = document.getElementById('ready-section') as HTMLElement;
const currentModelName = document.getElementById('current-model-name') as HTMLElement;
const switchModelBtn = document.getElementById('switch-model-btn') as HTMLButtonElement;
const deleteModelBtn = document.getElementById('delete-model-btn') as HTMLButtonElement;
const sidepanelBtn = document.getElementById('sidepanel-btn') as HTMLButtonElement;

// Auth elements
const authSection = document.getElementById('auth-section') as HTMLElement;
const mainContent = document.getElementById('main-content') as HTMLElement;
const googleSigninBtn = document.getElementById('google-signin-btn') as HTMLButtonElement;

// Track if user is logged in
let isLoggedIn = false;

// Track the currently active model key (for the ready-screen "Remove" button)
let activeModelKey: ModelKey | undefined;

function getSelectedModel(): ModelKey {
  const selected = document.querySelector('input[name="model"]:checked') as HTMLInputElement;
  return (selected?.value as ModelKey) || 'qwen-0.5b';
}

function getModelDisplayName(modelKey: string | undefined): string {
  if (!modelKey) return 'Unknown';
  for (const [key, model] of Object.entries(MODELS)) {
    if (key === modelKey || model.id === modelKey) {
      return `${model.name} (${model.size})`;
    }
  }
  return modelKey;
}

function updateUI(status: ModelStatus): void {
  // Only update UI if logged in
  if (!isLoggedIn) return;

  // Hide all sections
  modelSelectSection.style.display = 'none';
  progressSection.style.display = 'none';
  readySection.style.display = 'none';

  // Reset status dot
  statusDot.classList.remove('ready', 'loading', 'error');

  if (status.loaded) {
    statusDot.classList.add('ready');
    statusText.textContent = 'Model ready';
    readySection.style.display = 'block';
    currentModelName.textContent = getModelDisplayName(status.currentModel);
    activeModelKey = status.currentModel as ModelKey | undefined;
  } else if (status.loading) {
    statusDot.classList.add('loading');
    statusText.textContent = 'Loading model...';
    progressSection.style.display = 'block';
    progressFill.style.width = `${status.progress}%`;
    progressPercent.textContent = `${Math.round(status.progress)}%`;
    progressText.textContent = 'Downloading...';
  } else if (status.error) {
    statusDot.classList.add('error');
    statusText.textContent = `Error: ${status.error}`;
    modelSelectSection.style.display = 'block';
    refreshInstalledModels();
  } else {
    statusText.textContent = 'No model loaded';
    modelSelectSection.style.display = 'block';
    refreshInstalledModels();
  }
}

async function checkStatus(): Promise<void> {
  // Only check status if logged in
  if (!isLoggedIn) return;

  try {
    const status = await sendMessage('GET_MODEL_STATUS');
    updateUI(status);
  } catch (error) {
    statusText.textContent = 'Unable to check status';
    modelSelectSection.style.display = 'block';
  }
}

async function handleInit(): Promise<void> {
  const selectedModel = getSelectedModel();
  initBtn.disabled = true;
  initBtn.textContent = 'Initializing...';

  try {
    updateUI({ loaded: false, loading: true, progress: 0 });

    const result = await sendMessage('INIT_MODEL', { modelKey: selectedModel });

    if (result.success) {
      updateUI({ loaded: true, loading: false, progress: 100, currentModel: selectedModel });
    } else {
      updateUI({ loaded: false, loading: false, progress: 0, error: result.error });
    }
  } catch (error) {
    updateUI({
      loaded: false,
      loading: false,
      progress: 0,
      error: error instanceof Error ? error.message : 'Initialization failed',
    });
  } finally {
    initBtn.disabled = false;
    initBtn.textContent = 'Download & Initialize';
  }
}

async function handleSwitchModel(): Promise<void> {
  // Show model selection
  readySection.style.display = 'none';
  modelSelectSection.style.display = 'block';
  statusText.textContent = 'Select a new model';
  statusDot.classList.remove('ready');
  refreshInstalledModels();
}

// Show "Installed" badges and per-model delete buttons based on what's cached locally.
async function refreshInstalledModels(): Promise<void> {
  let downloaded: Record<string, boolean> = {};
  try {
    downloaded = await sendMessage('GET_DOWNLOADED_MODELS');
  } catch {
    // If we can't determine, leave badges/buttons hidden
  }

  for (const key of Object.keys(MODELS)) {
    const installed = !!downloaded[key];
    const badge = document.querySelector(`[data-installed="${key}"]`) as HTMLElement | null;
    const delBtn = document.querySelector(`[data-delete="${key}"]`) as HTMLElement | null;
    if (badge) badge.style.display = installed ? 'inline-block' : 'none';
    if (delBtn) delBtn.style.display = installed ? 'inline-block' : 'none';
  }
}

async function handleDeleteSpecificModel(modelKey: ModelKey, btn: HTMLButtonElement): Promise<void> {
  const name = getModelDisplayName(modelKey);
  if (!confirm(`Delete the downloaded files for ${name}? You can re-download it later.`)) {
    return;
  }

  btn.disabled = true;
  const original = btn.textContent;
  btn.textContent = 'Deleting...';

  try {
    const result = await sendMessage('DELETE_MODEL', { modelKey });
    if (!result.success) {
      alert('Failed to delete model: ' + (result.error || 'Unknown error'));
    }
  } catch {
    alert('Failed to delete model');
  } finally {
    btn.disabled = false;
    btn.textContent = original;
    await refreshInstalledModels();
    // If we deleted the active model, refresh overall status too.
    await checkStatus();
  }
}

async function handleDeleteModel(): Promise<void> {
  if (!confirm('This will remove the downloaded model from your browser. You can re-download it later. Continue?')) {
    return;
  }

  deleteModelBtn.disabled = true;
  deleteModelBtn.textContent = 'Removing...';

  try {
    // Remove only the active model; other downloaded models are kept.
    const result = await sendMessage('DELETE_MODEL', { modelKey: activeModelKey });

    if (result.success) {
      updateUI({ loaded: false, loading: false, progress: 0 });
      statusText.textContent = 'Model removed';
    } else {
      alert('Failed to remove model: ' + (result.error || 'Unknown error'));
    }
  } catch (error) {
    alert('Failed to remove model');
  } finally {
    deleteModelBtn.disabled = false;
    deleteModelBtn.textContent = 'Remove Model';
  }
}

function openSidePanel(): void {
  chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
    if (tabs[0]?.id) {
      chrome.sidePanel.open({ tabId: tabs[0].id });
      window.close();
    }
  });
}

async function handleCancelDownload(): Promise<void> {
  try {
    await sendMessage('DELETE_MODEL');
    updateUI({ loaded: false, loading: false, progress: 0 });
    statusText.textContent = 'Download cancelled';
    initBtn.disabled = false;
    initBtn.textContent = 'Download & Initialize';
  } catch (error) {
    console.error('[Sense] Failed to cancel download:', error);
  }
}

// Listen for progress updates
chrome.runtime.onMessage.addListener((message) => {
  // Only process messages if logged in
  if (!isLoggedIn) return;

  if (message.type === 'MODEL_PROGRESS') {
    const { progress, text } = message.payload;

    // Make sure progress section is visible
    if (progressSection.style.display === 'none') {
      modelSelectSection.style.display = 'none';
      readySection.style.display = 'none';
      progressSection.style.display = 'block';
      statusDot.classList.remove('ready', 'error');
      statusDot.classList.add('loading');
      statusText.textContent = 'Loading model...';
    }

    progressFill.style.width = `${progress}%`;
    progressPercent.textContent = `${Math.round(progress)}%`;
    progressText.textContent = text || 'Downloading...';
  }

  if (message.type === 'MODEL_STATUS_UPDATE') {
    updateUI(message.payload);
  }
});

// Auth functions
function updateAuthUI(user: UserInfo | null): void {
  if (user) {
    // User is signed in - show main content directly (no user info in popup)
    isLoggedIn = true;
    authSection.style.display = 'none';
    mainContent.style.display = 'block';

    // Check model status after login
    checkStatus();
  } else {
    // User is signed out - show auth section only
    isLoggedIn = false;
    authSection.style.display = 'block';
    mainContent.style.display = 'none';
  }
}

async function handleGoogleSignIn(): Promise<void> {
  googleSigninBtn.disabled = true;
  googleSigninBtn.textContent = 'Signing in...';

  try {
    const user = await requestSignIn();
    updateAuthUI(user);
  } catch (error) {
    console.error('[Sense] Sign in failed:', error);
    alert('Sign in failed. Please try again.');
  } finally {
    googleSigninBtn.disabled = false;
    googleSigninBtn.innerHTML = `
      <svg viewBox="0 0 24 24" width="18" height="18">
        <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
        <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
        <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"/>
        <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/>
      </svg>
      Continue with Google
    `;
  }
}

// Event listeners
initBtn.addEventListener('click', handleInit);
switchModelBtn.addEventListener('click', handleSwitchModel);
deleteModelBtn.addEventListener('click', handleDeleteModel);
sidepanelBtn.addEventListener('click', openSidePanel);
cancelDownloadBtn.addEventListener('click', handleCancelDownload);
googleSigninBtn.addEventListener('click', handleGoogleSignIn);

// Per-model delete buttons live inside the radio labels; stop the click from selecting the radio.
modelSelectSection.addEventListener('click', (e) => {
  const btn = (e.target as HTMLElement).closest('[data-delete]') as HTMLButtonElement | null;
  if (!btn) return;
  e.preventDefault();
  e.stopPropagation();
  handleDeleteSpecificModel(btn.dataset.delete as ModelKey, btn);
});

// Listen for auth state changes
onAuthChange(updateAuthUI);
