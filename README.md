# Fake Internship Certificate Detection Tool

Academic project — Flask backend that accepts an uploaded internship
certificate (image or PDF) and analyzes it with a multi-signal detection
pipeline, returning a verdict:

- **Likely Genuine**
- **Possibly AI-Generated**
- **Likely Altered / Tampered**
- **Likely Fake**

## How it works

No heavy deep-learning model is required (keeps it usable on a low-power
machine), so detection is done with four transparent, explainable signals
that are combined by a weighted classifier:

| Module | File | What it checks |
|---|---|---|
| OCR extraction | `detection/ocr_extract.py` | Pulls text out of the certificate (image OCR via Tesseract, or PDF text/OCR fallback) |
| Text verification | `detection/text_verification.py` | Missing certificate fields, generic AI-template phrasing, garbled OCR, odd spacing |
| Error Level Analysis | `detection/ela_analysis.py` | Recompression artifacts that reveal locally edited/pasted regions |
| Metadata/EXIF analysis | `detection/metadata_analysis.py` | Editing-software or AI-tool signatures left in file metadata |
| Copy-move detection | `detection/copy_move.py` | Duplicated regions in the same image (pasted signature/stamp/text) |
| Classifier | `detection/classifier.py` | Combines all signal scores into one verdict + confidence |

Each module returns a `score` (0.0–1.0, higher = more suspicious) and a
list of human-readable `flags` explaining *why* — useful for your project
report/demo, since you can show the reasoning, not just a black-box label.

## Project structure

```
fake-internship-detector/
├── app.py                     # Flask app + pipeline orchestration
├── requirements.txt
├── detection/
│   ├── ocr_extract.py
│   ├── ela_analysis.py
│   ├── metadata_analysis.py
│   ├── copy_move.py
│   ├── text_verification.py
│   └── classifier.py
├── templates/
│   └── index.html             # Upload UI
├── static/
│   ├── style.css
│   └── script.js
└── uploads/                    # Temp storage, files deleted after analysis
```

## Setup (Windows / VS Code)

### 1. Install Tesseract OCR (required — separate from the pip package)

The `pytesseract` pip package is just a wrapper; it needs the actual
Tesseract binary installed on your machine.

1. Download the Windows installer: https://github.com/UB-Mannheim/tesseract/wiki
2. Install it (default path is usually `C:\Program Files\Tesseract-OCR\tesseract.exe`)
3. Add this near the top of `detection/ocr_extract.py` if it's not on your PATH:

   ```python
   import pytesseract
   pytesseract.pytesseract.tesseract_cmd = r"C:\Program Files\Tesseract-OCR\tesseract.exe"
   ```

### 2. (Optional) Poppler for PDF support

Only needed if you'll test with scanned PDF certificates (image-only PDFs).
Skip this if you're only testing with image files (PNG/JPG) — the tool
works fine without it.

1. Download Poppler for Windows: https://github.com/oschwartz10612/poppler-windows/releases
2. Extract it, then add the `Library\bin` folder to your PATH.

### 3. Create a virtual environment and install dependencies

Open this folder in VS Code, open a terminal (`` Ctrl+` ``), then:

```powershell
python -m venv venv
venv\Scripts\activate
pip install -r requirements.txt
```

### 4. Run the app

```powershell
python app.py
```

Open **http://127.0.0.1:5000** in your browser, upload a certificate image
or PDF, and click **Analyze Certificate**.

## Testing quickly without Tesseract installed

If you just want to see the backend run before installing Tesseract, the
app degrades gracefully: OCR-dependent signals (text verification) will
report an error but ELA, metadata, and copy-move checks still run and the
classifier still produces a verdict from whichever signals succeeded.

## API

`POST /api/analyze`
Form-data field: `certificate` (file)

Response:
```json
{
  "verdict": "Likely Altered / Tampered",
  "confidence": 0.62,
  "summary": "Verdict: Likely Altered / Tampered. Key indicators: ...",
  "signals": {
    "ocr": { "text": "...", "source": "image_ocr" },
    "text_verification": { "score": 0.15, "fields_detected": [...], "flags": [...] },
    "ela": { "score": 0.5, "mean_diff": ..., "flags": [...] },
    "metadata": { "score": 0.1, "exif_fields_found": 2, "flags": [...] },
    "copy_move": { "score": 0.4, "matches_found": 12, "flags": [...] }
  }
}
```

## Known limitations / good "future work" talking points for your report

- The classifier weights are hand-tuned heuristics, not learned from a
  labeled dataset — a strong extension is training a small classifier
  (e.g. logistic regression / random forest on these same signal scores)
  once you collect a labeled sample of genuine vs. fake certificates.
- ELA is most informative on JPEGs; PNGs (lossless) get a weaker signal.
- Copy-move detection catches obvious duplication, not expertly blended
  edits — mention this as a scope boundary in your report, not a flaw to
  hide.
- There's no live company-verification lookup (e.g. cross-checking the
  issuing company against an actual registry/API) — that's a natural
  "if we had more time" extension since it would need external data
  access.

## Screenshots

![Home](docs/home.jpeg)

![Genuine result](docs/genuine.jpeg)
