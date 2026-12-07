/* One camera for every upload spot. On phones and tablets each photo file box gets a "Take photos" button.
   Shots are put into the same file box, so every form saves them exactly like photos picked from the library.
   data-cam-max on a box limits how many shots it takes; boxes without "multiple" take one. */
(function () {
  "use strict";
  if (window.ttCamera) return;
  var live = !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia), opening = false;

  var style = document.createElement("style");
  style.textContent = ".ttcam-row{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin:8px 0}" +
    ".ttcam{position:fixed;inset:0;z-index:9999;display:flex;flex-direction:column;background:#000;color:#fff}" +
    ".ttcam p{margin:0;padding:calc(10px + env(safe-area-inset-top,0px)) 12px 10px;text-align:center;font-weight:700}" +
    ".ttcam video{flex:1;min-height:0;width:100%;object-fit:contain}" +
    ".ttcam>div:last-child{display:flex;gap:10px;padding:12px 12px calc(12px + env(safe-area-inset-bottom,0px))}" +
    ".ttcam button{flex:1;font:inherit;font-weight:700;font-size:1.15rem;padding:18px 10px;border-radius:6px;border:3px solid #fff;background:#fff;color:#111;cursor:pointer}" +
    ".ttcam button.ttcam-done{background:transparent;color:#fff;flex:0 0 34%}" +
    ".ttcam img{flex:1;min-height:0;width:100%;object-fit:contain}.ttcam-big{flex:1;min-height:0;overflow:auto}.ttcam .ttcam-big img{display:block;width:250%;max-width:none;height:auto}" +
    ".ttcam-tip{flex-basis:100%;margin:0;font-weight:700}";
  document.head.appendChild(style);

  /* o: { max, taken, single, shot(blob), closed(), fallback(), refused() } */
  function open(o) {
    if (opening) return;
    if (!live) return o.fallback();
    opening = true;
    navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: "environment" }, width: { ideal: 3840 }, height: { ideal: 2160 } } })
      .then(function (s) { show(s, o); }, function () { live = false; o.refused(); })
      .then(function () { opening = false; });
  }
  function show(stream, o) {
    var box = document.createElement("div"); box.className = "ttcam";
    box.setAttribute("role", "dialog"); box.setAttribute("aria-modal", "true"); box.setAttribute("aria-label", "Camera");
    box.innerHTML = '<p aria-live="polite"></p><video playsinline autoplay muted></video><div><button type="button" class="ttcam-snap">Take picture</button><button type="button" class="ttcam-done"></button></div>';
    var video = box.querySelector("video"), note = box.querySelector("p"), snap = box.querySelector(".ttcam-snap"), done = box.querySelector(".ttcam-done");
    var n = o.taken || 0, saving = false, closed = false, overflow = document.body.style.overflow;
    done.textContent = o.single ? "Cancel" : "Done";
    function say() { note.textContent = (n ? n + (n === 1 ? " photo taken. " : " photos taken. ") : "") + (n >= o.max ? "That's the most for one send. Tap Done." : "Bright light, hold still, fill the screen. Then tap Take picture."); }
    function close() {
      if (closed) return; closed = true;
      stream.getTracks().forEach(function (t) { t.stop(); }); box.remove(); document.body.style.overflow = overflow;
      window.removeEventListener("pagehide", close); window.removeEventListener("hashchange", close); window.removeEventListener("popstate", close);
      if (o.closed) o.closed();
    }
    snap.onclick = function () {
      if (saving || n >= o.max || !video.videoWidth) return;
      saving = true;
      var cv = document.createElement("canvas"); cv.width = video.videoWidth; cv.height = video.videoHeight;
      cv.getContext("2d").drawImage(video, 0, 0);
      cv.toBlob(function (b) {
        saving = false; if (!b || closed) return;
        n++; o.shot(b);
        if (o.single) return close();
        video.style.opacity = ".2"; setTimeout(function () { video.style.opacity = ""; }, 180);
        say();
      }, "image/jpeg", 0.92);
    };
    done.onclick = close;
    box.addEventListener("keydown", function (ev) { if (ev.key === "Escape") close(); });
    window.addEventListener("pagehide", close); window.addEventListener("hashchange", close); window.addEventListener("popstate", close);
    document.body.appendChild(box); document.body.style.overflow = "hidden";
    video.srcObject = stream; var pl = video.play(); if (pl && pl.catch) pl.catch(function () {});
    say(); snap.focus();
  }
  window.ttCamera = { open: open };

  /* Tap any preview to see it big and check the words can be read before sending. */
  document.addEventListener("click", function (ev) {
    var img = ev.target; if (!img.matches || !img.matches(".fh-thumbs img, [data-prev] img, #cl-prev img, .hn-prev img, #cp-prev img, #mp-prev img")) return;
    ev.preventDefault();
    var box = document.createElement("div"); box.className = "ttcam";
    box.setAttribute("role", "dialog"); box.setAttribute("aria-modal", "true"); box.setAttribute("aria-label", "Check your photo");
    box.innerHTML = '<p>Can you read it? Slide to look around. If it\'s blurry or dark, remove it and take it again.</p><div class="ttcam-big"></div><div><button type="button">Close</button></div>';
    var big = document.createElement("img"); big.src = img.src; big.alt = ""; box.querySelector(".ttcam-big").appendChild(big);
    var overflow = document.body.style.overflow;
    function close() { box.remove(); document.body.style.overflow = overflow; window.removeEventListener("hashchange", close); }
    box.querySelector("button").onclick = close; window.addEventListener("hashchange", close);
    box.addEventListener("keydown", function (e) { if (e.key === "Escape") close(); });
    document.body.appendChild(box); document.body.style.overflow = "hidden"; box.querySelector("button").focus();
  });

  /* ---------- add the button to every photo file box ---------- */
  var touch = window.matchMedia && matchMedia("(pointer: coarse)").matches;
  try { new DataTransfer(); } catch (e) { return; } // very old browsers keep the plain file box
  if (!touch) return;

  function put(input, files) {
    var dt = new DataTransfer();
    files.forEach(function (f) { dt.items.add(f); });
    input.files = dt.files;
  }
  function changed(input) {
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new Event("change", { bubbles: true }));
  }
  function enhance(input) {
    input.setAttribute("data-ttcam", "1");
    var many = input.multiple, row = document.createElement("div"), btn = document.createElement("button"),
      clear = document.createElement("button"), msg = document.createElement("span"), native = null;
    row.className = "ttcam-row";
    btn.type = clear.type = "button"; btn.className = "btn alt"; clear.className = "btn alt sm";
    btn.textContent = many ? "📷 Take photos" : "📷 Take a photo";
    clear.textContent = "Start over"; clear.hidden = true;
    msg.className = "hint"; msg.setAttribute("role", "status");
    var tip = document.createElement("p"); tip.className = "ttcam-tip hint";
    tip.textContent = "Make it easy to read: bright light, lay pages flat, hold the phone straight above, no shadows or glare.";
    row.appendChild(tip); row.appendChild(btn); row.appendChild(clear); row.appendChild(msg);
    input.insertAdjacentElement("afterend", row);

    function add(blobs) {
      var files = blobs.map(function (b) {
        input._ttSeq = (input._ttSeq || 0) + 1; // short names keep the book uploader in the order taken
        return new File([b], "camera-" + input._ttSeq + ".jpg", { type: "image/jpeg", lastModified: Date.now() });
      });
      input._ttShots = true;
      put(input, many ? Array.prototype.slice.call(input.files).concat(files) : files);
      changed(input);
    }
    btn.addEventListener("click", function () {
      if (input.disabled) return;
      var max = many ? (input.getAttribute("data-cam-max") === null ? 2000 : +input.getAttribute("data-cam-max")) : 1, shots = [];
      msg.textContent = "";
      if (max < 1) { msg.textContent = "That's the most photos for one send."; return; }
      open({
        max: max, single: !many,
        shot: function (b) { shots.push(b); },
        closed: function () { if (shots.length && input.isConnected) add(shots); btn.focus(); },
        fallback: function () { // the browser won't open a live camera: use the phone's own camera app, one shot per tap
          if (!native) {
            native = document.createElement("input"); native.type = "file"; native.accept = "image/*"; native.hidden = true;
            native.setAttribute("capture", "environment"); row.appendChild(native);
            native.addEventListener("change", function (ev) { ev.stopPropagation(); if (native.files.length) add([native.files[0]]); native.value = ""; });
          }
          native.click();
        },
        refused: function () { msg.textContent = "We couldn't open the camera here. Tap the button again to use your phone's camera."; }
      });
    });
    // After camera shots, choosing from the library adds to them instead of replacing them.
    input.addEventListener("click", function () { input._ttKept = many && input._ttShots && input.files.length ? Array.prototype.slice.call(input.files) : null; });
    input._ttSync = function () { clear.hidden = !(many && input._ttShots && input.files.length); if (!input.files.length) input._ttShots = false; };
    clear.addEventListener("click", function () { if (input.disabled) return; input.value = ""; changed(input); });
  }
  // Capture phase: runs before the form's own change handler.
  document.addEventListener("change", function (ev) {
    var input = ev.target; if (!input || !input._ttSync) return;
    var kept = input._ttKept; input._ttKept = null;
    if (kept) put(input, kept.concat(Array.prototype.slice.call(input.files)));
    setTimeout(input._ttSync, 0);
  }, true);

  function scan() {
    Array.prototype.forEach.call(document.querySelectorAll('input[type="file"]:not([data-ttcam]):not([capture]):not([hidden])'), function (i) {
      if (/image\//.test(i.accept || "")) enhance(i);
    });
  }
  var queued = false;
  new MutationObserver(function () {
    if (queued) return; queued = true;
    setTimeout(function () { queued = false; scan(); }, 60);
  }).observe(document.documentElement, { childList: true, subtree: true });
  scan();
})();
