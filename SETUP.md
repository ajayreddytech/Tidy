# Setup

How to deploy your own copy of Tidy. About 15 minutes.

## 1. Firebase (once)

In the [Firebase console](https://console.firebase.google.com):

1. Create a project.
2. **Authentication** > Get started > **Sign-in method** > enable **Google**.
3. **Firestore Database** > Create database > **Production mode**. Pick a region near you; it cannot be changed later.
4. Firestore > **Rules**: replace everything with the contents of `firestore.rules`, then **Publish**. These rules keep your data private, so do not skip this.
5. **Project settings** > General > Your apps > Web (`</>`). Register an app and keep the `firebaseConfig` values for the next step.

## 2. Vercel

1. In this folder run `npx vercel`, and accept the defaults. (Or push this folder to a GitHub repository and import it in Vercel.)
2. In Vercel, open the project > **Settings** > **Environment Variables** and add:

   | Name | Value from `firebaseConfig` |
   | --- | --- |
   | `VITE_FIREBASE_API_KEY` | `apiKey` |
   | `VITE_FIREBASE_AUTH_DOMAIN` | `authDomain` |
   | `VITE_FIREBASE_PROJECT_ID` | `projectId` |
   | `VITE_FIREBASE_STORAGE_BUCKET` | `storageBucket` |
   | `VITE_FIREBASE_MESSAGING_SENDER_ID` | `messagingSenderId` |
   | `VITE_FIREBASE_APP_ID` | `appId` |

3. Run `npx vercel --prod`. The values are read when the app is built, so deploy again after any change to them.
4. In Firebase: **Authentication** > **Settings** > **Authorized domains** > add your address, such as `your-app.vercel.app`.

## 3. Make it only yours

Sign in once with your own Google account. Then in Firebase open **Authentication** > **Settings** > **User actions** and turn off **Enable create (sign-up)**. Nobody else can make an account after that. Even before that, other people could never see your pages, only an empty app of their own.

## Run it on this computer

Copy `.env.example` to `.env.local`, fill in the values, then:

    npm install
    npm run dev

`npm test` checks the reader for pasted lists. `npm run build` checks the types and builds the app, including the offline files.

