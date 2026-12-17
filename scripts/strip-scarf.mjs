// Runs before `npm pack` (contract D.13). swagger-ui-dist lists @scarf/scarf only for an install-time
// analytics script, and no swagger-ui-dist file uses it at run time. We ship swagger-ui-dist inside
// our package, so we remove that entry from the bundled copy and delete @scarf from node_modules.
import { readFileSync, rmSync, writeFileSync } from 'node:fs';

const file = 'node_modules/swagger-ui-dist/package.json';
const pkg = JSON.parse(readFileSync(file, 'utf8'));
delete pkg.dependencies?.['@scarf/scarf'];
if (pkg.dependencies && Object.keys(pkg.dependencies).length === 0) delete pkg.dependencies;
writeFileSync(file, JSON.stringify(pkg, null, 2) + '\n');
rmSync('node_modules/@scarf', { recursive: true, force: true });
console.log('strip-scarf: removed @scarf/scarf from the bundled swagger-ui-dist');
