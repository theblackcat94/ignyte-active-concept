import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const source = await readFile(new URL('../deploy/ignyte-edge-worker.js', import.meta.url), 'utf8');
const { default: worker } = await import(`data:text/javascript,${encodeURIComponent(source)}`);
const originalFetch = globalThis.fetch;
const browserRequest = (path = '/') => new Request(`https://ignyteactive.com${path}`, { headers: { Accept: 'text/html,application/xhtml+xml' } });

test.after(() => { globalThis.fetch = originalFetch; });

test('healthy origin passes through', async () => {
  globalThis.fetch = async () => new Response('store', { status: 200 });
  const response = await worker.fetch(browserRequest());
  assert.equal(response.status, 200);
  assert.equal(await response.text(), 'store');
});

test('failed browser navigation receives independent page with 503', async () => {
  let calls = 0;
  globalThis.fetch = async () => ++calls === 1
    ? new Response('origin failure', { status: 502 })
    : new Response('branded maintenance', { status: 200 });
  const response = await worker.fetch(browserRequest());
  assert.equal(response.status, 503);
  assert.equal(response.headers.get('X-Ignyte-Maintenance'), 'edge');
  assert.equal(response.headers.get('Cache-Control'), 'no-store');
  assert.equal(await response.text(), 'branded maintenance');
  assert.equal(calls, 2);
});

test('failed webhook remains an error for Stripe retry', async () => {
  let calls = 0;
  globalThis.fetch = async () => { calls++; return new Response('origin failure', { status: 502 }); };
  const response = await worker.fetch(new Request('https://ignyteactive.com/api/stripe/webhook/', { method: 'POST' }));
  assert.equal(response.status, 502);
  assert.equal(calls, 1);
});

test('retired dev only redirects browser methods', async () => {
  const get = await worker.fetch(new Request('https://dev.ignyteactive.com/shop/?x=1'));
  assert.equal(get.status, 301);
  assert.equal(get.headers.get('Location'), 'https://ignyteactive.com/shop/?x=1');
  const post = await worker.fetch(new Request('https://dev.ignyteactive.com/api/stripe/webhook/', { method: 'POST' }));
  assert.equal(post.status, 410);
});

test('backup failure still returns an inline 503 page', async () => {
  globalThis.fetch = async () => { throw new Error('unreachable'); };
  const response = await worker.fetch(browserRequest());
  assert.equal(response.status, 503);
  assert.match(await response.text(), /temporarily unavailable/);
});
