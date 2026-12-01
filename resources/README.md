# SAT practice library

Start with `official-practice-tests/digital/` for printable SAT practice tests 4–11. Matching answer explanations and scoring guides are in `answer-keys/digital/`. The printable tests use a nonadaptive format.

`released-past-papers/` contains paper-era Question-and-Answer Service (QAS) booklets and keys from [SATArchive](https://www.satarchive.com/sat/). The older practice booklets are in `official-practice-tests/linear/` and `official-practice-tests/pre-2016/`. Expect differences in timing, structure, and question types across eras.

For additional practice, see [Bluebook](https://bluebook.collegeboard.org/students/practice), the [Student Question Bank](https://satsuite.collegeboard.org/practice/student-question-bank), and [Khan Academy's Digital SAT prep](https://www.khanacademy.org/digital-sat). The Student Question Bank is available through a College Board student account. The downloaded dataset snapshots in `datasets/` come from the third-party hosts listed in the manifest and can overlap with the official practice materials or each other.

The workbench's **Import questions** dialog accepts JSON or CSV sets from `resources/imports/`. The tools below prepare these files. PDFs are ready to read as downloaded.

`sat-question-bank.json` contains all 3,770 questions with source difficulty ratings. It preserves tables, figures, and equations, and the converter recovers missing structured keys from the source answer explanations. The CSV contains the 945 questions that fit the plain-text format. The local app build embeds the JSON automatically when it is present. To rebuild the files and the local app, run:

```sh
npm run convert -- --source sat-question-bank resources/datasets/cb-question-bank-3770.json
npm run build
```

## Layout

| Folder | Purpose |
| --- | --- |
| `official-practice-tests/` | Full-length or section PDFs from the official provider (question books, section PDFs). |
| `answer-keys/` | Answer-key PDFs/JSON that belong to files in `official-practice-tests/`. Kept separate so answers are never guessed. |
| `question-banks/` | Official sample questions and mirrored question-bank PDFs. |
| `third-party/` | Supplemental practice, including PSAT booklets, essay practice, and study guides. |
| `released-past-papers/` | Mirrored QAS booklets and answer keys. |
| `datasets/` | Third-party snapshots in JSON, JSONL, JavaScript and Parquet. |
| `imports/` | **Generated output.** Normalized `<source>.json` + `<source>.csv`, PDF `.candidates.json`, and text dumps. |
| `manifest.tsv` | One download per line: `URL<TAB>target/relative/path<TAB>optional note`. Lines starting with `#` are comments. |
| `download-log.tsv` | Append-only audit log of every download attempt. |

## Pipeline

1. **List sources** in `resources/manifest.tsv`. Use forward slashes in the target column; paths are resolved under `resources/`.
2. **Download:**

   ```sh
   npm run download                          # all manifest rows
   npm run download -- --only math           # rows matching a substring
   npm run download -- --dry-run             # show what would happen
   npm run download -- --force               # re-download even if >12 KB exists
   npm run download -- --manifest resources/manifest.tsv
   ```

   PDFs are rejected unless the bytes start with `%PDF` and the content type is not HTML. Existing files larger than 12 KB are skipped unless `--force`. Each attempt is logged with timestamp, status, HTTP code, bytes, URL, target and error.

3. **Extract PDF candidates:**

   ```sh
   npm run pdf -- resources/official-practice-tests/practice-test-1.pdf
   npm run pdf -- --force resources/answer-keys/answers-1.pdf
   npm run pdf                                # scans official-practice-tests, third-party, answer-keys
   ```

   Writes `<name>.txt` next to the PDF with `=== PAGE n ===` markers, then `resources/imports/<name>.candidates.json`. Review the extracted prompts, choices, and numbering against the source PDF. Extraction does not include the answers.

4. **Match reviewed PDF candidates to an answer key.** Create an answer-key CSV with `source,module,number,answer`. Copy `source` from the candidate JSON, use the selected module number, and provide an explicit answer for each reviewed question. Match every key to exactly one candidate.

   ```sh
   node tools/pdf-import.mjs --section math --module 1 reviewed.candidates.json keys.csv
   node tools/pdf-import.mjs --section rw --module 1 --key keys.csv reviewed.candidates.json
   ```

   The tool validates the combined exam and writes importable JSON and CSV under `resources/imports/`. Use `--source` to choose the output filename, `--title` to choose the exam title, and `--minutes` to change the module length.

5. **Convert loose JSON/CSV/TSV:**

   ```sh
   npm run convert -- --source algebra-warmup resources/datasets/algebra.csv
   npm run convert -- --source mixed --section math resources/datasets/export.json
   npm run convert                            # scans imports/ and datasets/, excludes generated output and *.candidates.json
   ```

   Handles prompt/answer alias columns, letter/full-text/0-based-index answers, quoted-CSV and TSV, and LaTeX-ish text (delimiters kept; `\(` `\)` stripped). It only emits an answer it can prove from the choices; unmappable records are dropped and counted. Dedupes on normalized prompt text. Writes `resources/imports/<source>.json` in the app's JSON shape plus `<source>.csv` with columns `section,module,minutes,prompt,answer,a,b,c,d,passage,explanation,skill,difficulty`.

6. **Import into the app:** open the workbench, choose **Import questions**, and load `resources/imports/<source>.json` (or the CSV). Set module timing and break in the editor if needed.

## Format reminders

- `section` is `rw` or `math`; multiple-choice questions need exactly four choices and an `A`–`D` key.
- Numeric-response questions have `choices: []` and a numeric key (decimal, integer, fraction, or comma-separated accepted values).
- `difficulty` is `easy`, `medium`, or `hard`.
- The full import contract is documented in the repository `README.md`.

## Copyright

College Board / SAT material is made available for personal practice only. Do not redistribute official question books, answer keys, or extracted text publicly, and do not commit downloaded PDFs to a public repository. Third-party sets keep their own licenses; verify permission before sharing. Extracted candidates are for your own study workflow.
