const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
const js = ts.transpileModule(fs.readFileSync('utils/recentSearches.ts', 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true } }).outputText;
const data = new Map();
const storage = { async getItem(key) { return data.get(key) ?? null; }, async setItem(key, value) { data.set(key, value); }, async removeItem(key) { data.delete(key); } };
const moduleObject = { exports: {} };
new Function('require', 'module', 'exports', js)((name) => { if (name === '@react-native-async-storage/async-storage') return storage; throw Error(name); }, moduleObject, moduleObject.exports);
const { saveRecentSearch, getRecentSearches, removeRecentSearch, clearAllRecentSearches } = moduleObject.exports;
(async () => {
  const saves = [];
  for (let i = 0; i < 12; i++) {
    saves.push(saveRecentSearch('a', { id:`u${i}`, type:'person', username:`u${i}`, name:`User ${i}`, timestamp:i }));
    saves.push(saveRecentSearch('a', { id:`tag${i}`, type:'hashtag', name:`tag${i}`, hashtagName:`tag${i}`, timestamp:i }));
  }
  await Promise.all(saves);
  let rows = await getRecentSearches('a');
  assert.equal(rows.length, 20);
  assert.equal(rows.filter((item) => item.type === 'person').length, 10);
  assert.equal(rows.filter((item) => item.type === 'hashtag').length, 10);
  await saveRecentSearch('a', { id:'U11', type:'person', username:'u11', name:'Updated', timestamp:50 });
  rows = await getRecentSearches('a');
  assert.equal(rows[0].name, 'Updated');
  assert.equal(rows.filter((item) => item.id.toLowerCase() === 'u11').length, 1);
  await saveRecentSearch('b', { id:'private', type:'person', name:'Private', timestamp:2 });
  await removeRecentSearch('a', 'person', 'U11');
  assert.ok(!(await getRecentSearches('a')).some((item) => item.id === 'U11'));
  await saveRecentSearch('a', { id:'loc', type:'place', name:'Coffee', timestamp:99 });
  assert.equal((await getRecentSearches('a'))[0].type, 'place');
  await removeRecentSearch('a','place','loc');
  assert.ok(!(await getRecentSearches('a')).some((item) => item.id === 'loc'));
  await clearAllRecentSearches('a');
  assert.deepEqual(await getRecentSearches('a'), []);
  assert.equal((await getRecentSearches('b'))[0].id, 'private');
  console.log('Recent searches deduplication, limits, concurrency and account isolation passed');
})().catch((error) => { console.error(error); process.exitCode = 1; });
