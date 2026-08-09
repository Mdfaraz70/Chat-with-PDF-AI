# Marginalia — Chat with your PDF

A small, static web app that lets you upload a PDF and ask it questions. Text extraction happens entirely in your browser with **pdf.js**; answers come from a **free Hugging Face model** via the public Inference API. No backend, no build step — four files.

## Files

```
index.html   structure
style.css    ink & paper themed UI, mobile responsive
script.js    PDF parsing, retrieval, Hugging Face API calls
README.md    this file
```

## How it works

1. **Upload** — drag a PDF into the left panel (or click to browse). `pdf.js` reads every page and pulls out the raw text client-side; nothing is uploaded to a server.
2. **Chunking** — the extracted text is split into ~900-character overlapping passages, each tagged with its source page.
3. **Retrieval** — when you ask a question, the app scores every passage by keyword overlap with your question (a lightweight TF match, no external calls) and picks the top few as context. This keeps the request small and the answer grounded in the actual document.
4. **Answering** — the question plus the selected passages are sent to Hugging Face's free Inference API. The default model, `deepset/roberta-base-squad2`, is an extractive Q&A model: it returns a direct answer pulled from your document rather than inventing one. You can switch to a generative model (`flan-t5-large` or `Mistral-7B-Instruct`) in API settings for more conversational answers.
5. The passage the answer was drawn from is shown as a "consulted passage" note in the side panel, so you can verify it against the source.

## Setup

You only need a text editor and a browser — no npm, no server required.

1. Download all four files into one folder.
2. Open `index.html` directly in a browser, **or** serve the folder locally for best results:
   ```bash
   npx serve .
   # or
   python3 -m http.server 8000
   ```
   (A local server avoids occasional `file://` restrictions some browsers apply to PDF.js.)

### Get a free Hugging Face API token

1. Create a free account at [huggingface.co](https://huggingface.co/join).
2. Go to **[huggingface.co/settings/tokens](https://huggingface.co/settings/tokens)** → **New token** → choose the **Read** role.
3. Copy the token (starts with `hf_…`).
4. In the app, open **API settings** in the left panel, paste the token, and hit **Save**.

The token is stored only in your browser's `localStorage` — it's sent to Hugging Face's API and nowhere else.

> **Free tier note:** Hugging Face's Inference API has generous but rate-limited free usage. The first request to a model can take 10–20 seconds while it "wakes up" (you'll see a brief retry) — after that it responds quickly. If you hit rate limits, wait a minute or try a smaller model.

## Choosing a model

| Model | Type | Notes |
|---|---|---|
| `deepset/roberta-base-squad2` (default) | Extractive Q&A | Fast, no hallucination — returns exact text spans from your PDF. Best default. |
| `google/flan-t5-large` | Generative | Writes fuller, more natural-sounding answers; slightly more prone to paraphrasing loosely. |
| `mistralai/Mistral-7B-Instruct-v0.2` | Generative / conversational | Best conversational quality, but gated — you must accept the model's license on its Hugging Face page (while logged in) before your token can use it. |

You can swap models anytime in **API settings**; the choice is remembered for next time.

## Limitations

- **Scanned PDFs** (image-only, no selectable text) won't extract text — pdf.js can only read text that's actually embedded in the PDF. OCR is out of scope for this simple app.
- Retrieval is keyword-based, not semantic — very abstractly-phrased questions may retrieve less relevant passages than a question that echoes the document's own wording.
- Free Inference API models can be rate-limited or briefly unavailable during peak load; the app retries once automatically on a cold start.
- Everything runs client-side except the actual model call, so very large PDFs (500+ pages) may take a while to extract and chunk on first upload.

## Customizing

- **Colors / type** — all design tokens live at the top of `style.css` under `:root`.
- **Chunk size / overlap** — adjust `buildChunks(pages, size, overlap)` in `script.js`.
- **Number of retrieved passages** — change the `k` argument passed to `topChunks()` in the submit handler.
- **Swap in your own API** — replace the `queryModel()` function in `script.js` with a call to any other endpoint (OpenAI, a self-hosted model, etc.).
