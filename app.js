pdfjsLib.GlobalWorkerOptions.workerSrc =
  "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";

const SCALE = 1.3;
let pdfBytes = null, fileName = "edited.pdf", tool = "select", selected = null, activePage = 0;
let style = { font: "Helvetica", size: 16, color: "#000000", bold: false, italic: false };

const $ = (id) => document.getElementById(id);
const pagesEl = $("pages"), exportBtn = $("export-btn");

// Tool switching
document.querySelectorAll(".tool-btn").forEach((btn) =>
  btn.addEventListener("click", () => {
    tool = btn.dataset.tool;
    document.querySelectorAll(".tool-btn").forEach((b) => b.classList.remove("bg-blue-100", "border", "border-blue-500"));
    btn.classList.add("bg-blue-100", "border", "border-blue-500");
  })
);

// Load PDF
async function loadPdf(file) {
  if (!file) return;
  fileName = file.name.replace(".pdf", "_edited.pdf");
  pdfBytes = new Uint8Array(await file.arrayBuffer());
  $("empty").classList.add("hidden");
  exportBtn.disabled = false;
  pagesEl.innerHTML = "";

  const pdf = await pdfjsLib.getDocument({ data: pdfBytes }).promise;
  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i);
    const vp = page.getViewport({ scale: SCALE });
    const wrap = document.createElement("div");
    wrap.className = "relative bg-white shadow-lg select-none";
    wrap.style.cssText = `width:${vp.width}px;height:${vp.height}px`;
    wrap.addEventListener("mousedown", () => (activePage = i - 1));

    const canvas = document.createElement("canvas");
    canvas.width = vp.width; canvas.height = vp.height;
    await page.render({ canvasContext: canvas.getContext("2d"), viewport: vp }).promise;

    const layer = document.createElement("div");
    layer.className = "absolute inset-0";
    layer.addEventListener("click", (e) => {
      if (e.target !== layer) return;
      selectEl(null);
      const r = layer.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
      if (tool === "text") addText(layer, x, y);
      if (tool === "whiteout") addBox(layer, "box whiteout", x, y, 130, 28);
    });

    wrap.append(canvas, layer);
    pagesEl.append(wrap);
  }
}
$("pdf-input").onchange = (e) => loadPdf(e.target.files[0]);
$("pdf-input-empty").onchange = (e) => loadPdf(e.target.files[0]);

function getLayer() {
  return document.querySelectorAll("#pages > div > div:last-child")[activePage];
}

function selectEl(el) {
  document.querySelectorAll(".box").forEach((b) => b.classList.remove("selected"));
  selected = el;
  if (el) el.classList.add("selected");
}

function makeDrag(el) {
  let drag = false, sx, sy, il, it;
  el.addEventListener("mousedown", (e) => {
    e.stopPropagation();
    selectEl(el);
    if ((el.classList.contains("whiteout") || el.classList.contains("img-box")) &&
        e.offsetX > el.offsetWidth - 16 && e.offsetY > el.offsetHeight - 16) return;
    drag = true; sx = e.clientX; sy = e.clientY; il = el.offsetLeft; it = el.offsetTop;
  });
  window.addEventListener("mousemove", (e) => {
    if (!drag) return;
    el.style.left = `${il + e.clientX - sx}px`;
    el.style.top = `${it + e.clientY - sy}px`;
  });
  window.addEventListener("mouseup", () => (drag = false));
}

function applyTextStyle(el) {
  if (!el || !el.classList.contains("txt")) return;
  const map = { Helvetica: "sans-serif", TimesRoman: "serif", Courier: "monospace" };
  el.dataset.font = style.font; el.dataset.hex = style.color;
  el.style.fontFamily = map[style.font];
  el.style.fontSize = `${style.size}px`;
  el.style.color = style.color;
  el.style.fontWeight = style.bold ? "bold" : "normal";
  el.style.fontStyle = style.italic ? "italic" : "normal";
}

function addText(layer, x, y) {
  const el = document.createElement("div");
  el.className = "box txt";
  el.contentEditable = true;
  el.innerText = "Type here";
  el.style.left = `${x}px`; el.style.top = `${y}px`;
  applyTextStyle(el); makeDrag(el);
  layer.append(el); selectEl(el); el.focus();
}

function addBox(layer, cls, x, y, w, h) {
  const el = document.createElement("div");
  el.className = cls;
  el.style.cssText = `left:${x}px;top:${y}px;width:${w}px;height:${h}px`;
  makeDrag(el); layer.append(el); selectEl(el);
  return el;
}

function addImage(src, mime, w, h) {
  const layer = getLayer();
  if (!layer) return alert("Open a PDF first.");
  const el = addBox(layer, "box img-box", 60, 60, w, h);
  el.dataset.src = src; el.dataset.mime = mime;
  const img = document.createElement("img");
  img.src = src; el.append(img);
}

// Image Upload
$("img-input").onchange = (e) => {
  const file = e.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    const im = new Image();
    im.onload = () => addImage(reader.result, file.type, Math.min(im.width, 200), (Math.min(im.width, 200) * im.height) / im.width);
    im.src = reader.result;
  };
  reader.readAsDataURL(file);
  e.target.value = "";
};

// Signature Pad
const pad = $("sign-pad"), ctx = pad.getContext("2d"), modal = $("sign-modal");
let drawing = false, hasInk = false;
$("open-sign").onclick = () => {
  if (!pdfBytes) return alert("Open a PDF first.");
  ctx.clearRect(0, 0, pad.width, pad.height); hasInk = false;
  modal.classList.remove("hidden");
};
$("clear-sign").onclick = () => { ctx.clearRect(0, 0, pad.width, pad.height); hasInk = false; };
$("cancel-sign").onclick = () => modal.classList.add("hidden");
$("add-sign").onclick = () => {
  if (!hasInk) return alert("Draw a signature first.");
  addImage(pad.toDataURL("image/png"), "image/png", 170, 68);
  modal.classList.add("hidden");
};
const pt = (e) => {
  const r = pad.getBoundingClientRect(), t = e.touches?.[0] || e;
  return { x: t.clientX - r.left, y: t.clientY - r.top };
};
pad.addEventListener("pointerdown", (e) => {
  drawing = true; hasInk = true; const p = pt(e);
  ctx.strokeStyle = $("sign-color").value; ctx.lineWidth = 2.5; ctx.lineCap = "round";
  ctx.beginPath(); ctx.moveTo(p.x, p.y);
});
pad.addEventListener("pointermove", (e) => { if (!drawing) return; const p = pt(e); ctx.lineTo(p.x, p.y); ctx.stroke(); });
window.addEventListener("pointerup", () => (drawing = false));

// Formatting & Delete
$("font-family").onchange = (e) => { style.font = e.target.value; applyTextStyle(selected); };
$("font-size").oninput = (e) => { style.size = +e.target.value || 16; applyTextStyle(selected); };
$("font-color").oninput = (e) => { style.color = e.target.value; applyTextStyle(selected); };
$("bold-btn").onclick = () => { style.bold = !style.bold; $("bold-btn").classList.toggle("bg-blue-100", style.bold); applyTextStyle(selected); };
$("italic-btn").onclick = () => { style.italic = !style.italic; $("italic-btn").classList.toggle("bg-blue-100", style.italic); applyTextStyle(selected); };
$("del-btn").onclick = () => { if (selected) { selected.remove(); selected = null; } };

// Export PDF
exportBtn.onclick = async () => {
  const { PDFDocument, rgb, StandardFonts } = PDFLib;
  const doc = await PDFDocument.load(pdfBytes);
  const pages = doc.getPages();
  const fontSet = {
    Helvetica: [StandardFonts.Helvetica, StandardFonts.HelveticaBold, StandardFonts.HelveticaOblique, StandardFonts.HelveticaBoldOblique],
    TimesRoman: [StandardFonts.TimesRoman, StandardFonts.TimesRomanBold, StandardFonts.TimesRomanItalic, StandardFonts.TimesRomanBoldItalic],
    Courier: [StandardFonts.Courier, StandardFonts.CourierBold, StandardFonts.CourierOblique, StandardFonts.CourierBoldOblique],
  };
  const embedded = {};
  for (const [k, names] of Object.entries(fontSet)) {
    embedded[k] = await Promise.all(names.map((n) => doc.embedFont(n)));
  }

  const wraps = document.querySelectorAll("#pages > div");
  for (let i = 0; i < wraps.length; i++) {
    const p = pages[i], h = p.getSize().height, w = wraps[i];

    w.querySelectorAll(".whiteout").forEach((b) => {
      const bh = b.offsetHeight / SCALE;
      p.drawRectangle({ x: b.offsetLeft / SCALE, y: h - b.offsetTop / SCALE - bh, width: b.offsetWidth / SCALE, height: bh, color: rgb(1, 1, 1) });
    });

    for (const ib of w.querySelectorAll(".img-box")) {
      const bytes = Uint8Array.from(atob(ib.dataset.src.split(",")[1]), (c) => c.charCodeAt(0));
      const img = ib.dataset.mime.includes("jpeg") ? await doc.embedJpg(bytes) : await doc.embedPng(bytes);
      const bw = ib.offsetWidth / SCALE, bh = ib.offsetHeight / SCALE;
      const bx = ib.offsetLeft / SCALE, by = h - ib.offsetTop / SCALE - bh;
      const ir = img.width / img.height, br = bw / bh;
      const dw = ir > br ? bw : bh * ir, dh = ir > br ? bw / ir : bh;
      p.drawImage(img, { x: bx + (bw - dw) / 2, y: by + (bh - dh) / 2, width: dw, height: dh });
    }

    for (const t of w.querySelectorAll(".txt")) {
      const txt = t.innerText.trim();
      if (!txt) continue;
      const f = embedded[t.dataset.font || "Helvetica"];
      const b = t.style.fontWeight === "bold", it = t.style.fontStyle === "italic";
      const font = f[b && it ? 3 : b ? 1 : it ? 2 : 0];
      const sz = (parseInt(t.style.fontSize) || 16) / SCALE;
      const hex = (t.dataset.hex || "#000000").replace("#", "");
      const n = parseInt(hex, 16);
      p.drawText(txt, {
        x: (t.offsetLeft + 4) / SCALE,
        y: h - (t.offsetTop + 2) / SCALE - sz,
        size: sz, font, lineHeight: sz * 1.2,
        color: rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255),
      });
    }
  }

  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([await doc.save()], { type: "application/pdf" }));
  a.download = fileName;
  a.click();
};