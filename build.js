// Netlify build hook. Secret API keys are never injected into public browser files.
// GEOAPIFY_API_KEY is read only by functions/api/geo.mjs at runtime.
const fs = require('fs');
const path = require('path');
for (const required of ['index.html', 'menu.html', 'admin.html', 'config.js', 'data/default-menu.json']) {
  if (!fs.existsSync(path.join(__dirname, required))) throw new Error(`${required} is missing from the project root.`);
}
console.log('Chambal Masala build checks passed. Runtime secrets remain server-side.');
