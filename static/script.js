(() => {
  "use strict";

  const MAX_BYTES = 12 * 1024 * 1024; // matches MAX_CONTENT_LENGTH in app.py
  const ALLOWED = ["png", "jpg", "jpeg", "webp", "pdf"];
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const $ = (id) => document.getElementById(id);
  const form = $("upload-form");
  const input = $("certificate");
  const dropzone = $("dropzone");
  const dzEmpty = $("dz-empty");
  const dzPreview = $("dz-preview");
  const previewImg = $("preview-img");
  const previewPdf = $("preview-pdf");
  const fileRow = $("file-row");
  const fileName = $("file-name");
  const fileSize = $("file-size");
  const clearBtn = $("clear-btn");
  const submitBtn = $("submit-btn");
  const statusEl = $("status");
  const emptyState = $("empty-state");
  const resultEl = $("result");
  const errorEl = $("error");

  let currentFile = null;
  let previewURL = null;
  let slowTimer = null;

  const VERDICTS = {
    "Likely Genuine": {
      key: "genuine",
      label: "Likely genuine",
      text: "No strong signs of editing, AI generation or forgery turned up.",
    },
    "Possibly AI-Generated": {
      key: "ai",
      label: "Possibly AI-generated",
      text: "The file or its wording matches patterns common in AI-generated certificates.",
    },
    "Likely Altered / Tampered": {
      key: "altered",
      label: "Likely altered or tampered",
      text: "Parts of the image look edited, or copied from elsewhere on the page.",
    },
    "Likely Fake": {
      key: "fake",
      label: "Likely fake",
      text: "Several checks raised concerns, without one single clear cause.",
    },
  };

  const SIGNALS = [
    { key: "ela", name: "Edit traces", tech: "Error level analysis" },
    { key: "copy_move", name: "Duplicated parts", tech: "Copy-move detection" },
    { key: "metadata", name: "File history", tech: "Metadata / EXIF" },
    { key: "text_verification", name: "Wording and fields", tech: "Text verification" },
  ];

  const CHIP = { clear: "Clear", review: "Review", flagged: "Flagged", skipped: "Skipped" };

  /* ---------- helpers ---------- */

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function extOf(name) {
    const i = name.lastIndexOf(".");
    return i === -1 ? "" : name.slice(i + 1).toLowerCase();
  }

  function formatSize(bytes) {
    if (bytes < 1024 * 1024) return Math.max(1, Math.round(bytes / 1024)) + " KB";
    return (bytes / (1024 * 1024)).toFixed(1) + " MB";
  }

  function showPanel(which) {
    emptyState.hidden = which !== "empty";
    resultEl.hidden = which !== "result";
    errorEl.hidden = which !== "error";
  }

  function showError(title, message) {
    errorEl.replaceChildren(el("strong", "", title), el("span", "", message));
    showPanel("error");
  }

  /* ---------- file handling ---------- */

  function setFile(file) {
    if (!file) return;

    if (!ALLOWED.includes(extOf(file.name))) {
      showError("That file type isn't supported", "Use a PNG, JPG, WEBP or PDF file.");
      return;
    }
    if (file.size > MAX_BYTES) {
      showError("That file is too large", "The limit is 12 MB. Try a smaller scan or export.");
      return;
    }

    if (previewURL) URL.revokeObjectURL(previewURL);
    previewURL = null;
    currentFile = file;

    if (extOf(file.name) === "pdf") {
      previewImg.hidden = true;
      previewImg.removeAttribute("src");
      previewPdf.hidden = false;
    } else {
      previewURL = URL.createObjectURL(file);
      previewImg.src = previewURL;
      previewImg.hidden = false;
      previewPdf.hidden = true;
    }

    dzEmpty.hidden = true;
    dzPreview.hidden = false;
    dropzone.classList.add("has-file");

    fileName.textContent = file.name;
    fileSize.textContent = formatSize(file.size);
    fileRow.hidden = false;

    submitBtn.disabled = false;
    statusEl.textContent = "";
    showPanel("empty");
  }

  function clearFile() {
    currentFile = null;
    input.value = "";
    if (previewURL) URL.revokeObjectURL(previewURL);
    previewURL = null;
    previewImg.removeAttribute("src");
    previewImg.hidden = true;
    previewPdf.hidden = true;

    dzPreview.hidden = true;
    dzEmpty.hidden = false;
    dropzone.classList.remove("has-file", "is-scanning", "is-over");
    fileRow.hidden = true;

    submitBtn.disabled = true;
    submitBtn.textContent = "Check certificate";
    statusEl.textContent = "";
    resultEl.replaceChildren();
    showPanel("empty");
  }

  input.addEventListener("change", () => {
    if (input.files && input.files[0]) setFile(input.files[0]);
  });

  clearBtn.addEventListener("click", clearFile);

  ["dragenter", "dragover"].forEach((type) =>
    dropzone.addEventListener(type, (e) => {
      e.preventDefault();
      dropzone.classList.add("is-over");
    })
  );
  ["dragleave", "drop"].forEach((type) =>
    dropzone.addEventListener(type, (e) => {
      e.preventDefault();
      dropzone.classList.remove("is-over");
    })
  );
  dropzone.addEventListener("drop", (e) => {
    const file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
    if (file) setFile(file);
  });

  // Stop the browser from navigating to a file dropped outside the zone
  ["dragover", "drop"].forEach((type) =>
    window.addEventListener(type, (e) => e.preventDefault())
  );

  /* ---------- submit ---------- */

  function setBusy(busy) {
    dropzone.classList.toggle("is-scanning", busy);
    submitBtn.disabled = busy || !currentFile;
    submitBtn.textContent = busy ? "Checking\u2026" : "Check certificate";
    clearTimeout(slowTimer);
    if (busy) {
      statusEl.textContent = "Reading the certificate and running four checks\u2026";
      slowTimer = setTimeout(() => {
        statusEl.textContent =
          "Still working. A first check on a free server can take up to a minute.";
      }, 8000);
    }
  }

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!currentFile) return;

    setBusy(true);
    showPanel("empty");

    const body = new FormData();
    body.append("certificate", currentFile);

    try {
      const res = await fetch("/api/analyze", { method: "POST", body });
      const data = await res.json().catch(() => null);
      setBusy(false);

      if (!res.ok) {
        const message =
          res.status === 413
            ? "That file is too large. The limit is 12 MB."
            : (data && data.error) || "The server returned an error (" + res.status + ").";
        statusEl.textContent = "";
        showError("The check didn't finish", message);
        return;
      }
      if (!data) {
        statusEl.textContent = "";
        showError("The check didn't finish", "The server sent back something unreadable.");
        return;
      }

      renderResult(data);
    } catch (err) {
      setBusy(false);
      statusEl.textContent = "";
      showError(
        "Couldn't reach the server",
        "Make sure app.py is running, then try again."
      );
    }
  });

  /* ---------- rendering ---------- */

  function animateFill(node, pct) {
    if (reduceMotion) {
      node.style.width = pct + "%";
      return;
    }
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        node.style.width = pct + "%";
      })
    );
  }

  function detailFor(key, sig) {
    if (key === "text_verification" && Array.isArray(sig.fields_detected)) {
      const names = {
        company_or_org: "organisation",
        duration: "dates",
        role: "role",
        authority: "signatory",
      };
      const found = sig.fields_detected.map((f) => names[f] || f);
      return found.length
        ? "Details found: " + found.join(", ")
        : "No standard certificate details found";
    }
    if (key === "metadata" && typeof sig.exif_fields_found === "number") {
      return sig.exif_fields_found + " metadata fields in the file";
    }
    if (key === "copy_move" && typeof sig.matches_found === "number") {
      return sig.matches_found + " matching point pairs between distant areas";
    }
    return "";
  }

  function signalItem(meta, sig) {
    const score = typeof sig.score === "number" ? sig.score : null;
    const state =
      score === null ? "skipped" : score < 0.25 ? "clear" : score < 0.5 ? "review" : "flagged";

    const li = el("li", "signal s-" + state);

    const head = el("div", "sig-head");
    const names = el("div", "sig-names");
    names.append(el("span", "sig-name", meta.name), el("span", "sig-tech", meta.tech));
    head.append(names, el("span", "chip c-" + state, CHIP[state]));
    li.append(head);

    if (score !== null) {
      const pct = Math.round(score * 100);
      const row = el("div", "sig-meter");
      const bar = el("div", "bar");
      const fill = el("i");
      bar.append(fill);
      row.append(bar, el("span", "sig-score", pct + "% suspicious"));
      li.append(row);
      animateFill(fill, pct);
    }

    const detail = detailFor(meta.key, sig);
    if (detail) li.append(el("p", "sig-detail", detail));

    const flags = Array.isArray(sig.flags) ? sig.flags : [];
    const list = el("ul", "flags");
    if (flags.length) {
      flags.forEach((f) => list.append(el("li", "", f)));
    } else if (state !== "skipped") {
      list.append(el("li", "none", "Nothing unusual found."));
    }
    if (list.children.length) li.append(list);

    return li;
  }

  function renderResult(data) {
    const info = VERDICTS[data.verdict] || {
      key: "unknown",
      label: data.verdict || "No verdict",
      text: "",
    };
    const confidence = Math.round((Number(data.confidence) || 0) * 100);
    const signals = data.signals || {};

    resultEl.replaceChildren();

    // Verdict
    const verdict = el("div", "verdict v-" + info.key);
    verdict.tabIndex = -1;
    verdict.append(el("h2", "verdict-label", info.label));
    if (info.text) verdict.append(el("p", "verdict-explain", info.text));

    const conf = el("div", "confidence");
    const meter = el("div", "meter");
    const meterFill = el("i");
    meter.append(meterFill);
    conf.append(el("span", "", "Confidence"), meter, el("span", "", confidence + "%"));
    verdict.append(conf);
    verdict.append(
      el(
        "p",
        "note",
        "A screening aid, not proof. Confirm important certificates with the issuing company."
      )
    );
    resultEl.append(verdict);
    animateFill(meterFill, confidence);
    if (!reduceMotion) verdict.classList.add("land");

    // OCR problem notice
    const ocr = signals.ocr || {};
    if (ocr.error) {
      resultEl.append(
        el(
          "p",
          "notice",
          "The text could not be read (" + ocr.error + "). The image checks still ran, but the wording check is unreliable."
        )
      );
    }

    // Evidence
    resultEl.append(el("h3", "evidence-title", "Evidence"));
    const list = el("ul", "signals");
    SIGNALS.forEach((meta) => {
      if (signals[meta.key]) list.append(signalItem(meta, signals[meta.key]));
    });
    resultEl.append(list);

    // Extracted text
    const textDetails = el("details");
    textDetails.append(el("summary", "", "Text read from the certificate"));
    const textPre = el("pre");
    textPre.textContent = ocr.text && ocr.text.trim() ? ocr.text : "No text was found.";
    textDetails.append(textPre);
    resultEl.append(textDetails);

    // Raw response
    const rawDetails = el("details");
    rawDetails.append(el("summary", "", "Raw response"));
    const rawPre = el("pre");
    rawPre.textContent = JSON.stringify(data, null, 2);
    rawDetails.append(rawPre);
    resultEl.append(rawDetails);

    // Reset
    const again = el("button", "secondary", "Check another certificate");
    again.type = "button";
    again.addEventListener("click", () => {
      clearFile();
      input.focus();
      window.scrollTo({ top: 0, behavior: reduceMotion ? "auto" : "smooth" });
    });
    resultEl.append(again);

    showPanel("result");
    statusEl.textContent = "Done. Result: " + info.label + ".";

    verdict.scrollIntoView({
      behavior: reduceMotion ? "auto" : "smooth",
      block: "start",
    });
    verdict.focus({ preventScroll: true });
  }
})();
