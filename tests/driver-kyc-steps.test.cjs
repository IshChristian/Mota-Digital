const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), vm = require('node:vm'), ts = require('typescript');
const load = (file) => { const module = { exports: {} }; vm.runInNewContext(ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText, { exports: module.exports, module }); return module.exports; };
const { missingForStep, firstIncompleteStep, driverKindOf } = load('components/driver/driverKycSteps.ts');
const doc = 'https://x/doc.jpg';
const you = { nationalIdNumber: '1199080012345678', nationalIdFront: doc, nationalIdBack: doc, selfie: doc };
const licence = { drivingLicenseNumber: 'DL1', drivingLicenseDocument: doc, drivingLicenseExpiresAt: '2030-01-01' };
const car = { plateNumber: 'RAD123A', powertrain: 'petrol', vehicleRegistrationDocument: doc, insuranceDocument: doc, insuranceExpiresAt: '2030-01-01' };

test('a returning driver continues at the first step with something missing', () => {
  assert.equal(firstIncompleteStep({}), 0);
  assert.equal(firstIncompleteStep(you), 1);
  assert.equal(firstIncompleteStep({ ...you, ...licence }), 2);
});

test('private car owner needs no transport permit; taxi and moto drivers do', () => {
  const priv = { ...you, ...licence, ...car, driverCategory: 'private', vehicleType: 'car' };
  assert.equal(driverKindOf(priv), 'private_car');
  assert.equal(missingForStep(2, priv).length, 0);
  const moto = { ...priv, driverCategory: 'public', vehicleType: 'moto' };
  assert.deepEqual([...missingForStep(2, moto)], ['transportPermitNumber', 'transportPermitDocument', 'transportPermitExpiresAt']);
});

test('insurance is required on the vehicle step, and the driver must say how they drive', () => {
  const noInsurance = { ...car, insuranceDocument: '', driverCategory: 'private', vehicleType: 'car' };
  assert.ok(missingForStep(2, noInsurance).includes('insuranceDocument'));
  assert.equal(missingForStep(2, car)[0], 'vehicleType');
});
