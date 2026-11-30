# Module - SAT Practice Workbench

Standardized exam preparation requires realistic simulation paired with immediate access to custom practice material. Module combines a Bluebook-inspired timed practice exam interface with an integrated editor supporting portable CSV and JSON question sets, question bookmarking, and local result tracking. The client builds into a standalone browser bundle with local test persistence. Import your own question sets or fork the workbench to support other examination formats.

[![Module - SAT Practice Workbench](media/overview.png)](media/walkthrough.mp4)
*Click preview above to watch illustrated project overview.*


## Take or build an exam

Open the sample exam to try the testing interface. To make your own, choose **Import questions**, load a CSV or JSON question set, and set module timing in the editor. Export the exam as JSON to reuse it elsewhere. Attempts and results stay in the browser where they were taken. Module is independent practice software.

The workbench uses fixed, author-defined modules and reports raw results. Its testing layout is inspired by Bluebook; it is independent practice software and does not provide official SAT scoring.

## Daily practice

- **Timed sections** has one- and two-module options for Reading and Writing (27 questions in 32 minutes per module) and Math (22 questions in 35 minutes per module). Timed sections use the original built-in bank and hold feedback until submission.
- **Free-range practice** draws from the built-in bank and your imported exams. Filter by section, topic, and difficulty, and keep going with immediate feedback. Questions without a difficulty tag appear under Unrated.
- **Spaced review** brings a missed answer back after 10 minutes. Successful reviews extend the interval to 1, 3, 7, 14, 30, and then 60 days. Miss it again and the interval resets. Due items also take priority in matching free-range practice.
- **Daily goal and progress** count checked practice answers and submitted exam answers, including reviews. Topic accuracy uses the first answer to each unique question. The goal resets each day using the browser’s local date. Progress and review schedules stay in the same browser and site.

## Start

Open the hosted Site or build locally with Node.js.

```sh
npm ci
npm test
npm run build
```

Open `dist/index.html` in a browser. The build is a standalone file. Question data, attempts, and results live in the browser's storage for that copy of Module. Use the exam editor's JSON export to move a test to another device. Desmos and externally hosted question images require internet access.

## Deploy to Cloudflare Workers

Run `npm ci` and `npx wrangler deploy` from the project directory with an authenticated Cloudflare account. Wrangler rebuilds the app and uploads the static output.

If you used Module at another URL, export each custom exam there and import it at the Workers URL. Attempt and result history stays in the browser storage for the original URL.

## Import and customize

Use **Import questions** to upload or paste CSV or JSON. Module includes a sample exam and a downloadable CSV template. In the editor, set the order and timing of the modules, edit individual questions, and choose whether to include a break between Reading and Writing and Math.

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

The standard SAT format uses two 32-minute Reading and Writing modules, two 35-minute Math modules, and a 10-minute break between the sections. The official test also uses adaptive routing and scaled scoring. See [College Board's SAT structure](https://satsuite.collegeboard.org/sat/whats-on-the-test/structure). Math opens the [Desmos College Board testing calculator](https://www.desmos.com/testing/collegeboard/graphing).
