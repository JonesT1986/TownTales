// n8n "TownTales morning summary" → "Add the quiet-site check" Code node (Dec 28 2026). Runs after "Build the email".
// Puts the visitor numbers at the top of the email, with a red line when nobody has sent anything in for 3 days.
const mail = $input.first().json;
const d = $('Get TownTales summary').first().json;
if (d.uploads_7d === undefined) return [{ json: mail }]; // the database doesn't send these numbers: leave the email as it was
const N = (x) => Number(x || 0);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const errs = Array.isArray(d.upload_errors_24h) ? d.upload_errors_24h : [];
const nErr = errs.reduce((s, e) => s + N(e.n), 0);
let top = '';
if (N(d.uploads_3d) === 0) {
  const last = d.last_upload_at ? new Date(d.last_upload_at).toLocaleDateString('en-CA', { timeZone: 'America/Regina', month: 'short', day: 'numeric' }) : '';
  top += '<p style="margin:0 0 12px;padding:12px 14px;border:2px solid #B3261E;background:#FDECEA;color:#B3261E;font-weight:bold">No uploads in 3 days, check the form.' + (last ? '<br><span style="font-weight:normal">The last one came in ' + esc(last) + '.</span>' : '') + '</p>';
}
const row = (label, val, bad) => '<tr><td style="padding:4px 16px 4px 0">' + label + '</td><td style="padding:4px 0;font-weight:bold' + (bad ? ';color:#B3261E' : '') + '">' + val + '</td></tr>';
top += '<table style="border-collapse:collapse;margin:0 0 6px;font-size:15px">' +
  row('Visitor uploads', N(d.uploads_24h) + ' in the last 24 hours, ' + N(d.uploads_7d) + ' in 7 days') +
  row('Family trees started', N(d.trees_24h) + ' in the last 24 hours, ' + N(d.trees_7d) + ' in 7 days') +
  row('Sends that failed', nErr + ' in the last 24 hours', nErr > 0) +
  row('Photos waiting for approval', N(d.photos_waiting) ? '<a href="https://www.towntales.ca/#admin" style="color:#2B5C80">' + N(d.photos_waiting) + '</a>' : '0') +
  (N(d.ai_out_of_credit) ? row('Timelines stopped, AI account out of credit', N(d.ai_out_of_credit) + ' towns', true) : '') + '</table>';
if (errs.length) top += '<ul style="padding-left:20px;margin:4px 0">' + errs.map((e) => '<li>' + esc(e.step) + ': ' + N(e.n) + (e.towns ? ' <small>(' + esc(e.towns) + ')</small>' : '') + '</li>').join('') + '</ul>';
const h2 = 'TownTales this morning</h2>';
return [{ json: { ...mail, html: mail.html.includes(h2) ? mail.html.replace(h2, () => h2 + top) : top + mail.html } }];
