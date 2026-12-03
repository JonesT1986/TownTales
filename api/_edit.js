// Private edit links (no accounts).
//   /edit            → "send me my link again" (emails any edit links held for that address)
//   /edit/hp_…       → edit an Honour Page   (the secret is in the #fragment, so it never reaches our servers or logs)
//   /edit/ft_…       → edit a family tree
// The page itself is just a shell; the browser loads the content with the secret via a database function that checks it.
const { SITE, esc, page, send, notFound } = require('./_shell');
const CSS = require('./_tree-css');
const { treeForm } = require('./_tree');

const shellPage = (res, title, main) => send(res, 200, page({ title, desc: 'Edit your TownTales page.', canonical: `${SITE}/edit`, main: `<style>${CSS}</style>${main}`, noindex: true }), 'private, no-store');

module.exports = (req, res) => {
  const id = new URL(req.url, 'http://localhost').searchParams.get('id');
  if (!id) {
    return shellPage(res, 'Send me my edit link | TownTales', `<section class="wrap stack" style="padding-top:22px">
<p class="eyebrow">Edit your page</p><h1>Send me my edit link</h1>
<p class="lede">Placed an Honour Page or a family tree and lost the email? Enter the address you used and we'll send your private link again. There are no accounts or passwords.</p>
<form class="formbox hn-form" data-tt-linkform novalidate style="max-width:560px">
<div class="field"><label for="el-email">Your email</label><input type="email" id="el-email" name="email" required autocomplete="email"></div>
<p class="err" id="el-err" role="alert"></p><button class="btn" type="submit">Email me my link</button><div id="el-done"></div>
</form></section>`);
  }
  if (/^hp_[a-f0-9]{24}$/.test(id)) {
    return shellPage(res, 'Edit your Honour Page | TownTales', `<section class="wrap stack" style="padding-top:22px">
<p class="eyebrow">Honour Page</p><h1>Edit your Honour Page</h1>
<div data-tt-edithonour data-id="${esc(id)}"><p class="muted">Loading…</p></div></section>`);
  }
  if (/^ft_[a-f0-9]{24}$/.test(id)) {
    return shellPage(res, 'Edit your family tree | TownTales', `<section class="wrap stack" style="padding-top:22px">
<p class="eyebrow">Family tree</p><h1>Edit your family tree</h1>
<p class="lede" id="ft-edit-note">Loading your tree…</p>
${treeForm({ edit: true, editId: id })}</section>`);
  }
  return notFound(res, 'That edit link looks mistyped. You can <a href="/edit">ask for a new one</a>.');
};
