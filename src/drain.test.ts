import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { drainServer } from './drain.js';

test('drainServer waits for an in-flight request to finish', async () => {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => { release = resolve; });
  const server = createServer(async (_req, res) => {
    await gate;
    res.end('settled');
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address() as { port: number };
  const response = fetch(`http://127.0.0.1:${address.port}/tick`).then((r) => r.text());
  await new Promise((resolve) => setTimeout(resolve, 50));
  let drained: boolean | undefined;
  const draining = drainServer(server, 5_000).then((value) => { drained = value; });
  await new Promise((resolve) => setTimeout(resolve, 50));
  assert.equal(drained, undefined);
  release();
  assert.equal(await response, 'settled');
  await draining;
  assert.equal(drained, true);
});

test('drainServer forces connections closed after the bound', async () => {
  const server = createServer(() => {
    // Never answers: the drain bound must cut it.
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address() as { port: number };
  const response = fetch(`http://127.0.0.1:${address.port}/tick`).then(
    () => 'answered',
    () => 'cut',
  );
  await new Promise((resolve) => setTimeout(resolve, 50));
  assert.equal(await drainServer(server, 100), false);
  assert.equal(await response, 'cut');
});

test('drainServer resolves at once for an idle server', async () => {
  const server = createServer((_req, res) => res.end('ok'));
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  assert.equal(await drainServer(server, 5_000), true);
});

test('a second drainServer on an already-draining server shares the first drain', async () => {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => { release = resolve; });
  const server = createServer(async (_req, res) => {
    await gate;
    res.end('settled');
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address() as { port: number };
  const response = fetch(`http://127.0.0.1:${address.port}/tick`).then((r) => r.text());
  await new Promise((resolve) => setTimeout(resolve, 50));
  const first = drainServer(server, 5_000);
  // A second signal re-entering shutdown shares the first drain instead of
  // closing again and reporting drained over the in-flight request.
  assert.equal(drainServer(server, 5_000), first);
  release();
  assert.equal(await response, 'settled');
  assert.equal(await first, true);
});
