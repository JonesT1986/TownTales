// Dec 6 2026: memorial video links (YouTube / Vimeo click-to-play, other sites as a plain link). Usage: node test/video-links.mjs
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { mockFetch } = require('./fixtures');
globalThis.fetch = mockFetch;
process.env.HONOUR_PAYMENT_LINK = 'https://buy.stripe.com/test_abc123'; process.env.STRIPE_SECRET_KEY = 'rk_test_abc';
const rem = require('../api/remembrance');

const call = (url) => new Promise((resolve) => {
  let body = '';
  const res = { statusCode: 200, setHeader() {}, end(c) { if (c != null) body += c; resolve({ status: res.statusCode, body }); } };
  Promise.resolve(rem({ url, headers: {} }, res)).catch((e) => resolve({ status: 'THREW', body: e.stack }));
});
const page = (id) => call(`/api/remembrance?slug=wapella-sk&id=${id}`);
const robots = (html) => (html.match(/<meta name="robots" content="([^"]*)">/) || [])[1] || '';
let fails = 0;
const t = async (name, fn) => { try { await fn(); console.log('ok  ', name); } catch (e) { fails++; console.log('FAIL', name, '\n   ', e.message); } };

await t('a video alone shows, click-to-play with our thumbnail, but the page stays noindex', async () => {
  const r = await page('wap-0007');
  assert.equal(r.status, 200);
  assert.ok(r.body.includes('data-tt-video="https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?autoplay=1&amp;rel=0"'));
  assert.ok(r.body.includes('<img src="https://zpqwrzsgpwwjrlbnfynn.supabase.co/storage/v1/object/public/honour/video/wap-0007/a.jpg"'));
  assert.ok(!/<iframe/.test(r.body), 'no player until pressed');
  assert.ok(!r.body.includes('ytimg.com'), 'no YouTube thumbnail request');
  assert.ok(r.body.includes('Service for &lt;Tom&gt; &amp; family'));
  assert.ok(r.body.includes('rel="nofollow ugc noopener"'));
  assert.equal(robots(r.body), 'noindex,follow');
  assert.match(r.body, /<details class="rm-create" id="create" open>/, 'still "Create this page"');
});
await t('a bad stored row renders nothing', async () => {
  const r = await page('wap-0007');
  assert.ok(!r.body.includes('javascript:alert'));
  assert.ok(!r.body.includes('<script>x'));
  assert.equal((r.body.match(/class="rm-video"/g) || []).length, 1);
  assert.match(r.body, /<h2 id="rm-videos-h">Video<\/h2>/);
});
await t('Vimeo (unlisted hash) plays with dnt; other sites are a plain nofollow link', async () => {
  const r = await page('wap-0005');
  assert.ok(r.body.includes('data-tt-video="https://player.vimeo.com/video/76979871?autoplay=1&amp;dnt=1&amp;h=8f2e1a9b3c"'));
  assert.ok(r.body.includes('Watch on Vimeo'));
  assert.ok(r.body.includes('<a href="https://www.smithfuneralhome.ca/obituaries/james-irvine" rel="nofollow ugc noopener" target="_blank">Watch the tribute video</a> <span class="small muted">on smithfuneralhome.ca</span>'));
  assert.match(r.body, /<h2 id="rm-videos-h">Videos<\/h2>/);
  assert.equal(robots(r.body), 'index,follow', 'biography still makes it indexable');
});
await t('pending video is not shown', async () => {
  const r = await page('wap-0006');
  assert.ok(!r.body.includes('aaaaaaaaaaa'));
  assert.ok(!r.body.includes('rm-videos'));
});
await t('form offers the video field until the page has 3 videos', async () => {
  assert.ok((await page('wap-0002')).body.includes('id="cp-video"'));
  assert.ok((await page('wap-0005')).body.includes('id="cp-video"'));
  const full = await page('wap-0008');
  assert.ok(!full.body.includes('id="cp-video"'));
  assert.equal((full.body.match(/class="rm-video"/g) || []).length, 3);
  assert.equal(robots(full.body), 'noindex,follow');
});
console.log(fails ? `\n${fails} failed` : '\nall passed');
process.exit(fails ? 1 : 0);
