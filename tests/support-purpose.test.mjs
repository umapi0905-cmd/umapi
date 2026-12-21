import test from 'node:test';
import assert from 'node:assert/strict';
import purposes from '../lib/support-purpose.cjs';

test('Each demo gift shows the farm amount and the remaining service fee', () => {
  for (const [total,horse,service] of [[300,210,90],[3000,2100,900],[10000,7000,3000]]) {
    assert.deepEqual(purposes.estimate(total), {horse,service});
  }
  assert.equal(purposes.horseRate + purposes.serviceFeeRate,100);
  for (let quantity=1; quantity<=10; quantity++) {
    const {horse,service} = purposes.estimate(300*quantity);
    assert.equal(horse,210*quantity);
    assert.equal(horse+service,300*quantity);
  }
});

test('Usage accepts only distinct options and can be cleared', () => {
  for (const valid of [[],['feed'],['feed','health','hooves','stable','care','other']]) {
    assert.ok(purposes.validCategories(valid));
  }
  for (const invalid of [null,'feed',{},['feed','feed'],['unknown'],['constructor'],['__proto__'],[['care']],['feed',20]]) {
    assert.equal(purposes.validCategories(invalid), false);
  }
});
