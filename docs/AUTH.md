# Sense — Google OAuth Sign-In

> No Firebase. No backend. Auth happens entirely between the extension and Google.
> File: [`src/shared/firebase.ts`](../src/shared/firebase.ts) (name is historical — it contains no Firebase code).

---

## TL;DR — what changed and why

Sign-in worked in **Chrome** but failed in **Brave** with `Error 400: invalid_request`.

| | Old (Chrome-only) | New (all browsers) |
|---|---|---|
| API | `chrome.identity.getAuthToken` | `chrome.identity.launchWebAuthFlow` |
| Works in | Chrome only | Chrome, Brave, Edge, Opera, … |
| OAuth client type | **Chrome Extension** | **Web application** |
| Redirect URI | (none needed) | `https://<extension-id>.chromiumapp.org/` |

**Why:** `getAuthToken` depends on Google's proprietary sign-in built into Chrome. Brave
removes it for privacy, so it can never work there. `launchWebAuthFlow` runs the standard
OAuth web flow in a popup window, which every Chromium browser supports.

---

## The flow (new `launchWebAuthFlow`)

```
┌──────────┐                                                         ┌──────────┐
│  User    │                                                         │  Google  │
│ clicks   │                                                         │  OAuth   │
│ Sign in  │                                                         │  server  │
└────┬─────┘                                                         └────┬─────┘
     │                                                                    │
     ▼                                                                    │
┌─────────────────────────────────────────────┐                          │
│ signInWithGoogle()                            │                          │
│  1. read client_id + scopes from manifest     │                          │
│  2. redirectUri = getRedirectURL()            │                          │
│     = https://<ext-id>.chromiumapp.org/       │                          │
│  3. build authUrl                             │                          │
└───────────────────┬───────────────────────────┘                         │
                     │  launchWebAuthFlow({ url: authUrl })                 │
                     │ ───────────────── opens popup ─────────────────────▶ │
                     │                                                       │
                     │                          user logs in & consents     │
                     │                                                       │
                     │  ◀── redirect to https://<ext-id>.chromiumapp.org/ ──│
                     │      #access_token=ya29....                           │
                     ▼                                                       │
┌─────────────────────────────────────────────┐                            │
│  4. parseAccessToken(responseUrl)             │                            │
│  5. GET /oauth2/v2/userinfo (Bearer token) ───┼──────── fetch profile ───▶ │
│  6. save token   → chrome.storage.local       │  ◀── { id, email, name } ──│
│     save profile → chrome.storage.local       │                            │
└───────────────────┬───────────────────────────┘                           │
                     ▼
              UI shows logged-in state
```

### Sign-out
```
signOut()
  → read token from chrome.storage.local
  → POST https://oauth2.googleapis.com/revoke?token=...   (revoke on Google)
  → remove token + user info from storage
  → notify listeners (UI returns to logged-out state)
```

---

## What YOU need to do (one-time Google Cloud Console setup)

The current client ID is a **Chrome Extension** type — it only works with the old API.
`launchWebAuthFlow` needs a **Web application** client.

1. **Get the redirect URI.** In the extension's service-worker DevTools console, run:
   ```js
   chrome.identity.getRedirectURL()
   // → "https://<your-extension-id>.chromiumapp.org/"
   ```

2. **Create a Web client.** Google Cloud Console → *APIs & Services* → *Credentials* →
   *Create Credentials* → *OAuth client ID* → **Application type: Web application**.

3. **Add the redirect URI** from step 1 under **Authorized redirect URIs**
   (include the trailing `/`).

4. **Update env files** with the new Web client ID, then rebuild:
   - [`env.prod.js`](../env.prod.js)
   - [`env.dev.js`](../env.dev.js)
   ```
   npm run build      # or your build command
   ```

5. **Consent screen:** if it's in *Testing* mode, add your Google account under
   *OAuth consent screen → Test users*.

### ⚠️ Keep the extension ID stable
The redirect URI contains the extension ID. Today [`manifest.json`](../manifest.json) has no
`"key"`, so the ID can change between machines/reloads — breaking the registered redirect URI.
Add a `"key"` field (or publish to the Web Store) to lock the ID. Ask if you want help.

---

## Files involved
- [`src/shared/firebase.ts`](../src/shared/firebase.ts) — auth logic
- [`manifest.json`](../manifest.json) — `oauth2.client_id` + `scopes` (injected at build)
- [`env.prod.js`](../env.prod.js) / [`env.dev.js`](../env.dev.js) — the client ID value
- [`webpack.config.js`](../webpack.config.js) — substitutes `__OAUTH_CLIENT_ID__` into the manifest
