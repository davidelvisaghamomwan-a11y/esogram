import fs from 'node:fs';
import path from 'node:path';

const directory = '.github/workflows';
const files = fs.readdirSync(directory).filter((file) => file.endsWith('.yml') || file.endsWith('.yaml'));
const failures = [];

for (const file of files) {
  const source = fs.readFileSync(path.join(directory, file), 'utf8');
  const block = source.match(/^concurrency:\n((?:[ \t].*(?:\n|$)|\n)*)/m);
  if (!block) continue;
  if (!/group:.*github\.run_id/.test(block[1])) {
    failures.push(file + ': concurrency group must include github.run_id so pending runs cannot replace one another');
  }
  if (!/cancel-in-progress:\s*false/.test(block[1])) {
    failures.push(file + ': cancel-in-progress must be false');
  }
}

if (failures.length) {
  console.error(failures.join('\n'));
  process.exit(1);
}

console.log('Workflow concurrency policy passed for ' + files.length + ' workflow files.');
