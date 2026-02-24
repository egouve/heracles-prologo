/**
 * Visual Novel - Prólogo (protótipo local)
 * Regras:
 *  - assets/1.txt (cena 1 base)
 *  - assets/2.<estado1>.txt (cena 2)
 *  - assets/3.<estado1>.<estado2>.txt (cena 3 final)
 *  - opcional: assets/1.<estado1>.txt (consequência imediata após decisão 1, sem nova decisão)
 *
 * Navegação:
 *  - Cena 1: 1.txt em 2 páginas: (2 primeiros parágrafos) e (o resto)
 *    Após página 2 -> botões decisão 1
 *  - Após decisão 1: se existir 1.<estado1>.txt, mostra 1 página extra e segue
 *  - Cena 2: carrega 2.<estado1>.txt, pagina automaticamente se necessário,
 *            e só no fim mostra botões decisão 2
 *  - Cena 3: carrega 3.<estado1>.<estado2>.txt, pagina automaticamente se necessário,
 *            e só no fim mostra Reiniciar
 */

const ASSETS_DIR = "assets";
const PAGE_MAX_CHARS = 900; // ajuste: 700 (mais páginas), 1100 (menos páginas)

const STATES = {
  1: "CULPA",
  2: "DESTINO",
  3: "DEUSES",
};

const ui = {
  content: document.getElementById("content"),
  controls: document.getElementById("controls"),
  statusline: document.getElementById("statusline"),
  debugPanel: document.getElementById("debugPanel"),
  debugPre: document.getElementById("debugPre"),
  footerState: document.getElementById("footerState"),
  btnToggleDebug: document.getElementById("btnToggleDebug"),
};

const state = {
  scene: 1,          // 1,2,3
  page: 0,           // paginação interna da cena atual (0-based)
  estado1: null,     // 1..3
  estado2: null,     // 1..3
  currentFile: null, // último arquivo carregado
  pages: [],         // páginas de texto da cena atual
  mode: "reading",   // reading | choose1 | choose2 | end
};

// ---------- Helpers de texto ----------

function splitParagraphs(text) {
  // Considera parágrafo como separado por linha em branco.
  const normalized = (text ?? "").toString().replace(/\r\n/g, "\n").trim();
  if (!normalized) return [];
  return normalized
    .split(/\n\s*\n/g)
    .map((p) => p.trim())
    .filter(Boolean);
}

// Cena 1: regra fixa (2 primeiros parágrafos / resto)
function buildPagesForScene1(text) {
  const paras = splitParagraphs(text);

  const firstTwo = paras.slice(0, 2).join("\n\n");
  const rest = paras.slice(2).join("\n\n");

  // Mantém sempre 2 páginas (mesmo que a segunda fique vazia)
  return [firstTwo || "", rest || ""];
}

// Paginação automática por parágrafos, respeitando limite de chars por página
function paginateByParagraphs(text, maxCharsPerPage = PAGE_MAX_CHARS) {
  const paras = splitParagraphs(text);
  if (paras.length === 0) return [""];

  const pages = [];
  let buffer = "";

  for (const p of paras) {
    const candidate = buffer ? `${buffer}\n\n${p}` : p;

    // Se estourou o tamanho e já existe buffer, fecha página e começa outra
    if (candidate.length > maxCharsPerPage && buffer) {
      pages.push(buffer);
      buffer = p;
      continue;
    }

    // Se um parágrafo sozinho já é enorme, ainda assim aceita (vira uma página grande)
    buffer = candidate;
  }

  if (buffer) pages.push(buffer);
  return pages;
}

function filePath(filename) {
  return `${ASSETS_DIR}/${filename}`;
}

async function fetchTextOrNull(filename) {
  const path = filePath(filename);
  try {
    const res = await fetch(path, { cache: "no-store" });
    if (!res.ok) return null;
    const txt = await res.text();
    return (txt ?? "").toString();
  } catch {
    return null;
  }
}

// ---------- UI helpers ----------

function setControls(buttons) {
  ui.controls.innerHTML = "";
  for (const b of buttons) ui.controls.appendChild(b);
}

function makeButton(label, { variant = "btn", onClick, title } = {}) {
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = `btn ${variant}`.trim();
  btn.textContent = label;
  if (title) btn.title = title;
  btn.addEventListener("click", onClick);
  return btn;
}

function updateFooter() {
  const s1 = state.estado1 ? `${state.estado1}:${STATES[state.estado1]}` : "—";
  const s2 = state.estado2 ? `${state.estado2}:${STATES[state.estado2]}` : "—";
  ui.footerState.textContent = `Estado1: ${s1} • Estado2: ${s2}`;
}

function renderDebug() {
  const debugObj = {
    scene: state.scene,
    page: state.page,
    estado1: state.estado1,
    estado2: state.estado2,
    mode: state.mode,
    currentFile: state.currentFile,
    pagesCount: state.pages.length,
    archetype:
      state.estado1 && state.estado2 ? `(${state.estado1},${state.estado2})` : null,
  };
  ui.debugPre.textContent = JSON.stringify(debugObj, null, 2);
}

function renderStatusline() {
  if (state.pages.length > 1 && state.mode === "reading") {
    ui.statusline.textContent = `Página ${state.page + 1} / ${state.pages.length}`;
    ui.statusline.removeAttribute("aria-hidden");
  } else {
    ui.statusline.textContent = "";
    ui.statusline.setAttribute("aria-hidden", "true");
  }
}

function render() {
  ui.content.textContent = state.pages[state.page] ?? "";
  renderStatusline();
  updateFooter();
  renderDebug();
}

// ---------- Fluxo (State Machine) ----------

async function loadScene1() {
  state.scene = 1;
  state.page = 0;
  state.mode = "reading";

  const filename = "1.txt";
  state.currentFile = filename;

  const txt = await fetchTextOrNull(filename);
  if (txt == null) {
    state.pages = [
      `ERRO: Não encontrei ${filePath(filename)}.\n\n` +
        `Coloque o arquivo na pasta assets/ e abra via servidor local (ex: Live Server).`,
    ];
    state.mode = "end";
    setControls([makeButton("Reiniciar", { variant: "btn-danger", onClick: reset })]);
    render();
    return;
  }

  state.pages = buildPagesForScene1(txt);
  setControls([
    makeButton("Continuar", { variant: "btn-primary", onClick: nextPageOrDecision1 }),
  ]);
  render();
}

function nextPageOrDecision1() {
  if (state.page < state.pages.length - 1) {
    state.page++;
    setControls([
      makeButton("Continuar", { variant: "btn-primary", onClick: nextPageOrDecision1 }),
    ]);
    render();
    return;
  }
  showDecision1();
}

function showDecision1() {
  state.mode = "choose1";
  state.page = 0;

  ui.content.textContent = "Escolha:";
  setControls([
    makeButton("Baixar a cabeça e continuar andando. Não é ao povo que você precisa se justificar.", { variant: "btn", onClick: () => pickEstado1(1) }),
    makeButton("Irritar-se com o pré-julgamento. Há muito mais acontecendo do que os olhos podem ver.", { variant: "btn", onClick: () => pickEstado1(2) }),
    makeButton("Encará-los com fúria, dispersando a multidão.", { variant: "btn", onClick: () => pickEstado1(3) }),
  ]);

  renderDebug();
  renderStatusline();
  updateFooter();
}

async function pickEstado1(val) {
  state.estado1 = val;

  // Opcional: consequência imediata 1.<estado1>.txt
  const optFile = `1.${state.estado1}.txt`;
  const optTxt = await fetchTextOrNull(optFile);

  if (optTxt != null) {
    state.currentFile = optFile;
    state.scene = 1;
    state.mode = "reading";
    state.pages = paginateByParagraphs(optTxt, PAGE_MAX_CHARS); // pode paginar se estiver grande
    state.page = 0;

    setControls([
      makeButton("Continuar", { variant: "btn-primary", onClick: nextPageOrScene2AfterConsequence }),
    ]);
    render();
    return;
  }

  await loadScene2();
}

function nextPageOrScene2AfterConsequence() {
  if (state.page < state.pages.length - 1) {
    state.page++;
    setControls([
      makeButton("Continuar", { variant: "btn-primary", onClick: nextPageOrScene2AfterConsequence }),
    ]);
    render();
    return;
  }
  loadScene2();
}

async function loadScene2() {
  state.scene = 2;
  state.page = 0;
  state.mode = "reading";

  const filename = `2.${state.estado1}.txt`;
  state.currentFile = filename;

  const txt = await fetchTextOrNull(filename);
  if (txt == null) {
    state.pages = [
      `ERRO: Não encontrei ${filePath(filename)}.\n\n` +
        `Crie o arquivo 2.<estado1>.txt (ex.: 2.1.txt, 2.2.txt, 2.3.txt).`,
    ];
    state.mode = "end";
    setControls([makeButton("Reiniciar", { variant: "btn-danger", onClick: reset })]);
    render();
    return;
  }

  // Cena 2: pagina automaticamente
  state.pages = paginateByParagraphs(txt, PAGE_MAX_CHARS);

  // Continua até o fim; depois mostra decisão 2
  setControls([
    makeButton("Continuar", { variant: "btn-primary", onClick: nextPageOrDecision2 }),
  ]);
  render();
}

function nextPageOrDecision2() {
  if (state.page < state.pages.length - 1) {
    state.page++;
    setControls([
      makeButton("Continuar", { variant: "btn-primary", onClick: nextPageOrDecision2 }),
    ]);
    render();
    return;
  }
  showDecision2();
}

function showDecision2() {
  state.mode = "choose2";
  state.page = 0;

  ui.content.textContent = "Escolha:";
  setControls([
    makeButton("Abaixar a cabeça e aceitar a punição como expiação", { variant: "btn", onClick: () => pickEstado2(1) }),
    makeButton("Questionar se a punição é realmente justa", { variant: "btn", onClick: () => pickEstado2(2) }),
    makeButton("Rejeitar a punição", { variant: "btn", onClick: () => pickEstado2(3) }),
  ]);

  renderDebug();
  renderStatusline();
  updateFooter();
}

async function pickEstado2(val) {
  state.estado2 = val;
  await loadScene3();
}

async function loadScene3() {
  state.scene = 3;
  state.page = 0;
  state.mode = "reading";

  const filename = `3.${state.estado1}.${state.estado2}.txt`;
  state.currentFile = filename;

  const txt = await fetchTextOrNull(filename);
  if (txt == null) {
    state.pages = [
      `ERRO: Não encontrei ${filePath(filename)}.\n\n` +
        `Crie os finais 3.<estado1>.<estado2>.txt (ex.: 3.1.1.txt ... 3.3.3.txt).`,
    ];
    state.mode = "end";
    setControls([makeButton("Reiniciar", { variant: "btn-danger", onClick: reset })]);
    render();
    return;
  }

  // Cena 3: pagina automaticamente
  state.pages = paginateByParagraphs(txt, PAGE_MAX_CHARS);

  // Acrescenta arquétipo na última página
  const archetype = `\n\nArquétipo final: (${state.estado1}, ${state.estado2})`;
  const lastIdx = Math.max(0, state.pages.length - 1);
  state.pages[lastIdx] = (state.pages[lastIdx] ?? "") + archetype;

  setControls([
    makeButton("Continuar", { variant: "btn-primary", onClick: nextPageOrRestart }),
  ]);
  render();
}

function nextPageOrRestart() {
  if (state.page < state.pages.length - 1) {
    state.page++;
    setControls([
      makeButton("Continuar", { variant: "btn-primary", onClick: nextPageOrRestart }),
    ]);
    render();
    return;
  }

  // Chegou no fim do final -> reiniciar
  state.mode = "end";
  setControls([makeButton("Reiniciar", { variant: "btn-danger", onClick: reset })]);
  render();
}

// ---------- Reset / Debug ----------

function reset() {
  state.scene = 1;
  state.page = 0;
  state.estado1 = null;
  state.estado2 = null;
  state.currentFile = null;
  state.pages = [];
  state.mode = "reading";
  loadScene1();
}

function toggleDebug() {
  ui.debugPanel.classList.toggle("hidden");
}

ui.btnToggleDebug?.addEventListener("click", toggleDebug);

// Atalho: Ctrl+D / Cmd+D
window.addEventListener("keydown", (e) => {
  const isMac = navigator.platform.toLowerCase().includes("mac");
  const ctrlOrCmd = isMac ? e.metaKey : e.ctrlKey;
  if (ctrlOrCmd && (e.key === "d" || e.key === "D")) {
    e.preventDefault();
    toggleDebug();
  }
});

// Start
reset();