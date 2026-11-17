# Module - SAT Practice Workbench

Standardized exam preparation requires realistic simulation paired with immediate access to custom practice material. Module combines a Bluebook-inspired timed practice exam interface with an integrated editor supporting portable CSV and JSON question sets, question bookmarking, and local result tracking. The client builds into a standalone browser bundle with local test persistence and zero telemetry. Import your own question sets or fork the workbench to support other examination formats.

[![Module - SAT Practice Workbench](media/overview.png)](media/walkthrough.mp4)
*Click preview above to watch recorded interface demo.*


## Take or build an exam

Open the sample exam to try the testing interface. To make your own, choose **Import questions**, load a CSV or JSON question set, and set module timing in the editor. Export the exam as JSON to reuse it elsewhere. Attempts and results stay in the browser where they were taken. Module is independent practice software.

The workbench uses fixed, author-defined modules and reports raw results. Its testing layout is inspired by Bluebook; it is independent practice software and does not provide official SAT scoring.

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

The CSV fields `section,module,minutes,prompt,answer` are required. Use `rw` or `math` for section. Put all four choices in `a,b,c,d` and use a letter A–D for the key. For numeric responses, leave all four choice columns blank and give a decimal, integer, or fraction as the key. You can quote a comma-separated list of accepted numeric values. Optional columns include `passage,explanation,skill,image,imageAlt,title`. A module can have any positive number of questions. Rows for each module share the same duration, in minutes.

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
          "explanation": "Divide both sides by 2."
        }
      ]
    }
  ]
}
```

The standard SAT format uses two 32-minute Reading and Writing modules, two 35-minute Math modules, and a 10-minute break between the sections. The official test also uses adaptive routing and scaled scoring. See [College Board's SAT structure](https://satsuite.collegeboard.org/sat/whats-on-the-test/structure). Math opens the [Desmos College Board testing calculator](https://www.desmos.com/testing/collegeboard/graphing).
