import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { build } from 'esbuild';

const result = await build({
  entryPoints: ['app.js'],
  bundle: true,
  write: false,
  format: 'iife',
  target: ['es2022'],
});
const [template, css, libraryCss] = await Promise.all([
  readFile('index.html', 'utf8'),
  readFile('style.css', 'utf8'),
  readFile('library.css', 'utf8'),
]);
const script = result.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
const page = template
  .replace('<!-- APP_STYLE -->', () => '<style>\n' + css + '\n' + libraryCss + '\n</style>')
  .replace('<!-- APP_SCRIPT -->', () => '<script>\n' + script + '\n</script>');
await mkdir('dist', { recursive: true });
await writeFile('dist/index.html', page);
console.log('Built dist/index.html');
