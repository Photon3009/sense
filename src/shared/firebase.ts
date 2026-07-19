// Authentication using Chrome Identity launchWebAuthFlow and Google OAuth REST API - no Firebase SDK.
// launchWebAuthFlow is used (instead of getAuthToken) so sign-in works across all Chromium
// browsers, including Brave/Edge/Opera, not just Google Chrome.
const STORAGE_KEY_USER = 'sense_user_info';
const STORAGE_KEY_TOKEN = 'sense_oauth_token';

// OAuth client ID is injected into the manifest at build time; read it back at runtime.
function getOAuthConfig(): { clientId: string; scopes: string[] } {
  const manifest = chrome.runtime.getManifest() as chrome.runtime.Manifest & {
    oauth2?: { client_id: string; scopes: string[] };
  };
  const clientId = manifest.oauth2?.client_id;
  if (!clientId) {
    throw new Error('OAuth client_id missing from manifest');
  }
  return { clientId, scopes: manifest.oauth2?.scopes ?? ['openid', 'email', 'profile'] };
}

export interface UserInfo {
  uid: string;
  email: string | null;
  displayName: string | null;
  photoURL: string | null;
}

// Auth state change listeners
const authListeners: Set<(user: UserInfo | null) => void> = new Set();

// Get user info from Google using OAuth token
async function getUserInfoFromGoogle(token: string): Promise<UserInfo> {
  const response = await fetch('https://www.googleapis.com/oauth2/v2/userinfo', {
    headers: { Authorization: `Bearer ${token}` }
  });

  if (!response.ok) {
    throw new Error(`Failed to get user info from Google (${response.status})`);
  }

  const data = await response.json();
  return {
    uid: data.id,
    email: data.email || null,
    displayName: data.name || null,
    photoURL: data.picture || null,
  };
}

// Save user info to storage
async function saveUserInfo(userInfo: UserInfo | null): Promise<void> {
  await chrome.storage.local.set({ [STORAGE_KEY_USER]: userInfo });
  // Notify all listeners
  authListeners.forEach(callback => callback(userInfo));
}

// Get saved user info from storage
async function getSavedUserInfo(): Promise<UserInfo | null> {
  const result = await chrome.storage.local.get(STORAGE_KEY_USER);
  return result[STORAGE_KEY_USER] || null;
}

// Extract the access_token from the OAuth redirect URL fragment
function parseAccessToken(responseUrl: string): string | null {
  const hashIndex = responseUrl.indexOf('#');
  if (hashIndex === -1) return null;
  const params = new URLSearchParams(responseUrl.substring(hashIndex + 1));
  return params.get('access_token');
}

export async function signInWithGoogle(): Promise<UserInfo> {
  const { clientId, scopes } = getOAuthConfig();
  // Redirect URI is https://<extension-id>.chromiumapp.org/ — must be registered as an
  // authorized redirect URI on a "Web application" OAuth client in Google Cloud Console.
  const redirectUri = chrome.identity.getRedirectURL();

  const authUrl =
    'https://accounts.google.com/o/oauth2/v2/auth' +
    `?client_id=${encodeURIComponent(clientId)}` +
    '&response_type=token' +
    `&redirect_uri=${encodeURIComponent(redirectUri)}` +
    `&scope=${encodeURIComponent(scopes.join(' '))}`;

  return new Promise((resolve, reject) => {
    chrome.identity.launchWebAuthFlow({ url: authUrl, interactive: true }, async (responseUrl) => {
      if (chrome.runtime.lastError || !responseUrl) {
        reject(new Error(chrome.runtime.lastError?.message || 'Sign-in was cancelled'));
        return;
      }

      const token = parseAccessToken(responseUrl);
      if (!token) {
        reject(new Error('No access token returned from Google'));
        return;
      }

      try {
        const userInfo = await getUserInfoFromGoogle(token);
        await chrome.storage.local.set({ [STORAGE_KEY_TOKEN]: token });
        await saveUserInfo(userInfo);
        resolve(userInfo);
      } catch (error) {
        reject(error);
      }
    });
  });
}

export async function signOut(): Promise<void> {
  // Revoke the stored access token on Google's servers, then clear local state.
  const stored = await chrome.storage.local.get(STORAGE_KEY_TOKEN);
  const token = stored[STORAGE_KEY_TOKEN];
  if (token) {
    try {
      await fetch(`https://oauth2.googleapis.com/revoke?token=${token}`, { method: 'POST' });
    } catch {
      // Ignore revocation errors
    }
  }

  await chrome.storage.local.remove(STORAGE_KEY_TOKEN);
  await saveUserInfo(null);
}

// Trigger sign-in from a UI context (popup/sidepanel). The actual launchWebAuthFlow runs in
// the background service worker, because opening Google's auth window steals focus and closes
// the popup — which would kill the flow if it ran here. The service worker survives and writes
// the result to storage, which onAuthChange picks up via chrome.storage.onChanged.
export async function requestSignIn(): Promise<UserInfo> {
  const response = await chrome.runtime.sendMessage({ type: 'SIGN_IN' });
  if (!response?.success) {
    throw new Error(response?.error || 'Sign in failed');
  }
  return response.user as UserInfo;
}

export async function getCurrentUser(): Promise<UserInfo | null> {
  return getSavedUserInfo();
}

// A single storage listener drives all auth listeners, so every context (popup, sidepanel,
// service worker) reacts to sign-in/out regardless of which context performed it.
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes[STORAGE_KEY_USER]) {
    const user = (changes[STORAGE_KEY_USER].newValue as UserInfo | null) ?? null;
    authListeners.forEach(callback => callback(user));
  }
});

export function onAuthChange(callback: (user: UserInfo | null) => void): () => void {
  // Add listener
  authListeners.add(callback);

  // Call immediately with current user
  getSavedUserInfo().then(callback);

  // Return unsubscribe function
  return () => {
    authListeners.delete(callback);
  };
}
