// Did the transaction we sent succeed? viem's waitForTransactionReceipt follows a
// replacement (same nonce, higher fee) and returns the replacement's receipt, whose
// transactionHash differs from the hash that was sent. Reading only that receipt's
// status would report a cancelled send as landed when the replacement succeeds, and
// as definitely-not-sent when it reverts. A different transaction's receipt says
// nothing about ours, so it throws: the outcome is unknown, not success or revert.
export function receiptSucceeded(
  hash: string,
  receipt: { transactionHash: string; status: string },
): boolean {
  if (receipt.transactionHash.toLowerCase() !== hash.toLowerCase()) {
    throw new Error(
      `transaction ${hash} was replaced by ${receipt.transactionHash}; its outcome is unknown`,
    );
  }
  return receipt.status === 'success';
}
