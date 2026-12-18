# Firebase 設定指南 —— 運行你自己的雲端

[English](./firebase-setup.md) · **繁體中文**

OpenCanvas 是「本機優先」（local-first）：不需要帳號就能設計。雲端同步是選用功能，在部署中由**一個營運者自有的 Firebase 專案**提供 —— 終端使用者登入後直接設計就好。本指南是給這位營運者的操作手冊。

## 1. 建立 Firebase 專案

1. <https://console.firebase.google.com> → **Add project**（Analytics 可略過）。
2. **Authentication** → *Get started* → *Sign-in method*：啟用 **Email/Password** 與 **Google**（Google 需要一組支援信箱）。
3. **Firestore Database** → *Create database* → 生產模式（production mode），選擇鄰近的區域。
   產品只用到這一個服務：圖片檔案也會分塊存進 Firestore，所以**免費的 Spark 方案就足夠** —— 永遠不需要 Firebase Storage 或帳單帳戶。
4. **Project settings**（⚙）→ *General* → *Your apps* → **Add app** → Web `</>` → 複製 `firebaseConfig` 物件。你需要其中六個欄位：
   `apiKey`、`authDomain`、`projectId`、`storageBucket`、`messagingSenderId`、`appId`。

## 2. 安全規則

每位使用者只能碰到自己的資料。所有東西都在 Firestore：設計文件在 `users/{uid}/projects/{projectId}`，圖片資產在 `users/{uid}/projects/{projectId}/assets/{assetId}`（以子文件分塊存放）。一組規則就涵蓋全部。

**Firestore → Rules：**

```javascript
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /users/{uid}/{document=**} {
      allow read, write: if request.auth != null && request.auth.uid == uid;
    }

    // Published view links: anyone can read a share; only its owner can write or delete it.
    // Every written document carries ownerUid, so the rules need no extra lookups (and no
    // Blaze-only features) — this stays within the free Spark plan.
    match /public/{shareId} {
      allow read: if true;
      allow create, update: if request.auth != null
        && request.auth.uid == request.resource.data.ownerUid;
      allow delete: if request.auth != null
        && request.auth.uid == resource.data.ownerUid;
      match /chunks/{chunk} {
        allow read: if true;
        allow create, update: if request.auth != null
          && request.auth.uid == request.resource.data.ownerUid;
        allow delete: if request.auth != null
          && request.auth.uid == resource.data.ownerUid;
      }
      match /assets/{assetId} {
        allow read: if true;
        allow create, update: if request.auth != null
          && request.auth.uid == request.resource.data.ownerUid;
        allow delete: if request.auth != null
          && request.auth.uid == resource.data.ownerUid;
        match /chunks/{chunk} {
          allow read: if true;
          allow create, update: if request.auth != null
            && request.auth.uid == request.resource.data.ownerUid;
          allow delete: if request.auth != null
            && request.auth.uid == resource.data.ownerUid;
        }
      }
    }
  }
}
```

### 公開檢視連結

登入後在分享對話框按下 **Publish view link**，應用會把唯讀快照寫入 `public/{shareId}`
（文件與圖片皆分塊存放），並在 `users/{uid}/publicShares/{shareId}` 記一筆清單。連結是
未列出的隨機 id——拿到連結的人可在任何裝置開啟此設計；自動同步會持續鏡像最新已儲存的
版本，直到擁有者按下 **Unpublish**。全程只用 Firestore，不使用 Firebase Storage，
維持在免費 Spark 方案內。

## 3. 設定部署

應用程式在建置時讀取 `VITE_FIREBASE_*` 環境變數。在主機的環境變數設定中填一次即可（例如 Vercel → Project → Settings → Environment Variables）：

| 變數 | `firebaseConfig` 中的值 |
| --- | --- |
| `VITE_FIREBASE_API_KEY` | `apiKey` |
| `VITE_FIREBASE_AUTH_DOMAIN` | `authDomain` |
| `VITE_FIREBASE_PROJECT_ID` | `projectId` |
| `VITE_FIREBASE_STORAGE_BUCKET` | `storageBucket`（標準設定欄位；本產品不使用 Storage 服務） |
| `VITE_FIREBASE_MESSAGING_SENDER_ID` | `messagingSenderId` |
| `VITE_FIREBASE_APP_ID` | `appId` |

有了這些變數，使用者用 Google 或 email 登入後就能設計 —— 應用程式裡不會出現任何設定步驟。沒有這些變數時，應用程式完全在本機運作，登入／同步介面會誠實顯示「雲端尚未設定」的狀態。環境變數是應用程式接受 Firebase 設定的唯一管道；永遠不會要求使用者自行提供。

Firebase 的網頁設定**本來就是公開的** —— 無論如何都會打包進瀏覽器程式碼。存取安全靠的是 Firebase Auth 加上上面的安全規則，而不是把設定藏起來。

## 4. Google 登入網域

Firebase Console → *Authentication* → *Settings* → **Authorized domains**：加入你部署使用的網域（例如 `your-app.vercel.app`）。`localhost` 預設允許。

## 5. 本地開發

```bash
cp apps/web/.env.example apps/web/.env   # 填入六個值
pnpm dev
```

沒有 `.env` 時，應用程式完全在本機運作；在環境變數填妥之前，雲端介面會顯示為未設定。

## 資料模型（參考）

- Firestore `users/{uid}/projects/{projectId}` —— 專案摘要欄位 + 文件 JSON。
- Firestore `users/{uid}/projects/{projectId}/assets/{assetId}` —— 圖片資產：一個中繼（meta）文件，加上 base64 分塊子文件。（不使用 Firebase Storage；整個應用程式運行於免費的 Spark 方案。）
- 同步是雙向鏡像搭配樂觀式並行控制；衝突的版本會保留為*衝突副本*（conflicted copies），絕不會被毀掉。星標、資料夾與垃圾桶維持在各裝置本機。
