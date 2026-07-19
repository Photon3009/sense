import { sendMessage } from '../shared/messaging';
import { STORAGE_KEYS, MODELS, ModelKey } from '../shared/constants';
import type { ModelStatus, Settings, ModifierKey } from '../shared/types';
import { requestSignIn, signOut, onAuthChange, type UserInfo } from '../shared/firebase';

// DOM Elements
const statusIndicator = document.getElementById('status-indicator') as HTMLElement;
const statusMessage = document.getElementById('status-message') as HTMLElement;
const loadingSection = document.getElementById('loading-section') as HTMLElement;
const loadingPercent = document.getElementById('loading-percent') as HTMLElement;
const loadingProgressFill = document.getElementById('loading-progress-fill') as HTMLElement;
const loadingText = document.getElementById('loading-text') as HTMLElement;
const cancelDownloadBtn = document.getElementById('cancel-download-btn') as HTMLButtonElement;
const notLoadedSection = document.getElementById('not-loaded-section') as HTMLElement;
const openPopupBtn = document.getElementById('open-popup-btn') as HTMLButtonElement;
const welcomeSection = document.getElementById('welcome-section') as HTMLElement;
const welcomeModelName = document.getElementById('welcome-model-name') as HTMLElement;
const historySection = document.getElementById('history-section') as HTMLElement;
const historyList = document.getElementById('history-list') as HTMLElement;
const clearHistoryBtn = document.getElementById('clear-history-btn') as HTMLButtonElement;
const modifierKeySelect = document.getElementById('modifier-key-select') as HTMLSelectElement;

// Auth elements
const authSection = document.getElementById('auth-section') as HTMLElement;
const mainContent = document.getElementById('main-content') as HTMLElement;
const userProfile = document.getElementById('user-profile') as HTMLElement;
const userAvatar = document.getElementById('user-avatar') as HTMLImageElement;
const userCardAvatar = document.getElementById('user-card-avatar') as HTMLImageElement;
const userCardName = document.getElementById('user-card-name') as HTMLElement;
const userCardEmail = document.getElementById('user-card-email') as HTMLElement;
const googleSigninBtn = document.getElementById('google-signin-btn') as HTMLButtonElement;
const signoutBtn = document.getElementById('signout-btn') as HTMLButtonElement;

interface CacheEntry {
  key: string;
  meaning: string;
  timestamp: number;
}

let currentStatus: ModelStatus = {
  loaded: false,
  loading: false,
  progress: 0,
};

// Track if user is logged in
let isLoggedIn = false;

function hideAllSections(): void {
  loadingSection.style.display = 'none';
  notLoadedSection.style.display = 'none';
  welcomeSection.style.display = 'none';
  historySection.style.display = 'none';
}

function getModelDisplayName(modelKey: string | undefined): string {
  if (!modelKey) return '-';
  const model = MODELS[modelKey as ModelKey];
  return model?.name || modelKey;
}

function updateUI(status: ModelStatus, hasHistory: boolean): void {
  // Only update if logged in
  if (!isLoggedIn) return;

  currentStatus = status;

  // Update status indicator
  statusIndicator.classList.remove('ready', 'loading', 'error');

  if (status.loaded) {
    statusIndicator.classList.add('ready');
    statusMessage.textContent = 'Ready - select text on any page';
  } else if (status.loading) {
    statusIndicator.classList.add('loading');
    statusMessage.textContent = 'Downloading model...';
  } else if (status.error) {
    statusIndicator.classList.add('error');
    statusMessage.textContent = `Error: ${status.error}`;
  } else {
    statusMessage.textContent = 'Model not loaded';
  }

  // Hide all sections first
  hideAllSections();

  // Show appropriate section based on state
  if (status.loading) {
    loadingSection.style.display = 'block';
    loadingPercent.textContent = `${Math.round(status.progress)}%`;
    loadingProgressFill.style.width = `${status.progress}%`;
  } else if (status.loaded) {
    // Model is ready - show welcome or history
    if (hasHistory) {
      historySection.style.display = 'block';
    } else {
      welcomeSection.style.display = 'block';
      welcomeModelName.textContent = getModelDisplayName(status.currentModel);
    }
  } else {
    // Model not loaded
    notLoadedSection.style.display = 'block';
  }
}

function updateLoadingProgress(progress: number, text: string): void {
  loadingPercent.textContent = `${progress}%`;
  loadingProgressFill.style.width = `${progress}%`;
  loadingText.textContent = text || 'Downloading...';
}

function formatTimestamp(timestamp: number): string {
  const date = new Date(timestamp);
  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  const diffMins = Math.floor(diffMs / 60000);

  if (diffMins < 1) return 'Just now';
  if (diffMins < 60) return `${diffMins} min ago`;
  if (diffMins < 1440) return `${Math.floor(diffMins / 60)} hours ago`;
  return date.toLocaleDateString();
}

function parseKey(key: string): { text: string; context: string } {
  const [text, context] = key.split('::');
  return { text: text || '', context: context || '' };
}

function escapeHtml(text: string): string {
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

async function loadHistory(): Promise<boolean> {
  try {
    const result = await chrome.storage.local.get(STORAGE_KEYS.CACHE);
    const cache: CacheEntry[] = result[STORAGE_KEYS.CACHE] || [];

    if (cache.length === 0) {
      return false;
    }

    historyList.innerHTML = cache
      .slice(0, 20)
      .map((entry) => {
        const { text } = parseKey(entry.key);
        return `
          <div class="history-item">
            <div class="history-item-text">${escapeHtml(text)}</div>
            <div class="history-item-meaning">${escapeHtml(entry.meaning)}</div>
            <div class="history-item-meta">${formatTimestamp(entry.timestamp)}</div>
          </div>
        `;
      })
      .join('');

    return true;
  } catch (error) {
    console.error('[Sense] Failed to load history:', error);
    return false;
  }
}

async function clearHistory(): Promise<void> {
  try {
    await chrome.storage.local.remove(STORAGE_KEYS.CACHE);
    historyList.innerHTML = '';
    // Refresh UI
    const hasHistory = await loadHistory();
    updateUI(currentStatus, hasHistory);
  } catch (error) {
    console.error('[Sense] Failed to clear history:', error);
  }
}

async function cancelDownload(): Promise<void> {
  try {
    await sendMessage('DELETE_MODEL');
    const hasHistory = await loadHistory();
    updateUI({ loaded: false, loading: false, progress: 0 }, hasHistory);
  } catch (error) {
    console.error('[Sense] Failed to cancel download:', error);
  }
}

async function checkStatusAndUpdate(): Promise<void> {
  // Only check if logged in
  if (!isLoggedIn) return;

  try {
    const status = await sendMessage('GET_MODEL_STATUS');
    const hasHistory = await loadHistory();
    updateUI(status, hasHistory);
  } catch (error) {
    statusMessage.textContent = 'Unable to check status';
    console.error('[Sense] Status check error:', error);
  }
}

// Event Listeners
clearHistoryBtn.addEventListener('click', clearHistory);
cancelDownloadBtn.addEventListener('click', cancelDownload);

openPopupBtn.addEventListener('click', () => {
  // Open the extension popup programmatically is not directly possible
  // Instead, we inform the user
  chrome.action.openPopup?.() || alert('Click the extension icon in your toolbar to initialize a model.');
});

// Listen for updates from service worker
chrome.runtime.onMessage.addListener((message) => {
  // Only process if logged in
  if (!isLoggedIn) return;

  if (message.type === 'MODEL_PROGRESS') {
    const { progress, text } = message.payload;

    // Show loading section if not already visible
    if (loadingSection.style.display === 'none') {
      hideAllSections();
      loadingSection.style.display = 'block';
    }

    statusIndicator.classList.remove('ready', 'error');
    statusIndicator.classList.add('loading');
    statusMessage.textContent = 'Downloading model...';

    updateLoadingProgress(progress, text);
  }

  if (message.type === 'MODEL_STATUS_UPDATE') {
    loadHistory().then((hasHistory) => {
      updateUI(message.payload, hasHistory);
    });
  }
});

// Listen for storage changes to update history
chrome.storage.onChanged.addListener((changes, namespace) => {
  if (!isLoggedIn) return;

  if (namespace === 'local' && changes[STORAGE_KEYS.CACHE]) {
    loadHistory().then((hasHistory) => {
      updateUI(currentStatus, hasHistory);
    });
  }
});

// Settings functions
async function loadSettings(): Promise<Settings> {
  const result = await chrome.storage.local.get(STORAGE_KEYS.SETTINGS);
  return result[STORAGE_KEYS.SETTINGS] || { modifierKey: 'none' };
}

async function saveSettings(settings: Settings): Promise<void> {
  await chrome.storage.local.set({ [STORAGE_KEYS.SETTINGS]: settings });
}

async function initSettings(): Promise<void> {
  const settings = await loadSettings();
  modifierKeySelect.value = settings.modifierKey;
}

modifierKeySelect.addEventListener('change', async () => {
  const modifierKey = modifierKeySelect.value as ModifierKey;
  await saveSettings({ modifierKey });
});

// Auth functions
function updateAuthUI(user: UserInfo | null): void {
  if (user) {
    // User is signed in - show main content
    isLoggedIn = true;
    authSection.style.display = 'none';
    mainContent.style.display = 'flex';
    userProfile.style.display = 'block';

    const avatarUrl = user.photoURL || '';
    userAvatar.src = avatarUrl;
    userCardAvatar.src = avatarUrl;
    userCardName.textContent = user.displayName || 'User';
    userCardEmail.textContent = user.email || '';

    // Check status and load settings after login
    checkStatusAndUpdate();
    initSettings();
  } else {
    // User is signed out - show auth section only
    isLoggedIn = false;
    authSection.style.display = 'block';
    mainContent.style.display = 'none';
    userProfile.style.display = 'none';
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

async function handleSignOut(): Promise<void> {
  try {
    await signOut();
    updateAuthUI(null);
  } catch (error) {
    console.error('[Sense] Sign out failed:', error);
  }
}

// Auth event listeners
googleSigninBtn.addEventListener('click', handleGoogleSignIn);
signoutBtn.addEventListener('click', handleSignOut);

// Listen for auth state changes
onAuthChange(updateAuthUI);
