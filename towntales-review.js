/* Private review copy page (/review/<token>). */
(function () {
  "use strict";
  var box = document.getElementById("rv"); if (!box) return;
  var token = box.getAttribute("data-token"), key = box.getAttribute("data-key");
  var URL_ = "https://zpqwrzsgpwwjrlbnfynn.supabase.co/functions/v1/admin-hub";
  var $ = function (id) { return document.getElementById(id); };
  function call(action, extra) {
    return fetch(URL_, { method: "POST", headers: { "Content-Type": "application/json", apikey: key }, body: JSON.stringify(Object.assign({ action: action, token: token }, extra || {})) })
      .then(function (r) { if (r.ok) return r; return r.json().then(function (j) { throw new Error(j.error || "Please try again."); }); });
  }
  call("review-info").then(function (r) { return r.json(); }).then(function (j) {
    $("rv-title").textContent = j.title;
    $("rv-hello").textContent = "Hi " + j.name + ". This copy is yours until " + new Date(j.expires_at).toLocaleDateString("en-CA", { month: "long", day: "numeric" }) + ".";
    if (j.approved) $("rv-msg").textContent = "You've already told us it looks good. Thank you.";
    $("rv-body").hidden = false;
  }).catch(function (e) { $("rv-title").textContent = e.message; });
  $("rv-open").addEventListener("click", function () {
    var b = this; b.disabled = true; $("rv-wait").textContent = "Getting your copy. This can take a minute…";
    call("review-pdf").then(function (r) { return r.blob(); }).then(function (blob) {
      var a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "review-copy.pdf"; a.className = "btn";
      a.textContent = "Your copy is ready: tap to open"; $("rv-wait").textContent = ""; b.replaceWith(a);
    }).catch(function (e) { b.disabled = false; $("rv-wait").textContent = e.message; });
  });
  $("rv-good").addEventListener("click", function () {
    var b = this; b.disabled = true;
    call("review-answer", { ok: true }).then(function () { $("rv-msg").textContent = "Thank you. We've noted that it looks good."; })
      .catch(function (e) { b.disabled = false; $("rv-msg").textContent = e.message; });
  });
  $("rv-form").addEventListener("submit", function (ev) {
    ev.preventDefault();
    var f = this, err = $("rv-err"); err.textContent = "";
    if (!f.elements.note.value.trim()) { err.textContent = "Tell us what's wrong."; return; }
    call("review-answer", { page: f.elements.page.value, note: f.elements.note.value }).then(function () {
      f.reset(); $("rv-msg").textContent = "Thank you. We got it. Add another if you find more.";
    }).catch(function (e) { err.textContent = e.message; });
  });
})();
