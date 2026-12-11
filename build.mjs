import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { build } from 'esbuild';
import { parseImport } from './data.js';

const bankPath = 'resources/imports/sat-question-bank.json';
let bank = [];
if (!process.argv.includes('--public')) {
  try {
    bank = parseImport(await readFile(bankPath, 'utf8'), bankPath);
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
}

const result = await build({
  entryPoints: ['app.js'],
  bundle: true,
  write: false,
  format: 'iife',
  target: ['es2022'],
  define: { __DEFAULT_QUESTION_BANK__: JSON.stringify(bank) },
});
const [template, css, libraryCss, welcomeCss] = await Promise.all([
  readFile('index.html', 'utf8'),
  readFile('style.css', 'utf8'),
  readFile('library.css', 'utf8'),
  readFile('welcome.css', 'utf8'),
]);
const script = result.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
const page = template
  .replace('<!-- APP_STYLE -->', () => '<style>\n' + css + '\n' + libraryCss + '\n' + welcomeCss + '\n</style>')
  .replace('<!-- APP_SCRIPT -->', () => '<script>\n' + script + '\n</script>');
await mkdir('dist', { recursive: true });
await writeFile('dist/index.html', page);
const bankCount = bank.reduce((total, exam) => total + exam.modules.reduce((count, module) => count + module.questions.length, 0), 0);
console.log(`Built dist/index.html (${bankCount} additional built-in questions)`);
