const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const out = path.join(root, process.env.GITHUB_OUT || 'GitHub');
const automation = path.join(root, 'github-automation');

if (!fs.existsSync(out)) throw new Error('No se encontró la carpeta GitHub generada por Vite.');

fs.writeFileSync(path.join(out, '.nojekyll'), '');
fs.copyFileSync(path.join(out, 'index.html'), path.join(out, '404.html'));
fs.copyFileSync(path.join(root, 'github-LEEME.md'), path.join(out, 'LEEME.md'));

fs.mkdirSync(path.join(out, 'scripts'), { recursive: true });
fs.copyFileSync(
  path.join(automation, 'refresh-revolico.cjs'),
  path.join(out, 'scripts', 'refresh-revolico.cjs'),
);
fs.mkdirSync(path.join(out, '.github', 'workflows'), { recursive: true });
fs.copyFileSync(
  path.join(automation, 'refresh-revolico.yml'),
  path.join(out, '.github', 'workflows', 'refresh-revolico.yml'),
);

console.log('GitHub Pages listo: .nojekyll, 404.html, LEEME.md y actualizador de Revolico creados.');
