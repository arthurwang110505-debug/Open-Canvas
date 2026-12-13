# Firebase setup — run your own cloud

OpenCanvas is local-first: nobody needs an account to design. Cloud sync is optional and,
in a deployment, backed by **one Firebase project that the operator owns** — end users just
sign in and design. This guide is that operator's runbook.

## 1. Create the Firebase project

1. <https://console.firebase.google.com> → **Add project** (Analytics optional).
2. **Authentication** → *Get started* → *Sign-in method*: enable **Email/Password** and
   **Google** (Google needs a support email).
3. **Firestore Database** → *Create database* → production mode, pick a nearby region.
4. **Storage** → *Get started* (keep the default bucket).
5. **Project settings** (⚙) → *General* → *Your apps* → **Add app** → Web `</>` → copy the
   `firebaseConfig` object. You need its six fields:
   `apiKey`, `authDomain`, `projectId`, `storageBucket`, `messagingSenderId`, `appId`.

## 2. Security rules

Each user must only touch their own data. The app stores documents at
`users/{uid}/projects/{projectId}` (Firestore) and image blobs at
`users/{uid}/projects/{projectId}/assets/{assetId}` (Storage).

**Firestore → Rules:**

```javascript
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /users/{uid}/{document=**} {
      allow read, write: if request.auth != null && request.auth.uid == uid;
    }
  }
}
```

**Storage → Rules:**

```javascript
rules_version = '2';
service firebase.storage {
  match /b/{bucket}/o {
    match /users/{uid}/{allPaths=**} {
      allow read, write: if request.auth != null && request.auth.uid == uid;
    }
  }
}
```

## 3. Configure the deployment

The app reads `VITE_FIREBASE_*` environment variables at build time. Set them once in your
host's environment settings (e.g. Vercel → Project → Settings → Environment Variables):

| Variable | Value from `firebaseConfig` |
| --- | --- |
| `VITE_FIREBASE_API_KEY` | `apiKey` |
| `VITE_FIREBASE_AUTH_DOMAIN` | `authDomain` |
| `VITE_FIREBASE_PROJECT_ID` | `projectId` |
| `VITE_FIREBASE_STORAGE_BUCKET` | `storageBucket` |
| `VITE_FIREBASE_MESSAGING_SENDER_ID` | `messagingSenderId` |
| `VITE_FIREBASE_APP_ID` | `appId` |

When these are present, users sign in with Google or email and design — there is no
configuration step anywhere in the app. When they are absent, the app runs fully local and
the sign-in/sync surfaces show an honest "cloud not configured" state. The env vars are the
only way the app accepts a Firebase config; users are never asked for one.

Firebase web configs are **public by design** — they ship in the browser bundle either way.
Access is guarded by Firebase Auth + the security rules above, not by hiding the config.

## 4. Google sign-in domains

Firebase Console → *Authentication* → *Settings* → **Authorized domains**: add the domain
you deploy to (e.g. `your-app.vercel.app`). `localhost` is allowed by default.

## 5. Local development

```bash
cp apps/web/.env.example apps/web/.env   # then fill in the six values
pnpm dev
```

Without `.env` the app runs fully local; the cloud surfaces show as not configured until
the variables are set.

## Data model (for reference)

- Firestore `users/{uid}/projects/{projectId}` — project summary fields + the document JSON.
- Storage `users/{uid}/projects/{projectId}/assets/{assetId}` — image blobs.
- Sync is a bidirectional mirror with optimistic concurrency; conflicting versions are kept
  as *conflicted copies*, never destroyed. Starred flags, folders and trash stay per-device.
