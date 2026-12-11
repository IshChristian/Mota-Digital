const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), vm = require('node:vm'), ts = require('typescript');
const load = (file) => { const module = { exports: {} }; vm.runInNewContext(ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText, { exports: module.exports, module }); return module.exports; };
const { isNewer, storeLinkFor } = load('components/releaseVersion.ts');

test('version comparison', () => {
  assert.equal(isNewer('1.1.0', '1.0.0'), true);
  assert.equal(isNewer('1.0.10', '1.0.9'), true);
  assert.equal(isNewer('2.0.0', '1.9.9'), true);
  assert.equal(isNewer('1.0.0', '1.0.0'), false);
  assert.equal(isNewer('1.0.0', '1.2.0'), false);
  assert.equal(isNewer('1.2', '1.0.0'), false);
});

test('each phone goes to its own store, with fallbacks', () => {
  const r = { version: '1.1.0', playStoreUrl: 'https://play', appStoreUrl: 'https://apple', websiteUrl: 'https://web' };
  assert.equal(storeLinkFor(r, 'android'), 'https://play');
  assert.equal(storeLinkFor(r, 'ios'), 'https://apple');
  assert.equal(storeLinkFor({ ...r, appStoreUrl: null }, 'ios'), 'https://web');
  assert.equal(storeLinkFor({ version: '1.1.0' }, 'android'), null);
});
