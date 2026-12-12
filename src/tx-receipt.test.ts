import assert from 'node:assert/strict';
import test from 'node:test';
import { receiptSucceeded } from './tx-receipt.js';

const HASH = '0x' + 'a'.repeat(64);
const REPLACEMENT = '0x' + 'b'.repeat(64);

test('receiptSucceeded: our own transaction, succeeded or reverted', () => {
  assert.equal(receiptSucceeded(HASH, { transactionHash: HASH, status: 'success' }), true);
  assert.equal(receiptSucceeded(HASH, { transactionHash: HASH, status: 'reverted' }), false);
  // Hash case is not a replacement.
  assert.equal(
    receiptSucceeded(HASH, { transactionHash: '0x' + 'A'.repeat(64), status: 'success' }),
    true,
  );
});

test('receiptSucceeded: a replacement receipt is unknown, not success or revert', () => {
  // waitForTransactionReceipt follows a replacement and returns its receipt. A
  // cancelled send whose replacement succeeds must not read as landed, and one
  // whose replacement reverts must not read as definitely-not-sent.
  assert.throws(
    () => receiptSucceeded(HASH, { transactionHash: REPLACEMENT, status: 'success' }),
    /was replaced by .*outcome is unknown/,
  );
  assert.throws(
    () => receiptSucceeded(HASH, { transactionHash: REPLACEMENT, status: 'reverted' }),
    /was replaced by .*outcome is unknown/,
  );
});
