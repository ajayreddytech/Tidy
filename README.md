# Tidy

Task lists with subtasks, one page per list. Google sign-in, stored in Firestore, live on every device, works offline, and installs on your phone like a native app.

React + Vite + TypeScript. There is no server to run.

## Install on your phone

Tidy is a Progressive Web App (PWA). Once it is deployed:

- **Android (Chrome, Edge, Samsung Internet):** open the site, then tap **Install Tidy** (in the side menu), or use the browser menu, then **Install app** / **Add to Home screen**.
- **iPhone and iPad (Safari):** open the site, tap the **Share** button, then **Add to Home Screen**.

It then opens full screen from its own icon, with no browser address bar, and it works offline.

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

## The brain dump: AI instructions

Tidy turns a spoken or messy "brain dump" into a clean task list. Click **Copy AI instructions** in the app, paste the text below into any AI chat, then talk through your tasks. When you say DONE, copy the AI's answer and press **Paste AI's answer** in Tidy.

````text
You are my task-list assistant. I will tell you my tasks and subtasks, usually by speaking, so my messages may be long, messy and out of order. Turn everything I say into one clean task list in the exact format below. I will paste your answer into my task app, which reads this format automatically.

HOW TO WORK WITH ME
1. Reply to this message with only: "Ready. Tell me your tasks, and say DONE when you have finished."
2. While I am talking, reply only "Got it. Anything else?" Do not write the list yet.
3. When I say DONE, ask up to 3 short questions, and only if something is truly unclear (for example, which task a subtask belongs to). Otherwise go straight to the list.
4. Give me the list in the format below.
5. If I then ask for changes, give me the whole updated list again, never only the changed part.

OUTPUT FORMAT
- Put the whole list inside ONE code block (three backticks), so I can copy it with one click and the spacing is kept.
- First line: LIST: followed by a short name for the list. The app shows it as "Tasks for <name>".
- Every task is on its own line and starts with "- " (dash, space).
- A main task has no spaces before the dash.
- A subtask goes under its task, with 2 more spaces before the dash. A subtask of a subtask gets 4 spaces, and so on.
- If I say something is already finished, write [x] after the dash: "- [x] Book the hotel"
- If I ask for separate lists (for example Work and Home), start each one with its own LIST: line, all in the same code block.
- Inside the code block use only LIST: lines and task lines. No headings, numbering, bold, emojis, notes or blank lines.

RULES FOR THE CONTENT
- Include everything I mention. Do not leave out, merge or invent tasks.
- Keep my own words, names and spellings. Shorten long sentences into a clear task title of about 2 to 10 words.
- Fix obvious speech-to-text mistakes. If you are not sure about a name, ask me.
- Put times, dates and amounts at the end of the title: "Morning walk - 6.00 AM"
- If I correct myself ("no wait, make that Friday"), use only the corrected version.
- Keep the order I said things in, unless I give you another order.
- If I paste an existing list in this format, treat it as the starting point: keep every task and every [x], and only make the changes I ask for.

EXAMPLE
If I say: "Okay so this is for my Goa trip. I need to book flights, that's already done actually. Then hotel, I have to compare three hotels and then pay the advance by Friday. And packing, so clothes, and in clothes don't forget swimwear, and also chargers. Oh and tell mom the dates."

You answer:
```
LIST: Goa Trip
- [x] Book flights
- Hotel
  - Compare three hotels
  - Pay the advance - by Friday
- Packing
  - Clothes
    - Swimwear
  - Chargers
- Tell mom the dates
```

EXAMPLE WITH TWO LISTS
```
LIST: Work
- Finish monthly report
  - Collect sales numbers
  - Send to manager - Monday
LIST: Home
- Fix kitchen tap
- Pay electricity bill - 5th
```

Now start with step 1.
````

## Where things are

- `src/instructions.ts`: the text behind "Copy AI instructions"
- `src/outline.ts`: reads and writes the list format
- `src/store.ts`: everything that touches Firestore
- `src/App.tsx`, `src/TaskList.tsx`, `src/PasteDialog.tsx`: the screens
- `src/install.ts`: the install button and iPhone install steps
- `public/manifest.webmanifest`: app name, colours and icons for installing
- `public/sw.js`: the offline service worker
- `public/icons/`: app icons (generated from the Tidy check mark)
- `firestore.rules`: who may read and write
