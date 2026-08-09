/* ============================================
   Marginalia — Chat with PDF
   script.js
   ============================================ */

pdfjsLib.GlobalWorkerOptions.workerSrc =
  "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";

/* ---------- State ---------- */

const state = {
  fileName: "",
  pageCount: 0,
  chunks: [],        // [{ text, page }]
  ready: false,
  busy: false,
  hfToken: localStorage.getItem("marginalia_hf_token") || "",
  model: localStorage.getItem("marginalia_model") || "deepset/roberta-base-squad2",
};

/* ---------- DOM refs ---------- */

const $ = (id) => document.getElementById(id);

const uploadZone     = $("uploadZone");
const fileInput      = $("fileInput");
const docMeta        = $("docMeta");
const docName        = $("docName");
const docSub         = $("docSub");
const docRemove      = $("docRemove");
const docProgress    = $("docProgress");
const docProgressBar = $("docProgressBar");
const excerptBox     = $("excerptBox");
const excerptText    = $("excerptText");

const settingsToggle = $("settingsToggle");
const settingsBody   = $("settingsBody");
const hfTokenInput   = $("hfToken");
const modelSelect    = $("modelSelect");
const saveSettings   = $("saveSettings");

const chatTitle   = $("chatTitle");
const chatStatus  = $("chatStatus");
const statusDot   = $("statusDot");
const messagesEl  = $("messages");
const emptyState  = $("emptyState");
const composerForm  = $("composerForm");
const questionInput = $("questionInput");
const sendBtn        = $("sendBtn");

const docPanel = $("docPanel");
const mobileDocToggle = $("mobileDocToggle");

const toastEl = $("toast");

/* ---------- Init from storage ---------- */

hfTokenInput.value = state.hfToken;
modelSelect.value = state.model;

/* ============================================
   Toast
   ============================================ */

let toastTimer = null;
function toast(msg, isError = false) {
  toastEl.textContent = msg;
  toastEl.classList.toggle("error", isError);
  toastEl.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove("show"), 3200);
}

/* ============================================
   Settings panel
   ============================================ */

settingsToggle.addEventListener("click", () => {
  const expanded = settingsToggle.getAttribute("aria-expanded") === "true";
  settingsToggle.setAttribute("aria-expanded", String(!expanded));
  settingsBody.hidden = expanded;
});

saveSettings.addEventListener("click", () => {
  state.hfToken = hfTokenInput.value.trim();
  state.model = modelSelect.value;
  localStorage.setItem("marginalia_hf_token", state.hfToken);
  localStorage.setItem("marginalia_model", state.model);
  toast("Settings saved");
});

/* ============================================
   Mobile drawer
   ============================================ */

mobileDocToggle.addEventListener("click", () => docPanel.classList.add("open"));
document.addEventListener("click", (e) => {
  if (
    docPanel.classList.contains("open") &&
    !docPanel.contains(e.target) &&
    e.target !== mobileDocToggle &&
    !mobileDocToggle.contains(e.target)
  ) {
    docPanel.classList.remove("open");
  }
});

/* ============================================
   Upload handling
   ============================================ */

uploadZone.addEventListener("click", () => fileInput.click());

uploadZone.addEventListener("dragover", (e) => {
  e.preventDefault();
  uploadZone.classList.add("dragover");
});
uploadZone.addEventListener("dragleave", () => uploadZone.classList.remove("dragover"));
uploadZone.addEventListener("drop", (e) => {
  e.preventDefault();
  uploadZone.classList.remove("dragover");
  const file = e.dataTransfer.files[0];
  if (file) handleFile(file);
});

fileInput.addEventListener("change", () => {
  const file = fileInput.files[0];
  if (file) handleFile(file);
});

docRemove.addEventListener("click", resetDocument);

function resetDocument() {
  state.fileName = "";
  state.pageCount = 0;
  state.chunks = [];
  state.ready = false;
  docMeta.hidden = true;
  excerptBox.hidden = true;
  fileInput.value = "";
  questionInput.disabled = true;
  sendBtn.disabled = true;
  chatTitle.textContent = "No document yet";
  chatStatus.textContent = "Upload a PDF to begin";
  statusDot.className = "status-dot";
  messagesEl.innerHTML = "";
  messagesEl.appendChild(emptyState);
}

async function handleFile(file) {
  if (file.type !== "application/pdf") {
    toast("Please choose a PDF file", true);
    return;
  }

  resetDocument();
  state.fileName = file.name;

  docMeta.hidden = false;
  docName.textContent = file.name;
  docSub.textContent = `${(file.size / 1024).toFixed(0)} KB · reading…`;
  docProgress.hidden = false;
  docProgressBar.style.width = "5%";

  chatTitle.textContent = file.name;
  chatStatus.textContent = "Extracting text…";
  statusDot.className = "status-dot busy";

  try {
    const buffer = await file.arrayBuffer();
    const pdf = await pdfjsLib.getDocument({ data: buffer }).promise;
    state.pageCount = pdf.numPages;

    let fullPages = [];
    for (let i = 1; i <= pdf.numPages; i++) {
      const page = await pdf.getPage(i);
      const content = await page.getTextContent();
      const text = content.items.map((it) => it.str).join(" ").replace(/\s+/g, " ").trim();
      fullPages.push({ page: i, text });
      docProgressBar.style.width = `${5 + (i / pdf.numPages) * 90}%`;
    }

    state.chunks = buildChunks(fullPages);
    docProgressBar.style.width = "100%";
    setTimeout(() => (docProgress.hidden = true), 400);

    const totalChars = fullPages.reduce((sum, p) => sum + p.text.length, 0);
    docSub.textContent = `${pdf.numPages} pages · ${state.chunks.length} passages indexed`;

    if (totalChars < 40) {
      chatStatus.textContent = "No extractable text found (scanned PDF?)";
      statusDot.className = "status-dot";
      toast("This PDF has little or no selectable text — it may be scanned images.", true);
      return;
    }

    state.ready = true;
    questionInput.disabled = false;
    sendBtn.disabled = false;
    chatStatus.textContent = "Ready — ask a question below";
    statusDot.className = "status-dot ready";
    docPanel.classList.remove("open");

    messagesEl.innerHTML = "";
    addMessage(
      "assistant",
      `I've read **${file.name}** — ${pdf.numPages} page${pdf.numPages === 1 ? "" : "s"}, about ${state.chunks.length} indexed passages. Ask me anything about it.`
    );
    questionInput.focus();
  } catch (err) {
    console.error(err);
    chatStatus.textContent = "Failed to read PDF";
    statusDot.className = "status-dot";
    toast("Couldn't read that PDF. It may be corrupted or password-protected.", true);
  }
}

/* Build overlapping ~900 char chunks, tagged with the page they start on */
function buildChunks(pages, size = 900, overlap = 150) {
  const chunks = [];
  for (const { page, text } of pages) {
    if (!text) continue;
    let start = 0;
    while (start < text.length) {
      const end = Math.min(start + size, text.length);
      const slice = text.slice(start, end);
      if (slice.trim().length > 30) chunks.push({ text: slice.trim(), page });
      if (end === text.length) break;
      start = end - overlap;
    }
  }
  return chunks;
}

/* ============================================
   Retrieval — simple term-overlap scoring (TF, stopword-filtered)
   ============================================ */

const STOPWORDS = new Set(
  "a an the is are was were be been being do does did have has had i you he she it we they this that these those of in on at to for with as by from and or but not what which who whom how when where why can could should would will shall may might must about into over under again further than then so".split(" ")
);

function tokenize(str) {
  return str
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length > 2 && !STOPWORDS.has(w));
}

function topChunks(question, k = 4) {
  const qTokens = tokenize(question);
  if (qTokens.length === 0) return state.chunks.slice(0, k);

  const scored = state.chunks.map((chunk) => {
    const cTokens = tokenize(chunk.text);
    const freq = {};
    for (const t of cTokens) freq[t] = (freq[t] || 0) + 1;
    let score = 0;
    for (const qt of qTokens) if (freq[qt]) score += freq[qt];
    return { chunk, score };
  });

  scored.sort((a, b) => b.score - a.score);
  const top = scored.filter((s) => s.score > 0).slice(0, k);
  return (top.length ? top : scored.slice(0, k)).map((s) => s.chunk);
}

/* ============================================
   Chat UI
   ============================================ */

function addMessage(role, text, meta = "") {
  const wrap = document.createElement("div");
  wrap.className = `msg ${role}`;

  const bubble = document.createElement("div");
  bubble.className = "bubble";
  bubble.innerHTML = escapeAndFormat(text);
  wrap.appendChild(bubble);

  if (meta) {
    const metaEl = document.createElement("div");
    metaEl.className = "msg-meta";
    metaEl.textContent = meta;
    wrap.appendChild(metaEl);
  }

  messagesEl.appendChild(wrap);
  messagesEl.scrollTop = messagesEl.scrollHeight;
  return bubble;
}

function escapeAndFormat(text) {
  const div = document.createElement("div");
  div.textContent = text;
  let escaped = div.innerHTML;
  escaped = escaped.replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
  return escaped;
}

function showTyping() {
  const wrap = document.createElement("div");
  wrap.className = "msg assistant";
  wrap.id = "typingIndicator";
  wrap.innerHTML = `<div class="typing"><span></span><span></span><span></span></div>`;
  messagesEl.appendChild(wrap);
  messagesEl.scrollTop = messagesEl.scrollHeight;
}

function hideTyping() {
  const el = $("typingIndicator");
  if (el) el.remove();
}

/* Auto-grow textarea */
questionInput.addEventListener("input", () => {
  questionInput.style.height = "auto";
  questionInput.style.height = Math.min(questionInput.scrollHeight, 140) + "px";
});

questionInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.shiftKey) {
    e.preventDefault();
    composerForm.requestSubmit();
  }
});

/* ============================================
   Ask flow
   ============================================ */

composerForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const question = questionInput.value.trim();
  if (!question || !state.ready || state.busy) return;

  if (!state.hfToken) {
    toast("Add a free Hugging Face API token in API settings first", true);
    settingsBody.hidden = false;
    settingsToggle.setAttribute("aria-expanded", "true");
    return;
  }

  addMessage("user", question);
  questionInput.value = "";
  questionInput.style.height = "auto";

  state.busy = true;
  sendBtn.disabled = true;
  statusDot.className = "status-dot busy";
  chatStatus.textContent = "Thinking…";
  showTyping();

  try {
    const relevant = topChunks(question, 4);
    const context = relevant.map((c) => c.text).join("\n\n").slice(0, 3500);
    const answer = await queryModel(question, context);

    hideTyping();
    addMessage("assistant", answer);

    const firstPage = relevant[0]?.page;
    if (firstPage) {
      excerptBox.hidden = false;
      excerptText.textContent = relevant[0].text.slice(0, 320) + (relevant[0].text.length > 320 ? "…" : "");
      excerptBox.querySelector(".excerpt-label").textContent = `Last consulted passage — page ${firstPage}`;
    }
  } catch (err) {
    console.error(err);
    hideTyping();
    const bubble = addMessage("assistant", err.message || "Something went wrong reaching the model.");
    bubble.classList.add("error");
  } finally {
    state.busy = false;
    sendBtn.disabled = false;
    statusDot.className = "status-dot ready";
    chatStatus.textContent = "Ready — ask a question below";
    questionInput.focus();
  }
});

/* ============================================
   Hugging Face Inference API
   ============================================ */

async function queryModel(question, context, retried = false) {
  const model = state.model;
  const url = `https://api-inference.huggingface.co/models/${model}`;
  const isQA = model.includes("squad");

  const body = isQA
    ? { inputs: { question, context }, options: { wait_for_model: true } }
    : {
        inputs: buildPrompt(question, context),
        parameters: { max_new_tokens: 250, temperature: 0.3, return_full_text: false },
        options: { wait_for_model: true },
      };

  const res = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${state.hfToken}`,
    },
    body: JSON.stringify(body),
  });

  if (res.status === 503 && !retried) {
    // model is warming up — wait and retry once
    await new Promise((r) => setTimeout(r, 4000));
    return queryModel(question, context, true);
  }

  if (res.status === 401 || res.status === 403) {
    throw new Error("Hugging Face rejected the API token. Check it in API settings.");
  }
  if (res.status === 404) {
    throw new Error(`Model "${model}" isn't available on the free Inference API right now. Try a different model in API settings.`);
  }
  if (!res.ok) {
    const t = await res.text().catch(() => "");
    throw new Error(`Hugging Face API error (${res.status}). ${t.slice(0, 140)}`);
  }

  const data = await res.json();

  if (data.error) {
    throw new Error(typeof data.error === "string" ? data.error : "Model returned an error.");
  }

  if (isQA) {
    if (!data.answer || data.score < 0.02) {
      return "I couldn't find a confident answer to that in the document. Try rephrasing, or ask about a different section.";
    }
    return data.answer;
  }

  // generative models
  if (Array.isArray(data) && data[0]?.generated_text) {
    return data[0].generated_text.trim();
  }
  if (typeof data === "string") return data;
  return "I got a response I couldn't parse — try a different model in API settings.";
}

function buildPrompt(question, context) {
  return `You are a helpful assistant answering questions using only the document excerpt below. If the answer isn't in the excerpt, say so honestly.

Document excerpt:
"""
${context}
"""

Question: ${question}
Answer:`;
}
