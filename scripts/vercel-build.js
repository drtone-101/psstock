// Vercel build: copy index.html to public/. If the jsQR vendor block is empty
// (deploy uploads without the 130 KB vendored copy), fill it from the npm package.
'use strict';
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..');
let html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const empty = /<script id="vendor-jsqr">\s*<\/script>/;
if (empty.test(html)) {
  const lib = fs.readFileSync(require.resolve('jsqr/dist/jsQR.js'), 'utf8');
  if (lib.includes('</script')) throw new Error('unexpected </script in jsQR');
  html = html.replace(empty, () => '<script id="vendor-jsqr">\n' + lib + '\n</script>');
}
fs.mkdirSync(path.join(root, 'public'), { recursive: true });
fs.writeFileSync(path.join(root, 'public', 'index.html'), html);
console.log('public/index.html written', html.length, 'bytes');
