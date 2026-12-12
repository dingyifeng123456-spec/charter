import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkedTickPolicy } from './bazaar-tick.mjs';

const door = { payTo: '0x00000000000000000000000000000000000000aa' };

test('checkedTickPolicy accepts a usable door payTo and tick price', () => {
  assert.equal(typeof checkedTickPolicy(door, { tickPrice: '10000' }), 'function');
});

test('checkedTickPolicy rejects unusable payTo or tick price', () => {
  assert.equal(checkedTickPolicy({ payTo: 'not-an-address' }, { tickPrice: '10000' }), null);
  assert.equal(checkedTickPolicy(door, { tickPrice: '0' }), null);
  assert.equal(checkedTickPolicy(door, { tickPrice: '1.5' }), null);
  assert.equal(checkedTickPolicy(door, {}), null);
  assert.equal(checkedTickPolicy(null, { tickPrice: '10000' }), null);
});
