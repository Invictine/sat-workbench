# Module - SAT Practice Workbench

Standardized exam preparation requires realistic simulation paired with immediate access to custom practice material. Module combines a Bluebook-inspired timed practice exam interface with an integrated editor supporting portable CSV and JSON question sets, question bookmarking, and local result tracking. The client builds into a standalone browser bundle with local test persistence. Import your own question sets or fork the workbench to support other examination formats.

[![Module - SAT Practice Workbench](media/overview.png)](media/walkthrough.mp4)
*Click preview above to watch illustrated project overview.*


## Take or build an exam

Open **Test Preview** to explore 12 untimed questions and try the exam tools. **Full-length SAT** starts a 98-question practice test with 134 minutes of testing and a 10-minute break at standard timing. Each section’s second module adapts to the first module’s scored answers. The practice setup offers extended time, extra or longer breaks, and read aloud. Choose **Pause practice** from **More** to save your time and return later.

Use **Eliminate** beside **Mark for Review** during an exam or **Eliminate choices** in drills. Click a letter’s separate elimination control to cross it out and **Undo** to restore it. **More → Keyboard shortcuts** lists navigation, elimination, and tool commands. **Highlights & Notes** supports both text selection and a keyboard-operated text picker. Select a question figure to enlarge it.

Adaptive tests show a Workbench estimate on the 200–800 section and 400–1600 total scales. The estimate uses weighted accuracy and an adjustment for the difficulty of the second module. Two pretest items per module are excluded from the estimate. Module’s method is independent of College Board scoring. Results include performance by domain, answer review, a downloadable HTML report, and follow-up questions in the weakest areas. Custom tests report raw results.

## Daily practice

- **Free-range practice** draws from the built-in bank and your imported exams. From **Choose questions**, select one or both sections and any mix of topics and difficulty levels. Leave a group unchecked to include all its options. Imported questions without a difficulty tag appear under Unrated.
- **Generate test** uses the same filters to create a timed test of up to 98 unique questions and adds it to **Your Tests**.
- **Timed practice** can generate one module or a two-module adaptive section. Reading and Writing has 27 questions in 32 minutes per module. Math has 22 questions in 35 minutes per module. The original bank includes 212 questions across the eight SAT content domains.
- **Spaced review** brings a missed answer back after 10 minutes. Successful reviews extend the interval to 1, 3, 7, 14, 30, and then 60 days. Miss it again and the interval resets. Due items also take priority in matching free-range practice.
- **Daily goal and progress** count checked practice answers and submitted exam answers, including reviews. Topic accuracy uses the first answer to each unique question. The goal resets each day using the browser’s local date.

## Sign in and sync

Select **Sign in** and choose Google, GitHub, or a passkey when the method is available. Your Workbench profile follows the account and sign-in method you used to create it. Existing passkey accounts use their original passkey. You can copy guest progress into a new profile.

When Clerk is configured, choose **Continue with Clerk** to create or access that account. Module syncs your custom tests, in-progress attempts, goals, filters, and review history. If you already have a Module passkey, open **Sign in with a passkey** and choose **Use existing passkey**.

Guest practice stays in your browser. When you open an empty account, you can copy that browser’s guest progress into it. If another device saves while you have pending changes, open **Account** to choose which progress to keep.

## Start

Open the hosted Site or build locally with Node.js.

```sh
npm ci
npm test
npm run build
```

Open `dist/index.html` in a browser. The build is a standalone file. Question data, attempts, and results live in the browser's storage for that copy of Module. Use the exam editor's JSON export to move a test to another device. Desmos and externally hosted question images require internet access.

The local build automatically includes the [downloaded 3,770-question bank](resources/README.md) when its generated JSON file is present. No import step is needed in the app. The `--public` build used by Wrangler includes the original Workbench questions.

## Deploy to Cloudflare Workers

Run `npm ci`, `npx wrangler d1 migrations apply DB --remote`, and `npx wrangler deploy` from the project directory with an authenticated Cloudflare account. Wrangler rebuilds the app and deploys the static output, account API, and D1 binding. For a fork, create its own D1 database and update the binding and `APP_ORIGIN` in `wrangler.jsonc`. The passkey relying party is derived from that origin.

For GitHub sign-in, [register a GitHub OAuth app](https://github.com/settings/applications/new) with the Workbench origin as its homepage and `<origin>/api/auth/github/callback` as its authorization callback. For the current site, the callback is `https://module-sat-practice.invictine.workers.dev/api/auth/github/callback`. Set `GITHUB_OAUTH_CLIENT_ID` and `GITHUB_OAUTH_CLIENT_SECRET` through Wrangler secrets. The sign-in button appears when both credentials are configured. For local testing, register a separate OAuth app for the local callback and put that app’s credentials in `.env.local`.

Google sign-in uses a dedicated Firebase project. [Enable its Google provider](https://firebase.google.com/docs/auth/configure-providers-cli) and add the Workbench host to the Firebase Auth authorized domains. Set `FIREBASE_GOOGLE_CONFIG` to the Firebase Web App’s public SDK config JSON. The Worker verifies the Firebase Google identity before opening a Workbench session.

For local Clerk sign-in, put the development instance's `CLERK_PUBLISHABLE_KEY` and `CLERK_SECRET_KEY` in `.env.local`. Run `npx wrangler d1 migrations apply DB --local` and `npx wrangler dev --ip localhost --port 8787 --var APP_ORIGIN:http://localhost:8787`, then open `http://localhost:8787`.

For a public Clerk deployment, [set up a Clerk production instance](https://clerk.com/docs/guides/development/deployment/production) on your verified domain. Configure the Worker route and `APP_ORIGIN` for that exact origin. Set the production `CLERK_PUBLISHABLE_KEY` as a Worker variable and store `CLERK_SECRET_KEY` as a Worker secret. Keep the existing origin accessible for legacy passkeys and for exporting browser-local tests if you change domains. Deployments without both Clerk keys continue to offer standalone passkey sign-in.

## Import and customize

Use **Import questions** to upload or paste CSV or JSON. Module includes a sample exam and a downloadable CSV template. In the editor, set the order and timing of the modules, edit individual questions, and choose whether to include a break between Reading and Writing and Math.

To convert material from a PDF, run `node tools/pdf-extract.mjs source.pdf`. Review the generated `.candidates.json` and prepare a separate CSV with the header `source,module,number,answer`. Match `source` to the candidate file’s `source` value. Run `node tools/pdf-import.mjs --section math --module 1 reviewed.candidates.json keys.csv` and upload the resulting JSON or CSV. [PDF pipeline and examples](resources/README.md)

The CSV fields `section,module,minutes,prompt,answer` are required. Use `rw` or `math` for section. Put all four choices in `a,b,c,d` and use a letter A–D for the key. For numeric responses, leave all four choice columns blank and give a decimal, integer, or fraction as the key. You can quote a comma-separated list of accepted numeric values. Optional columns include `passage,explanation,skill,difficulty,image,imageAlt,title`. Difficulty accepts `easy`, `medium`, or `hard`. A module can have any positive number of questions. Rows for each module share the same duration, in minutes.

JSON exported from the exam editor is directly re-importable. For hand-authored JSON, use this shape.

```json
{
  "title": "Algebra warm-up",
  "breakMinutes": 0,
  "modules": [
    {
      "section": "math",
      "minutes": 5,
      "questions": [
        {
          "prompt": "If 2x = 1, what is x?",
          "choices": [],
          "answer": "1/2",
          "skill": "Algebra",
          "difficulty": "easy",
          "explanation": "Divide both sides by 2."
        }
      ]
    }
  ]
}
```

For multiple-choice questions, supply an optional `rationales` array with one explanation per choice in A–D order.

The standard SAT format uses two 32-minute Reading and Writing modules, two 35-minute Math modules, and a 10-minute break between the sections. The official test also uses adaptive routing and scaled scoring. See [College Board's SAT structure](https://satsuite.collegeboard.org/sat/whats-on-the-test/structure). Math opens the [Desmos College Board testing calculator](https://www.desmos.com/testing/collegeboard/graphing).
