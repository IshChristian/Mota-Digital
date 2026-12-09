const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), vm = require('node:vm'), ts = require('typescript');
const load = (file) => { const module = { exports: {} }; vm.runInNewContext(ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText, { exports: module.exports, module }); return module.exports; };
const { friendlyMessage, UPDATING_MESSAGE, SERVER_MESSAGE, NETWORK_MESSAGE } = load('utils/friendlyError.ts');

test('technical server text is never shown', () => {
  assert.equal(friendlyMessage(404, 'Route PATCH /api/kyc/me/draft not found'), UPDATING_MESSAGE);
  assert.equal(friendlyMessage(500, 'Cast to ObjectId failed for value "x"'), SERVER_MESSAGE);
  assert.equal(friendlyMessage(500, 'E11000 duplicate key error collection: users'), SERVER_MESSAGE);
  assert.equal(friendlyMessage(500, 'Server error'), SERVER_MESSAGE);
  assert.equal(friendlyMessage(502, '<!DOCTYPE html><html>Bad gateway</html>'), SERVER_MESSAGE);
  assert.equal(friendlyMessage(400, 'Request failed with status code 400'), SERVER_MESSAGE);
  assert.equal(friendlyMessage(undefined, '', true), NETWORK_MESSAGE);
});

test('admin becomes MOTA support, and field names become words', () => {
  assert.equal(friendlyMessage(403, 'Account is deactivated. Contact admin.'), 'Account is deactivated. Contact MOTA support.');
  assert.equal(friendlyMessage(400, 'Missing required KYC fields: transportPermitNumber, insuranceDocument'), 'Missing required KYC fields: transport permit number, insurance document');
});

test('plain business messages pass through unchanged', () => {
  assert.equal(friendlyMessage(400, 'Choose a pickup point first.'), 'Choose a pickup point first.');
  assert.equal(friendlyMessage(409, 'Your documents were already sent for review.'), 'Your documents were already sent for review.');
});
