// /family-photos/checkout?tree=<tree id> → Stripe Checkout: 50 more family photos for one tree (anyone in it), $29.99 once (Dec 23 2026).
// The price lives here, not on the page. The book-orders webhook adds the photos to the tree once Stripe says it is paid.
const { SITE, SB, KEY } = require('./_shell');
const bp = require('./_bookprice');
const PRICE_CENTS = 2999, PHOTOS = 50;

module.exports = async (req, res) => {
  const id = String(new URL(req.url, 'http://localhost').searchParams.get('tree') || '');
  let slug = '';
  const go = (to) => { res.statusCode = 303; res.setHeader('Location', to); res.setHeader('Cache-Control', 'no-store'); res.setHeader('X-Robots-Tag', 'noindex'); return res.end(); };
  const back = () => go(slug ? `/?photos=unavailable#fam-edit-${slug}` : '/#families');
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id) || !bp.stripeReady()) return back();
  try {
    const r = await fetch(`${SB}/rest/v1/rpc/family_photo_checkout`, { method: 'POST', headers: { apikey: KEY, Authorization: 'Bearer ' + KEY, 'Content-Type': 'application/json' }, body: JSON.stringify({ p_tree: id }) });
    const t = r.ok ? await r.json() : null;
    if (!t || !t.slug) return back();
    slug = t.slug;
    const base = {
      mode: 'payment', client_reference_id: 'famphotos_' + t.id,
      success_url: `${SITE}/?photos=paid#fam-edit-${slug}`, cancel_url: `${SITE}/#fam-edit-${slug}`,
      line_items: [{ quantity: 1, price_data: { currency: 'cad', unit_amount: PRICE_CENTS, product_data: { tax_code: 'txcd_10000000', name: `${PHOTOS} more family photos`, description: `For the family tree "${String(t.title).slice(0, 120)}". For anyone in the tree. Paid once, no subscription.` } } }],
      metadata: { tree: t.id, photos: PHOTOS },
    };
    const post = (body) => fetch('https://api.stripe.com/v1/checkout/sessions', { method: 'POST', headers: { Authorization: 'Bearer ' + String(process.env.STRIPE_SECRET_KEY).trim(), 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(bp.form(body)) }).then(async (x) => ({ ok: x.ok, j: await x.json().catch(() => ({})) }));
    let s = await post({ ...base, automatic_tax: { enabled: 'true' } }); // same as the book checkout: sell without tax rather than lose the order
    if (!s.ok || !s.j.url) { console.error('photo pack tax', String((s.j.error && s.j.error.message) || '').slice(0, 200)); s = await post(base); }
    if (!s.ok || !s.j.url) throw new Error('Stripe: ' + ((s.j.error && s.j.error.message) || 'no url'));
    return go(s.j.url);
  } catch (e) { console.error('photo pack checkout', String(e.message || e).slice(0, 300)); return back(); }
};
