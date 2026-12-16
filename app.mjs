import {
  DEFAULT_SCHEDULE,
  DEFAULT_PROGRAMS,
  addMinutes,
  assertUniqueStaffSchedule,
  calculateCostClosure,
  calculateVehicleOperatingCosts,
  buildVisitTimeline,
  dateKey,
  directionsUrl,
  estimateVisitCosts,
  formatCsv,
  formatCurrency,
  formatDate,
  monthKey,
  parseDate,
  parseCurrency,
  refreshClosedStaffWeeks,
  summarizeExpenses,
  staffScheduleTotal,
  staffScheduleTotalsByPerson,
  staffShiftValue,
  summarizeUtilityCosts,
  todayKey,
  validateSchedule,
} from "./core.mjs?v=20261215-1145";
import {
  DAIRY_COST_CENTERS,
  DAIRY_EXPENSE_CENTERS,
  DAIRY_PROCESS_MEASUREMENTS,
  DAIRY_PROCESS_PRODUCTS,
  DAIRY_PRODUCTS,
  DAIRY_QUALITY_MEASUREMENTS,
  DAIRY_QUALITY_RESULTS,
  DAIRY_TECHNICAL_REFERENCE,
  calculateBatchCosts,
  calculateMilkCostPerLiter,
  dairyMonth,
  diagnoseDairyProcess,
  milkBalanceThrough,
  normalizeDairyData,
  normalizeDairyQuality,
  summarizeDairy,
  validateMilkBalance,
} from "./dairy.mjs";

const STORAGE_KEY = "case-vivo.admin.v1";
const COMPLEX_SCOPE = "Complexo (geral)";
const CASE_UNITS = [
  { name: "Case Viver", code: "01", icon: "⌂", description: "Educação ambiental, trilhas, viveiro e atividades pedagógicas.", tone: "viver" },
  { name: "Case Ilha Verde", code: "02", icon: "◌", description: "Visitação ambiental, lazer e roteiros da proposta pedagógica.", tone: "ilha" },
  { name: "Case Agro", code: "03", icon: "❋", description: "Eixo agroambiental do complexo.", tone: "agro" },
  { name: "Case Água", code: "04", icon: "≈", description: "Eixo relacionado à água dentro do complexo.", tone: "agua" },
  { name: "EMPORIO", code: "05", icon: "◇", description: "Ponto comercial conectado às atividades do complexo.", tone: "emporio" },
];
const UNIT_OPTIONS = [...CASE_UNITS.map((unit) => [unit.name, unit.name]), [COMPLEX_SCOPE, "Uso compartilhado pelo complexo"]];
const PAGE_TITLES = {
  dashboard: "Complexo ambiental",
  programs: "Projeto pedagógico",
  agenda: "Agenda",
  visits: "Agenda e visitações",
  maintenance: "Manutenção",
  library: "Cadastros",
  finance: "Compras/Produção",
  reports: "Relatórios",
  settings: "Configurações",
  "case-space": "Unidade",
  dairy: "Laticínio · CASE Agro",
};
const LIBRARY_TABS = {
  schools: { title: "Escolas", action: "school", add: "Cadastrar escola", columns: ["Escola / origem", "Distância", "Deslocamento", "Contato", "Ações"] },
  spaces: { title: "Espaços", action: "space", add: "Cadastrar espaço", columns: ["Espaço", "Unidade", "Descrição", "Ações"] },
  equipment: { title: "Equipamentos", action: "equipment", add: "Cadastrar equipamento", columns: ["Equipamento", "Unidade", "Quantidade", "Condição", "Ações"] },
  vehicles: { title: "Veículos", action: "vehicle", add: "Cadastrar veículo", columns: ["Veículo", "Unidade", "Assentos por veículo", "Unidades", "Ações"] },
  staff: { title: "Colaboradores", action: "staff", add: "Cadastrar colaborador", columns: ["Colaborador", "Atuação", "Contato", "Ações"] },
  uniforms: { title: "Uniformes", action: "uniform", add: "Cadastrar uniforme", columns: ["Peça", "Unidade", "Tamanho", "Quantidade em estoque", "Custo unitário (R$)", "Observações", "Ações"] },
};

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
const uid = () => globalThis.crypto?.randomUUID?.() ?? `case-${Date.now()}-${Math.random().toString(16).slice(2)}`;
const escapeHtml = (value) => String(value ?? "")
  .replaceAll("&", "&amp;")
  .replaceAll("<", "&lt;")
  .replaceAll(">", "&gt;")
  .replaceAll('"', "&quot;")
  .replaceAll("'", "&#39;");
const escapeAttribute = escapeHtml;
const escapeCsv = formatCsv;
const localDate = (offset = 0) => {
  const date = new Date();
  date.setDate(date.getDate() + offset);
  return dateKey(date);
};
function currentWeekRange() {
  const start = parseDate(localDate()) ?? new Date();
  start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
  const end = new Date(start);
  end.setDate(end.getDate() + 4);
  return { from: dateKey(start), to: dateKey(end) };
}
const startOfMonth = (date = new Date()) => `${dateKey(new Date(date.getFullYear(), date.getMonth(), 1))}`;
const endOfMonth = (date = new Date()) => `${dateKey(new Date(date.getFullYear(), date.getMonth() + 1, 0))}`;

function isExampleMenuItem(item) {
  const examples = {
    lanche: ["Alimentação", "porção"],
    suco: ["Alimentação", "copo"],
    fruta: ["Alimentação", "unidade"],
    copo: ["Utensílios", "unidade"],
    prato: ["Utensílios", "unidade"],
    guardanapo: ["Utensílios", "unidade"],
  };
  const match = examples[String(item.name || "").toLocaleLowerCase("pt-BR")];
  return Boolean(match)
    && item.category === match[0]
    && item.unit === match[1]
    && Number(item.perStudent) === 1
    && Number(item.unitCost) === 0;
}

function makeDefaultState() {
  const routeMaterials = DEFAULT_PROGRAMS.find((program) => program.id === "fundamental-ii-viver").materials;
  return {
    version: 2,
    seedRevision: 1,
    visits: [],
    programs: DEFAULT_PROGRAMS.map((program) => structuredClone(program)),
    maintenance: [
      { id: uid(), title: "Aparar a grama", site: "Case Viver", space: "Espaço e prazo a confirmar", dueDate: "", status: "pendente", assignee: "", notes: "Exemplo inicial solicitado pelo administrador. Confirmar o local, o responsável e a data antes de tratar como ordem de serviço." },
      { id: uid(), title: "Limpeza geral dos ambientes", site: "Case Viver", space: "Ambientes a confirmar", dueDate: "", status: "pendente", assignee: "", notes: "Exemplo inicial solicitado pelo administrador. Definir os ambientes, a equipe responsável e o prazo." },
      { id: uid(), title: "Aparar a grama", site: "Case Ilha Verde", space: "Espaço e prazo a confirmar", dueDate: "", status: "pendente", assignee: "", notes: "Exemplo inicial solicitado pelo administrador. Confirmar o local, o responsável e a data antes de tratar como ordem de serviço." },
      { id: uid(), title: "Limpeza geral dos ambientes", site: "Case Ilha Verde", space: "Ambientes a confirmar", dueDate: "", status: "pendente", assignee: "", notes: "Exemplo inicial solicitado pelo administrador. Definir os ambientes, a equipe responsável e o prazo." },
    ],
    schools: [],
    spaces: [
      { id: uid(), name: "Trilhas e figueira", site: "Case Viver", notes: "Trilha e área de observação descritas na proposta pedagógica." },
      { id: uid(), name: "Lago", site: "Case Viver", notes: "Percurso com parada para observação da natureza." },
      { id: uid(), name: "Mirante da sanga", site: "Case Viver", notes: "Percurso descrito para a trilha média e longa." },
      { id: uid(), name: "Ponte de madeira e campo", site: "Case Viver", notes: "Percurso descrito para a trilha longa." },
      { id: uid(), name: "Viveiro", site: "Case Viver", notes: "Localização indicada pelo administrador." },
      { id: uid(), name: "Quadra de areia e brinquedos", site: "Case Viver", notes: "Espaços recreativos citados na proposta." },
      { id: uid(), name: "Horta de orgânicos", site: "Case Viver", notes: "Acesso e atividades conforme confirmação da equipe." },
      { id: uid(), name: "Trilhas e lago", site: "Case Ilha Verde", notes: "Espaço de visitação a conferir." },
      { id: uid(), name: "Case Agro", site: "Case Ilha Verde", notes: "Animais, biodigestor e leiras de adubo conforme a proposta." },
      { id: uid(), name: "Usina fotovoltaica e fábrica de água", site: "Case Ilha Verde", notes: "Visitação conforme roteiro, capacidade e liberação da equipe." },
      { id: uid(), name: "Quadra e espaços de lazer", site: "Case Ilha Verde", notes: "Quadra, balanços e mesa de sinuca citados na proposta." },
    ],
    equipment: [
      { id: uid(), name: "Tirolesa", site: "Case Ilha Verde", quantity: null, condition: "A confirmar com a equipe", notes: "Unidade informada pelo administrador. Conferir funcionamento, requisitos de segurança e supervisão antes da visita." },
      { id: uid(), name: "Viveiro", site: "Case Viver", quantity: null, condition: "A confirmar com a equipe", notes: "Local indicado pelo administrador." },
      { id: uid(), name: "Pedalinhos", site: "Case Ilha Verde", quantity: null, condition: "Conferir antes de cada visita", notes: "Atividade citada na proposta. Quantidade e disponibilidade a informar." },
      { id: uid(), name: "Petecas", site: "Case Viver", quantity: null, condition: "Conferir antes de cada visita", notes: "Atividade recreativa citada na proposta. Quantidade a informar." },
      { id: uid(), name: "Brinquedos", site: "Case Viver", quantity: null, condition: "Conferir antes de cada visita", notes: "Recursos recreativos citados na proposta." },
      { id: uid(), name: "Perna de pau", site: "Case Viver", quantity: null, condition: "Conferir antes de cada visita", notes: "Atividade recreativa citada na proposta." },
      { id: uid(), name: "Bolas de futebol e vôlei", site: "Case Viver", quantity: null, condition: "Conferir antes de cada visita", notes: "Atividades e quadra citadas na proposta." },
      { id: uid(), name: "Balanços", site: "Case Ilha Verde", quantity: null, condition: "Conferir antes de cada visita", notes: "Espaço de lazer citado na proposta." },
      { id: uid(), name: "Mesa de sinuca", site: "Case Ilha Verde", quantity: null, condition: "Conferir antes de cada visita", notes: "Espaço de lazer citado na proposta." },
      { id: uid(), name: "Lupas de mão", site: "Case Viver", quantity: null, condition: "Conferir antes de cada visita", notes: "Auxílio para observação de insetos nas trilhas." },
      { id: uid(), name: "Puçás para observação", site: "Case Viver", quantity: null, condition: "A confirmar com a equipe", notes: "A proposta menciona puçás. Confirmar protocolo e autorizações; preferir observação sem captura." },
      ...routeMaterials.map((name) => ({ id: uid(), name, site: "Case Viver", quantity: null, condition: "Quantidade a confirmar", notes: "Material pedagógico citado na proposta para o Ensino Fundamental II." })),
    ],
    vehicles: [],
    staff: [],
    uniforms: [],
    uniformTransactions: [],
    staffSchedules: [],
    closedStaffWeeks: [],
    unitCostClosures: {},
    financeItems: [],
    utilityEstimates: [{
      id: "case-viver-energia-agua-2026-11",
      site: "Case Viver",
      period: "10 a 25 de novembro de 2026",
      students: 1132,
      turns: 19,
      method: "Estimativa assistida por IA com base em fotos dos equipamentos e premissas de uso. A taxa de esgoto considera 70% e depende de haver rede pública; não representa leitura de medidor ou fatura.",
      energy: { consumption: 132.376538666667, unit: "kWh", cost: 124.433946346667 },
      water: { consumption: 13.3456, unit: "m³", cost: 216.19424 },
      sewage: { cost: 151.335968 },
    }],
    fiscalNotes: [],
    documents: [],
    dairy: {
      milkTransfers: [],
      costEntries: [],
      productionBatches: [],
      collaborators: [],
    },
    settings: {
      name: "CASE VIVER",
      caseViverAddress: "",
      ilhaVerdeAddress: "",
      schedule: DEFAULT_SCHEDULE.map((block) => ({ ...block })),
      interleavedSchedule: DEFAULT_SCHEDULE.map((block) => ({ ...block })),
      calendarMonth: monthKey(new Date()),
      libraryTab: "schools",
      staffWeekFrom: currentWeekRange().from,
      staffWeekTo: currentWeekRange().to,
      vehicleOperatingCosts: {
        dieselPricePerLiter: 7.15,
        kilometersPerLiter: 3.1,
        tireCostPerKm: 0.21,
        oilAndFiltersCostPerKm: 0.09,
        mechanicalMaintenanceCostPerKm: 1,
      },
    },
  };
}

function readState(raw = localStorage.getItem(STORAGE_KEY)) {
  if (!raw) return makeDefaultState();
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch (error) {
    throw new Error(`Não foi possível ler os dados salvos. Exporte o arquivo de dados antes de limpar o armazenamento. ${error.message}`);
  }
  if (!parsed || ![1, 2].includes(parsed.version ?? 2)) {
    throw new Error("Os dados salvos pertencem a outra versão do sistema. Exporte-os antes de continuar.");
  }
  const defaults = makeDefaultState();
  const mergeLibrary = (current, seeded) => {
    const present = new Set(current.map((record) => `${record.name.toLocaleLowerCase("pt-BR")}|${record.site}`));
    return [...current, ...seeded.filter((record) => !present.has(`${record.name.toLocaleLowerCase("pt-BR")}|${record.site}`))];
  };
  for (const key of ["visits", "maintenance", "schools", "spaces", "equipment", "vehicles", "staff", "financeItems"]) {
    if (parsed[key] !== undefined && !Array.isArray(parsed[key])) {
      throw new Error(`Os dados salvos para “${key}” estão incompletos. Faça uma cópia antes de restaurar um backup válido.`);
    }
  }
  if (parsed.uniforms !== undefined && !Array.isArray(parsed.uniforms)) {
    throw new Error("Os dados salvos para uniformes estão incompletos.");
  }
  if (parsed.uniformTransactions !== undefined && !Array.isArray(parsed.uniformTransactions)) {
    throw new Error("Os lançamentos de uniformes estão incompletos.");
  }
  if (parsed.staffSchedules !== undefined && !Array.isArray(parsed.staffSchedules)) {
    throw new Error("Os lançamentos diários dos colaboradores estão incompletos. Faça uma cópia antes de restaurar um backup válido.");
  }
  if (parsed.closedStaffWeeks !== undefined && !Array.isArray(parsed.closedStaffWeeks)) {
    throw new Error("Os fechamentos semanais dos colaboradores estão incompletos.");
  }
  if (parsed.unitCostClosures !== undefined && (!parsed.unitCostClosures || typeof parsed.unitCostClosures !== "object" || Array.isArray(parsed.unitCostClosures))) {
    throw new Error("Os fechamentos de custeio das unidades estão incompletos.");
  }
  if (parsed.fiscalNotes !== undefined && !Array.isArray(parsed.fiscalNotes)) {
    throw new Error("Os dados salvos para notas fiscais estão incompletos.");
  }
  if (parsed.utilityEstimates !== undefined && !Array.isArray(parsed.utilityEstimates)) {
    throw new Error("Os dados salvos para estimativas de energia e água estão incompletos.");
  }
  validateSchedule(parsed.settings?.schedule ?? defaults.settings.schedule);
  validateSchedule(parsed.settings?.interleavedSchedule ?? parsed.settings?.schedule ?? defaults.settings.interleavedSchedule);
  const programs = (parsed.programs ?? defaults.programs).map((program) => {
    const defaultProgram = defaults.programs.find((item) => item.id === program.id);
    return defaultProgram ? { ...defaultProgram, ...program, schedule: program.schedule ?? defaultProgram.schedule } : program;
  });
  for (const defaultProgram of defaults.programs) {
    if (!programs.some((program) => program.id === defaultProgram.id)) {
      programs.push(structuredClone(defaultProgram));
    }
  }
  for (const program of programs) validateSchedule(program.schedule);
  const version = parsed.version ?? 2;
  const staff = parsed.staff ?? defaults.staff;
  return {
    ...defaults,
    ...parsed,
    version: 2,
    programs: structuredClone(programs),
    uniforms: parsed.uniforms ?? defaults.uniforms,
    uniformTransactions: parsed.uniformTransactions ?? defaults.uniformTransactions,
    maintenance: version === 1 && parsed.maintenance?.length === 0 ? defaults.maintenance : (parsed.maintenance ?? defaults.maintenance),
    spaces: version === 1 ? mergeLibrary(parsed.spaces ?? defaults.spaces, defaults.spaces) : (parsed.spaces ?? defaults.spaces),
    equipment: version === 1 ? mergeLibrary(parsed.equipment ?? defaults.equipment, defaults.equipment) : (parsed.equipment ?? defaults.equipment),
    staff: staff
      .filter((person) => person.notes !== "Nome na equipe responsável indicada pela proposta; a função individual não está especificada.")
      .map((person) => ({
        ...person,
        role: person.role === "Equipe indicada na proposta" ? "Função a confirmar" : person.role,
      })),
    staffSchedules: (parsed.staffSchedules ?? defaults.staffSchedules).map((entry) => ({
      ...entry,
      staffName: entry.staffName || staff.find((person) => person.id === entry.staffId)?.name || "Colaborador removido",
      role: entry.role || staff.find((person) => person.id === entry.staffId)?.role || "",
      value: Number(entry.value || 0),
    })),
    closedStaffWeeks: parsed.closedStaffWeeks ?? defaults.closedStaffWeeks,
    unitCostClosures: parsed.unitCostClosures ?? defaults.unitCostClosures,
    utilityEstimates: parsed.utilityEstimates ?? defaults.utilityEstimates,
    fiscalNotes: parsed.fiscalNotes ?? defaults.fiscalNotes,
    financeItems: (parsed.financeItems ?? defaults.financeItems)
      .filter((item) => !isExampleMenuItem(item))
      .map((item) => ({
        ...item,
        description: item.description || item.name || "",
        quantity: item.quantity ?? item.perStudent ?? 0,
        site: item.site || COMPLEX_SCOPE,
      })),
    documents: Array.isArray(parsed.documents) ? parsed.documents : defaults.documents,
    dairy: normalizeDairyData(parsed.dairy ?? defaults.dairy),
    settings: {
      ...defaults.settings,
      ...(parsed.settings ?? {}),
      vehicleOperatingCosts: {
        ...defaults.settings.vehicleOperatingCosts,
        ...(parsed.settings?.vehicleOperatingCosts ?? {}),
      },
      interleavedSchedule: parsed.settings?.interleavedSchedule
        ?? parsed.settings?.schedule
        ?? defaults.settings.interleavedSchedule,
    },
  };
}

let state;
let restoredFormDrafts = [];
let activePage = "dashboard";
let activeUnit = CASE_UNITS[0].name;
let calendarMonth = parseDate(`${monthKey(new Date())}-01`);
let reportArea = "expenses";
let reportFrom = startOfMonth();
let reportTo = endOfMonth();
let reportVisitClassification = "todos";
let reportData = { columns: [], rows: [], stats: [] };
let libraryQuery = "";
let financeCategoryFilter = "all";
let toastTimer;
let pendingDocumentUpload = null;

const storageAvailable = (() => {
  try {
    return typeof localStorage !== "undefined";
  } catch {
    return false;
  }
})();

function getDocumentDatabase() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB indisponível neste navegador."));
      return;
    }
    const request = indexedDB.open("case-vivo-documents", 1);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains("documents")) database.createObjectStore("documents", { keyPath: "id" });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function saveDocumentFile(document) {
  const database = await getDocumentDatabase();
  await new Promise((resolve, reject) => {
    const transaction = database.transaction("documents", "readwrite");
    transaction.objectStore("documents").put({ id: document.id, dataUrl: document.dataUrl });
    transaction.oncomplete = resolve;
    transaction.onerror = () => reject(transaction.error);
  });
  database.close();
}

async function deleteDocumentFile(id) {
  const database = await getDocumentDatabase();
  try {
    await new Promise((resolve, reject) => {
      const transaction = database.transaction("documents", "readwrite");
      transaction.objectStore("documents").delete(id);
      transaction.oncomplete = resolve;
      transaction.onerror = () => reject(transaction.error);
    });
  } finally {
    database.close();
  }
}

async function loadDocumentFiles(documents) {
  try {
    const database = await getDocumentDatabase();
    const restored = await Promise.all(documents.map((document) => new Promise((resolve, reject) => {
      const request = database.transaction("documents", "readonly").objectStore("documents").get(document.id);
      request.onsuccess = () => resolve({ ...document, dataUrl: request.result?.dataUrl || document.dataUrl || "" });
      request.onerror = () => reject(request.error);
    })));
    database.close();
    return restored;
  } catch (error) {
    console.warn("Não foi possível restaurar os documentos do armazenamento local:", error);
    return documents;
  }
}

let centralizedSaveQueue = Promise.resolve();

function persist() {
  const documents = state.documents ?? [];
  const fiscalNotes = state.fiscalNotes ?? [];
  state.closedStaffWeeks = refreshClosedStaffWeeks(state.closedStaffWeeks || [], state.staffSchedules || []);
  documents.forEach((document) => {
    if (document.dataUrl) saveDocumentFile(document).catch((error) => console.error("Não foi possível salvar o documento localmente:", error));
  });
  fiscalNotes.forEach((note) => {
    if (note.dataUrl) saveDocumentFile(note).catch((error) => console.error("Não foi possível salvar a nota fiscal localmente:", error));
  });
  const serialized = JSON.stringify({
    ...state,
    documents: documents.map(({ dataUrl, ...metadata }) => metadata),
    fiscalNotes: fiscalNotes.map(({ dataUrl, ...metadata }) => metadata),
  });
  try {
    localStorage.setItem(STORAGE_KEY, serialized);
    if (localStorage.getItem(STORAGE_KEY) !== serialized) throw new Error("o navegador não confirmou a gravação local dos dados");
  } catch (error) {
    throw new Error(`Não foi possível salvar neste navegador: ${error.message}`);
  }

  const save = centralizedSaveQueue.then(async () => {
    const response = await fetch("/api/data", {
      method: "POST",
      headers: { "Content-Type": "application/json; charset=utf-8" },
      body: serialized,
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok || !result.saved) {
      throw new Error(result.error || "o servidor não confirmou o salvamento centralizado");
    }
    updateStorageStatus(true);
  });
  centralizedSaveQueue = save.catch((error) => {
    updateStorageStatus(false);
    console.error("Não foi possível atualizar os dados centralizados:", error);
  });
  return true;
}

function updateStorageStatus(online) {
  const card = document.querySelector(".offline-card");
  const indicator = card?.querySelector(".online-indicator");
  const copy = card?.querySelector("span:last-child small");
  if (!card || !indicator || !copy) return;
  indicator.classList.toggle("offline", !online);
  copy.textContent = online ? "Dados compartilhados em todos os computadores" : "Dados locais neste navegador; GitHub Pages não compartilha entre computadores";
}

let formImportTimer;
function collectAndImportForms() {
  const forms = [...document.querySelectorAll("form")].map((form) => {
    const fields = {};
    for (const element of form.elements) {
      if (!element.name) continue;
      if (element instanceof HTMLInputElement && element.type === "checkbox") {
        (fields[element.name] ||= []).push(element.checked ? element.value : "");
      } else if (element instanceof HTMLInputElement && element.type === "file") {
        fields[element.name] = element.files?.[0]?.name || "";
      } else {
        fields[element.name] = element.value;
      }
    }
    return { id: form.id || "", fields };
  });
  fetch("/api/data", {
    method: "POST",
    headers: { "Content-Type": "application/json; charset=utf-8" },
    body: JSON.stringify({ fields: Object.assign({}, ...forms.map((form) => form.fields)) }),
  }).catch((error) => console.warn("Não foi possível importar os campos do formulário:", error));
}

function scheduleFormImport() {
  window.clearTimeout(formImportTimer);
  formImportTimer = window.setTimeout(collectAndImportForms, 500);
}

function notify(message, error = false) {
  const region = $("#toast-region");
  if (!region) return;
  window.clearTimeout(toastTimer);
  region.innerHTML = `<div class="toast${error ? " error" : ""}">${escapeHtml(message)}</div>`;
  toastTimer = window.setTimeout(() => { region.innerHTML = ""; }, 4200);
}

function getSchoolName(visit) {
  const school = state.schools.find((entry) => entry.id === visit.schoolId);
  return school?.name || visit.schoolName || "Escola não informada";
}

function getStaffName(id) {
  return state.staff.find((entry) => entry.id === id)?.name || "Colaborador removido";
}

function getProgram(visit) {
  return state.programs.find((program) => program.id === visit.programId) ?? null;
}

function visitClassification(visit) {
  const program = getProgram(visit);
  const programText = `${program?.stage || ""} ${visit.title || ""} ${visit.programId || ""}`.toLocaleLowerCase("pt-BR");
  if (programText.includes("formando")) return "formandos";

  const schoolName = `${visit.schoolName || getSchoolName(visit)}`.toLocaleLowerCase("pt-BR");
  if (schoolName.includes("santa isabel")) return "santa-isabel";
  if (schoolName.includes("viamopolis") || schoolName.includes("viamópolis")) return "viamopolis";
  return "outras";
}

function matchesReportVisitClassification(visit, classification) {
  if (classification === "todos") return true;

  const program = getProgram(visit);
  const programText = `${program?.stage || ""} ${visit.title || ""} ${visit.programId || ""}`.toLocaleLowerCase("pt-BR");
  const schoolName = `${visit.schoolName || getSchoolName(visit)}`.toLocaleLowerCase("pt-BR");

  if (classification === "formandos") return programText.includes("formando");
  if (classification === "santa-isabel") return schoolName.includes("santa isabel");
  if (classification === "viamopolis") return schoolName.includes("viamopolis") || schoolName.includes("viamópolis");
  return false;
}

function visitClassificationLabel(classification) {
  return {
    todos: "Todos",
    "santa-isabel": "Santa Isabel",
    viamopolis: "Viamópolis",
    formandos: "Formandos",
  }[classification] ?? "Todos";
}

function getVisitSchedule(visit) {
  return visit.mode === "interleaved"
    ? state.settings.interleavedSchedule
    : getProgram(visit)?.schedule ?? state.settings.schedule;
}

function buildVisitAgenda(visit) {
  const program = visit.mode === "interleaved" ? null : getProgram(visit);
  return buildVisitTimeline(visit, getVisitSchedule(visit), program);
}

function getVisitStaffHours(visit) {
  return (visit.staffAssignments ?? []).reduce((total, entry) => total + Number(entry.hours || 0), 0);
}

function isUpcoming(visit) {
  return visit.status !== "cancelada" && visit.date >= todayKey();
}

function getNextVisits() {
  return state.visits
    .filter(isUpcoming)
    .sort((a, b) => `${a.date} ${a.startTime}`.localeCompare(`${b.date} ${b.startTime}`));
}

function getSiteAddress(site) {
  if (site === "Case Viver") return state.settings.caseViverAddress;
  if (site === "Case Ilha Verde") return state.settings.ilhaVerdeAddress;
  return "";
}

function go(page) {
  const pageTitle = page === "case-space" ? activeUnit : PAGE_TITLES[page];
  if (!pageTitle) return;
  activePage = page;
  $$(".page-view").forEach((view) => {
    const active = view.dataset.view === page;
    view.classList.toggle("active", active);
    view.hidden = !active;
  });
  $$(".nav-link").forEach((link) => link.classList.toggle(
    "active",
    link.dataset.nav === page
      || (page === "case-space" && link.dataset.unit === activeUnit)
      || (page === "dairy" && link.dataset.unit === "Case Agro"),
  ));
  $("#breadcrumb-current").textContent = pageTitle;
  $("#header-add").hidden = page === "dairy" || (page === "case-space" && activeUnit === "Case Agro");
  $("#sidebar").classList.remove("open");
  updateMenuToggle();
  renderPage(page);
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function renderPage(page) {
  $("#visit-count").textContent = String(getNextVisits().length);
  $("#maintenance-dot").hidden = !state.maintenance.some((task) => task.status !== "concluída");
  const renderers = {
    dashboard: renderDashboard,
    "case-space": renderCaseSpace,
    dairy: renderDairy,
    programs: renderPrograms,
    agenda: renderAgenda,
    visits: renderVisits,
    maintenance: renderMaintenance,
    library: renderLibrary,
    finance: renderFinance,
    reports: renderReports,
    settings: renderSettings,
  };
  renderers[page]?.();
}

function heading(kicker, title, description, actions = "") {
  return `
    <div class="page-heading">
      <div>
        <div class="eyebrow">${escapeHtml(kicker)}</div>
        <h1>${escapeHtml(title)}</h1>
        <p class="page-subtitle">${escapeHtml(description)}</p>
      </div>
      ${actions ? `<div class="heading-actions">${actions}</div>` : ""}
    </div>`;
}

function pageActions({ add = "", report = false } = {}) {
  const items = [];
  if (report) items.push(`<button class="button button-outline" data-action="print"><span>▤</span> Imprimir</button>`);
  if (add) items.push(`<button class="button button-primary" data-action="${escapeAttribute(add)}"><span>＋</span> Adicionar</button>`);
  return items.join("");
}

function statusPill(status) {
  const label = {
    planejada: "Planejada",
    confirmada: "Confirmada",
    concluída: "Concluída",
    cancelada: "Cancelada",
    pendente: "Pendente",
    "em andamento": "Em andamento",
  }[status] ?? status ?? "Sem situação";
  return `<span class="status-pill status-${escapeAttribute(status || "")}">${escapeHtml(label)}</span>`;
}

function sitePill(site) {
  return `<span class="site-pill${site === "Case Ilha Verde" ? " ilha" : ""}">${escapeHtml(site)}</span>`;
}

function metricCard(label, value, note, icon) {
  return `<div class="metric-card"><div class="metric-top"><span class="metric-label">${escapeHtml(label)}</span><span class="metric-icon">${icon}</span></div><div class="metric-value">${escapeHtml(value)}</div><div class="metric-caption">${escapeHtml(note)}</div></div>`;
}

function emptyState(icon, title, message, action = "") {
  return `<div class="empty-state"><span class="empty-icon">${icon}</span><strong>${escapeHtml(title)}</strong><p>${escapeHtml(message)}</p>${action ? `<button class="text-button" data-action="${escapeAttribute(action)}">Adicionar agora →</button>` : ""}</div>`;
}

function dateTile(date) {
  const parsed = parseDate(date);
  if (!parsed) return "";
  const month = new Intl.DateTimeFormat("pt-BR", { month: "short" }).format(parsed).replace(".", "");
  return `<span class="date-tile"><strong>${parsed.getDate()}</strong><small>${escapeHtml(month)}</small></span>`;
}

function renderDashboard() {
  const nextVisits = getNextVisits();
  const nextStudents = nextVisits.reduce((sum, visit) => sum + Number(visit.students || 0), 0);
  const openTasks = state.maintenance.filter((task) => task.status !== "concluída").length;
  const effectiveCost = state.financeItems.reduce(
    (sum, item) => sum + Number(item.quantity ?? item.perStudent ?? 0) * Number(item.unitCost || 0),
    0,
  );
  const unitCards = CASE_UNITS.map((unit) => `
    <button class="unit-orbit-card ${unit.tone}" data-unit="${escapeAttribute(unit.name)}" aria-label="Abrir ${escapeAttribute(unit.name)}">
      <span class="unit-orbit-icon" aria-hidden="true">${unit.icon}</span>
      <span class="unit-orbit-code">${unit.code}</span>
      <strong>${escapeHtml(unit.name)}</strong>
      <small>${escapeHtml(unit.description)}</small>
      <span class="unit-orbit-arrow">Abrir unidade <b>↗</b></span>
    </button>`).join("");
  const modules = [
    { title: "Equipamentos", description: "Inventário por CASE", icon: "▤", action: "open-module", module: "equipment" },
    { title: "Compras/Produção", description: "Compras de ingredientes e utensílios para produção", icon: "◉", action: "open-module", module: "menu" },
    { title: "Colaboradores", description: "Cadastro manual por unidade", icon: "◎", action: "open-module", module: "staff" },
    { title: "Agenda", description: "Visitas, datas e grupos", icon: "▦", nav: "agenda" },
    { title: "Manutenção", description: "Demandas e prazos", icon: "⌁", nav: "maintenance" },
    { title: "Relatórios", description: "Resumo por área", icon: "▥", nav: "reports" },
  ].map((module) => `
    <button class="module-orbit-card" ${module.nav ? `data-nav="${module.nav}"` : `data-action="${module.action}" data-module="${module.module}"`}>
      <span class="module-orbit-icon" aria-hidden="true">${module.icon}</span>
      <span><strong>${module.title}</strong><small>${module.description}</small></span>
      <b class="module-arrow">↗</b>
    </button>`).join("");
  const programCards = state.programs.map((program, index) => `
    <button class="project-route-card" data-nav="programs">
      <span class="project-route-index">0${index + 1}</span>
      <span><strong>${escapeHtml(program.stage)}</strong><small>${escapeHtml(program.age)} · ${escapeHtml(program.site)}</small><small class="project-route-objective">${escapeHtml(program.objective)}</small></span>
      <span class="module-arrow">↗</span>
    </button>`).join("");
  $("#page-dashboard").innerHTML = `
    <section class="complex-cover" aria-label="Complexo|Ambiental|Sustentável|Educacional">
      <div class="cover-copy">
        <div class="cover-eyebrow"><span></span> PROJETO PEDAGÓGICO · PAINEL ADMINISTRATIVO</div>
        <h1>COMPLEXO<span class="cover-separator">|</span><wbr>AMBIENTAL<span class="cover-separator">|</span><wbr><em>SUSTENTÁVEL<span class="cover-separator">|</span><wbr>EDUCACIONAL</em></h1>
        <p>Uma proposta integrada de educação, natureza e sustentabilidade. Acesse cada eixo do complexo e organize os dados pedagógicos, operacionais e econômicos.</p>
        <div class="cover-signature"><span>4 EIXOS</span><i></i><span>1 PONTO COMERCIAL</span><i></i><span>UM COMPLEXO</span></div>
      </div>
      <div class="cover-graphic" aria-hidden="true"><div class="cover-ring ring-one"></div><div class="cover-ring ring-two"></div><div class="cover-emblem"><span>CASE</span><strong>+</strong><span>EMPORIO</span></div><div class="cover-node node-viver">VIVER</div><div class="cover-node node-ilha">ILHA VERDE</div><div class="cover-node node-agro">AGRO</div><div class="cover-node node-agua">ÁGUA</div></div>
    </section>
    <section class="home-section document-manager">
      <div class="document-manager-heading">
        <div><div class="eyebrow">PROPOSTA PEDAGÓGICA ENCAMINHADA</div><h2>Gerenciamento de documentos</h2><p>Organize arquivos PDF, Word e planilhas Excel relacionadas ao projeto pedagógico.</p></div>
        <div class="document-upload-actions">
          <label class="button document-upload-button" for="document-upload"><span aria-hidden="true">＋</span> Selecionar documento / planilha</label>
          <button class="button button-primary" type="button" data-action="save-document" ${pendingDocumentUpload ? "" : "disabled"}>Salvar documento</button>
        </div>
        <input class="document-upload-input" id="document-upload" type="file" accept=".pdf,.doc,.docx,.xls,.xlsx,.csv,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv">
      </div>
      <div class="document-list" id="document-list">
        ${state.documents.map((document) => {
          const extension = document.name.split(".").pop()?.toUpperCase() || "ARQUIVO";
          const size = document.size ? `${Math.max(1, Math.round(document.size / 1024))} KB` : "Tamanho não informado";
          const isPdf = document.type === "pdf";
          const action = isPdf ? "open-document" : "download-document";
          const actionLabel = isPdf ? "Abrir PDF" : ["xls", "xlsx", "csv"].includes(document.type) ? "Baixar planilha" : "Baixar Word";
          return `<article class="document-item"><div class="document-file-icon">${escapeHtml(extension)}</div><div class="document-file-info"><strong>${escapeHtml(document.name)}</strong><small>${escapeHtml(size)}${document.addedAt ? ` · Adicionado em ${escapeHtml(document.addedAt)}` : ""}</small></div><button class="document-open" type="button" data-action="${action}" data-id="${escapeAttribute(document.id)}">${actionLabel}</button><button class="document-delete" type="button" data-action="delete-document" data-id="${escapeAttribute(document.id)}" title="Excluir ${escapeAttribute(document.name)}" aria-label="Excluir ${escapeAttribute(document.name)}">🗑<span>Excluir</span></button></article>`;
        }).join("") || `<div class="document-empty"><span>▤</span><strong>Nenhum documento anexado</strong><small>Use o botão acima para inserir um PDF, arquivo Word ou planilha Excel.</small></div>`}
      </div>
    </section>
    <section class="overview-strip" aria-label="Resumo quantitativo e econômico">
      <div class="overview-item"><span class="overview-label">VISITAÇÕES PREVISTAS</span><strong>${nextVisits.length}</strong><small>${nextStudents} alunos cadastrados</small></div>
      <div class="overview-item"><span class="overview-label">DEMANDAS EM ABERTO</span><strong>${openTasks}</strong><small>manutenções a acompanhar</small></div>
      <div class="overview-item"><span class="overview-label">EQUIPE CADASTRADA</span><strong>${state.staff.length}</strong><small>${state.staff.length ? "nomes inseridos manualmente" : "aguardando cadastro manual"}</small></div>
      <div class="overview-item overview-finance"><span class="overview-label">CUSTO EFETIVO</span><strong>${escapeHtml(formatCurrency(effectiveCost))}</strong><small>total dos lançamentos realizados</small></div>
    </section>
    <section class="home-section">
      <div class="home-section-heading"><div><div class="eyebrow">NAVEGAÇÃO DO COMPLEXO</div><h2>Escolha um eixo para acessar</h2></div><span class="home-section-note">Cada janela organiza os dados da sua unidade</span></div>
      <div class="unit-orbit-grid">${unitCards}</div>
    </section>
    <section class="home-section modules-section">
      <div class="home-section-heading"><div><div class="eyebrow">ROTINA ADMINISTRATIVA</div><h2>Controles do dia a dia</h2></div><span class="home-section-note">Cadastros e cálculos atualizados manualmente</span></div>
      <div class="module-orbit-grid">${modules}</div>
    </section>`;
}

function unitCostClosurePreviewMarkup(unitCost, payers, ticketValue) {
  const result = calculateCostClosure(unitCost, payers, ticketValue);
  if (!result) {
    return `<p class="unit-cost-closing-empty">Informe uma quantidade de pagantes e o valor por pagante.</p>`;
  }
  const balanceClass = result.balance >= 0 ? "unit-cost-closing-positive" : "unit-cost-closing-negative";
  return `
    <div class="unit-cost-closing-metrics">
      <span><strong>${escapeHtml(formatCurrency(unitCost))}</strong>Custo desta unidade</span>
      <span><strong>${escapeHtml(formatCurrency(result.revenue))}</strong>Montante arrecadado</span>
      <span class="${balanceClass}"><strong>${escapeHtml(formatCurrency(Math.abs(result.balance)))}</strong>${result.balance >= 0 ? "Saldo acima do custo" : "Déficit em relação ao custo"}</span>
      <span><strong>${result.coverage === null ? "Não calculável" : `${result.coverage.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`}</strong>Cobertura do custo</span>
      <span><strong>${result.costPerPayer === null ? "Não calculável" : escapeHtml(formatCurrency(result.costPerPayer))}</strong>Custo por visitante</span>
    </div>`;
}

function updateUnitCostClosurePreview() {
  const payers = $("#unit-cost-payers")?.value;
  const ticketValue = $("#unit-cost-ticket")?.value;
  const unitCost = Number($("#unit-cost-payers")?.dataset.cost || 0);
  const preview = $("#unit-cost-closure-preview");
  if (preview) preview.innerHTML = unitCostClosurePreviewMarkup(unitCost, payers, parseCurrency(ticketValue));
}

function saveUnitCostClosure(unitName) {
  const payers = Number($("#unit-cost-payers")?.value);
  const ticketValue = parseCurrency($("#unit-cost-ticket")?.value);
  if (!Number.isInteger(payers) || payers <= 0) throw new Error("Informe uma quantidade inteira de visitantes pagantes maior que zero.");
  if (!Number.isFinite(ticketValue) || ticketValue < 0) throw new Error("Informe um valor por visitante válido.");

  state.unitCostClosures = state.unitCostClosures ?? {};
  state.unitCostClosures[unitName] = {
    payers,
    ticketValue,
    updatedAt: new Date().toISOString(),
  };
  persist();
  renderPage(activePage);
  notify("Fechamento do custeio lançado.");
}

function deleteUnitCostClosure(unitName) {
  if (!confirmAction(`Excluir o fechamento do custeio de ${unitName}?`)) return;
  state.unitCostClosures = state.unitCostClosures ?? {};
  delete state.unitCostClosures[unitName];
  persist();
  renderPage(activePage);
  notify("Fechamento do custeio excluído.");
}

function printUnitCostClosure(unitName) {
  const unit = CASE_UNITS.find((entry) => entry.name === unitName);
  if (!unit) throw new Error("Unidade do complexo não encontrada.");
  const payers = Number($("#unit-cost-payers")?.value);
  const ticketValue = parseCurrency($("#unit-cost-ticket")?.value);
  const unitCost = Number($("#unit-cost-payers")?.dataset.cost);
  if (!Number.isInteger(payers) || payers <= 0) throw new Error("Informe uma quantidade inteira de visitantes pagantes maior que zero.");
  if (!Number.isFinite(ticketValue) || ticketValue < 0) throw new Error("Informe um valor por visitante válido.");
  if (!Number.isFinite(unitCost) || unitCost < 0) throw new Error("O custo atual da unidade não está disponível para impressão.");

  $("#print-document").innerHTML = `
    <div class="print-cover">
      <div class="print-kicker">CASE VIVER · FECHAMENTO DO CUSTEIO</div>
      <h1>Comparativo entre custo e arrecadação</h1>
      <p>${escapeHtml(unit.name)} · Emitido em ${escapeHtml(formatDate(todayKey(), { day: "numeric", month: "long", year: "numeric" }))}</p>
      <div class="print-facts">
        <span><strong>Visitantes pagantes</strong>${payers}</span>
        <span><strong>Valor por visitante</strong>${escapeHtml(formatCurrency(ticketValue))}</span>
        <span><strong>Custo atual da unidade</strong>${escapeHtml(formatCurrency(unitCost))}</span>
      </div>
      <div class="unit-cost-closing-preview">${unitCostClosurePreviewMarkup(unitCost, payers, ticketValue)}</div>
    </div>`;
  const cleanup = () => {
    document.body.classList.remove("closure-print");
    $("#print-document").replaceChildren();
    window.removeEventListener("afterprint", cleanup);
  };
  document.body.classList.add("closure-print");
  window.addEventListener("afterprint", cleanup, { once: true });
  window.print();
  window.setTimeout(cleanup, 3000);
}

function renderCaseSpace() {
  const unit = CASE_UNITS.find((entry) => entry.name === activeUnit);
  if (!unit) throw new Error("Unidade do complexo não encontrada.");
  const equipment = state.equipment.filter((item) => item.site === unit.name);
  const unitCosts = state.financeItems.filter((item) => item.site === unit.name);
  const staff = state.staff.filter((person) => person.site === unit.name);
  const visits = [...state.visits]
    .filter((visit) => visit.site === unit.name)
    .sort((a, b) => `${a.date} ${a.startTime}`.localeCompare(`${b.date} ${b.startTime}`));
  const classificationFilter = $("#unit-visits-classification")?.value || "todos";
  const historyVisits = visits.filter((visit) =>
    classificationFilter === "todos" || visitClassification(visit) === classificationFilter
  );
  const pupils = visits.reduce((sum, visit) => sum + Number(visit.students || 0), 0);
  const unitStaffIds = new Set(staff.map((person) => person.id));
  const closedWeeks = refreshClosedStaffWeeks(state.closedStaffWeeks || [], state.staffSchedules || [])
    .map((week) => ({
      ...week,
      payments: (week.payments || []).filter((payment) => unitStaffIds.has(payment.staffId)),
    }))
    .filter((week) => (week.payments || []).length > 0)
    .map((week) => ({
      ...week,
      total: (week.payments || []).reduce((sum, payment) => sum + Number(payment.value || 0), 0),
    }));
  const vehicleCosts = calculateVehicleOperatingCosts(
    visits,
    state.schools,
    state.vehicles,
    state.settings.vehicleOperatingCosts,
  );
  const unitUtilities = (state.utilityEstimates || []).filter((estimate) =>
    estimate.site === unit.name || estimate.site === COMPLEX_SCOPE
  );
  const expenseSummary = summarizeExpenses(unitCosts, closedWeeks, vehicleCosts.totalCost, unitUtilities);
  const menuProjection = expenseSummary.totalMax;
  const unitCostMetric = unit.name === "Case Agro"
    ? ""
    : `<span><strong>${escapeHtml(formatCurrency(menuProjection))}</strong> custos desta unidade</span>`;
  const cleaningTotal = unitCosts
    .filter((item) => item.category === "Limpeza e higiene")
    .reduce((sum, item) => sum + Number(item.quantity ?? item.perStudent ?? 0) * Number(item.unitCost || 0), 0);
  const productionTotal = expenseSummary.financeTotal - cleaningTotal;
  const itemRows = equipment.map((item) => `<tr><td><strong>${escapeHtml(item.name)}</strong><small>${escapeHtml(item.condition || "Condição a confirmar")}</small></td><td>${item.quantity === null || item.quantity === "" || item.quantity === undefined ? "A informar" : Number(item.quantity)}</td><td><div class="table-actions"><button class="table-action" data-action="edit-equipment" data-id="${escapeAttribute(item.id)}">Editar</button><button class="table-action delete" data-action="delete-library" data-tab="equipment" data-id="${escapeAttribute(item.id)}">Excluir</button></div></td></tr>`).join("");
  const menuRows = unitCosts.map((item) => {
    const quantity = Number(item.quantity ?? item.perStudent ?? 0);
    const total = quantity * Number(item.unitCost || 0);
    return `<tr><td><strong>${escapeHtml(item.description || item.name)}</strong><small>${escapeHtml(item.category || "Alimentação")}</small></td><td>${quantity} ${escapeHtml(item.unit || "unidade")}</td><td>${escapeHtml(formatCurrency(item.unitCost))}</td><td><strong>${escapeHtml(formatCurrency(total))}</strong><div class="table-actions"><button class="table-action" data-action="edit-finance-item" data-id="${escapeAttribute(item.id)}">Editar</button><button class="table-action delete" data-action="delete-library" data-tab="financeItems" data-id="${escapeAttribute(item.id)}">Excluir</button></div></td></tr>`;
  }).join("");
  const visitRows = historyVisits.map((visit) => {
    const school = escapeHtml(visit.schoolName || getSchoolName(visit));
    const staffNames = (visit.staffAssignments ?? []).map((assignment) => getStaffName(assignment.staffId)).join(", ");
    return `<tr><td><strong>${escapeHtml(formatDate(visit.date, { day: "numeric", month: "short", year: "numeric" }))}</strong><small>${escapeHtml(visit.startTime)}–${escapeHtml(addMinutes(visit.startTime, 240))}</small></td><td><strong>${school}</strong><small>${escapeHtml(visit.title || "Visitação pedagógica")}</small></td><td>${Number(visit.students)} alunos</td><td>${escapeHtml(staffNames || "Equipe não atribuída")}</td><td>${statusPill(visit.status)}</td><td><button class="table-action" data-action="edit-visit" data-id="${escapeAttribute(visit.id)}">Abrir</button></td></tr>`;
  }).join("");
  const staffRows = staff.map((person) => {
    const assignedHours = visits.reduce((sum, visit) => sum + (visit.staffAssignments ?? []).filter((assignment) => assignment.staffId === person.id).reduce((hours, assignment) => hours + Number(assignment.hours || 0), 0), 0);
    return `<tr><td><strong>${escapeHtml(person.name)}</strong></td><td>${escapeHtml(person.role || "Atuação a definir")}</td><td>${assignedHours || "—"}${assignedHours ? " h" : ""}</td><td><div class="table-actions"><button class="table-action" data-action="edit-staff" data-id="${escapeAttribute(person.id)}">Editar</button><button class="table-action delete" data-action="delete-library" data-tab="staff" data-id="${escapeAttribute(person.id)}">Excluir</button></div></td></tr>`;
  }).join("");
  const unitStaffPanel = unit.name === "Case Agro"
    ? ""
    : `<section class="unit-module-panel unit-staff-panel">
        <div class="unit-module-heading"><div><span class="unit-module-icon staff-icon">◎</span><div><h2>Colaboradores</h2><p>${staff.length} nome(s) cadastrado(s) manualmente</p></div></div><button class="button button-primary button-small" data-action="add-unit-staff">＋ Incluir nome</button></div>
        <div class="table-wrap"><table class="data-table"><thead><tr><th>Nome</th><th>Atividade</th><th>Horas programadas</th><th>Ações</th></tr></thead><tbody>${staffRows || `<tr><td colspan="4" class="table-empty">Nenhum colaborador cadastrado. A lista permanece em branco até você incluir os nomes.</td></tr>`}</tbody></table></div>
      </section>`;
  const isAgroUnit = unit.name === "Case Agro";
  const currentDairyMonth = monthKey(new Date());
  const currentDairySummary = isAgroUnit ? summarizeDairy(currentDairyMonth, state.dairy) : null;
  const unitActivityPanels = isAgroUnit
    ? ""
    : `<section class="unit-module-panel">
        <div class="unit-module-heading"><div><span class="unit-module-icon">▦</span><div><h2>Histórico de visitações</h2><p>${historyVisits.length} registro(s) desta classificação</p></div></div><div class="toolbar-group"><select class="field-select filter-select" id="unit-visits-classification" aria-label="Classificar alunos do histórico"><option value="todos" ${classificationFilter === "todos" ? "selected" : ""}>Todos</option><option value="santa-isabel" ${classificationFilter === "santa-isabel" ? "selected" : ""}>Santa Isabel</option><option value="viamopolis" ${classificationFilter === "viamopolis" ? "selected" : ""}>Viamópolis</option><option value="formandos" ${classificationFilter === "formandos" ? "selected" : ""}>Formandos</option></select><button class="button button-outline button-small" data-action="print-unit-visits" data-print-unit="${escapeAttribute(unit.name)}">▤ Imprimir histórico</button><button class="button button-primary button-small" data-action="new-visit">＋ Nova visitação</button></div></div>
        <div class="table-wrap"><table class="data-table"><thead><tr><th>Data</th><th>Visitação</th><th>Participantes</th><th>Equipe</th><th>Status</th><th>Ações</th></tr></thead><tbody>${visitRows || `<tr><td colspan="6" class="table-empty">${classificationFilter === "todos" ? `Nenhuma visitação cadastrada para ${escapeHtml(unit.name)}.` : "Nenhuma visitação encontrada para esta classificação."}</td></tr>`}</tbody></table></div>
      </section>
      <section class="unit-module-panel">
        <div class="unit-module-heading"><div><span class="unit-module-icon">▤</span><div><h2>Equipamentos</h2><p>${equipment.length} registro(s) nesta unidade</p></div></div><button class="button button-primary button-small" data-action="add-unit-equipment">＋ Incluir</button></div>
        <div class="table-wrap"><table class="data-table"><thead><tr><th>Equipamento</th><th>Quantidade</th><th>Ações</th></tr></thead><tbody>${itemRows || `<tr><td colspan="3" class="table-empty">Nenhum equipamento cadastrado para ${escapeHtml(unit.name)}. Use “Incluir” para começar.</td></tr>`}</tbody></table></div>
      </section>`;
  const unitHeroMetrics = isAgroUnit
    ? ""
    : `<div class="unit-hero-metrics"><span><strong>${visits.length}</strong> visitações registradas</span><span><strong>${pupils}</strong> alunos</span>${unitCostMetric}</div>`;
  const unitSharedLinks = isAgroUnit
    ? `<button class="button button-outline" data-nav="maintenance">Abrir manutenção</button><button class="button button-outline" data-nav="reports">Ver relatórios</button>`
    : `<button class="button button-outline" data-nav="agenda">Abrir agenda de visitas</button><button class="button button-outline" data-nav="maintenance">Abrir manutenção</button><button class="button button-outline" data-nav="reports">Ver relatórios</button>`;
  const costPanel = isAgroUnit
    ? `<section class="unit-module-panel dairy-entry-panel">
        <div class="unit-module-heading"><div><span class="unit-module-icon meal-icon">◉</span><div><h2>Laticínio · centro de custo inicial</h2><p>Produção própria de leite Jersey e fabricação de derivados</p></div></div><button class="button button-primary button-small" data-action="open-dairy-module">Abrir Laticínio</button></div>
        <div class="dairy-entry-summary"><span><strong>${currentDairySummary.litersAccepted.toLocaleString("pt-BR")} L</strong> leite liberado no mês</span><span><strong>${currentDairySummary.batches.length}</strong> lote(s) de fabricação</span><span><strong>${currentDairySummary.milkCostPerLiter === null ? "Pendente" : escapeHtml(formatCurrency(currentDairySummary.milkCostPerLiter))}</strong> custo do leite por litro</span></div>
      </section>`
    : `<section class="unit-module-panel">
        <div class="unit-module-heading"><div><span class="unit-module-icon meal-icon">◉</span><div><h2>Consumo e custos acumulados</h2><p>Mesmo custo total exibido no relatório geral · ${escapeHtml(formatCurrency(menuProjection))}</p></div></div><button class="button button-primary button-small" data-action="add-unit-menu">＋ Novo lançamento</button></div>
        <div class="unit-cost-summary">
          <div><span>Fechamentos da equipe</span><strong>${escapeHtml(formatCurrency(expenseSummary.paymentTotal))}</strong></div>
          <div><span>Compras/Produção</span><strong>${escapeHtml(formatCurrency(productionTotal))}</strong></div>
          <div><span>Limpeza e higiene</span><strong>${escapeHtml(formatCurrency(cleaningTotal))}</strong></div>
          <div><span>Veículos</span><strong>${escapeHtml(formatCurrency(expenseSummary.vehicleOperatingTotal))}</strong></div>
          <div><span>Energia elétrica</span><strong>${escapeHtml(formatCurrency(expenseSummary.utilityCosts.energyMax))}</strong></div>
          <div><span>Água e esgoto</span><strong>${escapeHtml(formatCurrency(expenseSummary.waterAndSewageMax))}</strong></div>
          <div class="unit-cost-total"><span>Custo total acumulado</span><strong>${escapeHtml(formatCurrency(menuProjection))}</strong></div>
        </div>
        <div class="table-wrap"><table class="data-table"><thead><tr><th>Descrição</th><th>Quantidade</th><th>Valor unitário</th><th>Valor total</th></tr></thead><tbody>${menuRows || `<tr><td colspan="4" class="table-empty">Nenhum custo lançado para esta unidade.</td></tr>`}</tbody></table></div>
        <p class="unit-module-note">O total acima reúne todos os custos do CASE VIVER cadastrados no relatório geral.</p>
      </section>`;
  const savedClosure = state.unitCostClosures?.[unit.name];
  const closurePayers = savedClosure?.payers ?? (unit.name === "Case Viver" ? 807 : "");
  const closureTicket = savedClosure?.ticketValue ?? (unit.name === "Case Viver" ? 40 : "");
  const closurePanel = isAgroUnit
    ? ""
    : `<section class="unit-module-panel unit-cost-closing-panel">
        <div class="unit-module-heading"><div><span class="unit-module-icon meal-icon">◉</span><div><h2>Fechamento do custeio</h2><p>Confronte o custo da unidade com os visitantes pagantes e o montante arrecadado.</p></div></div></div>
        <div class="unit-cost-closing-fields">
          <div class="form-group"><label for="unit-cost-payers">VISITANTES PAGANTES</label><input class="field-input" id="unit-cost-payers" type="number" min="1" step="1" value="${escapeAttribute(closurePayers)}" data-cost="${escapeAttribute(menuProjection)}"></div>
          <div class="form-group"><label for="unit-cost-ticket">VALOR POR VISITANTE (R$)</label><input class="field-input" id="unit-cost-ticket" type="number" min="0" step="0.01" value="${escapeAttribute(closureTicket)}" data-cost="${escapeAttribute(menuProjection)}"></div>
        </div>
        <div class="unit-cost-closing-preview" id="unit-cost-closure-preview">${unitCostClosurePreviewMarkup(menuProjection, closurePayers, closureTicket)}</div>
        <div class="unit-cost-closing-actions">
          <button class="button button-primary" data-action="save-unit-cost-closure" data-unit="${escapeAttribute(unit.name)}">${savedClosure ? "Salvar alterações" : "Lançar fechamento"}</button>
          <button class="button button-outline" data-action="print-unit-cost-closure" data-unit="${escapeAttribute(unit.name)}">Imprimir comparativo</button>
          <button class="button button-outline delete" data-action="delete-unit-cost-closure" data-unit="${escapeAttribute(unit.name)}" ${savedClosure ? "" : "disabled"}>Excluir fechamento</button>
        </div>
      </section>`;
  $("#page-case-space").innerHTML = `
    <section class="unit-page-hero ${unit.tone}">
      <button class="unit-back-link" data-nav="dashboard">← Voltar ao complexo</button>
      <div class="unit-page-hero-content"><span class="unit-page-emblem">${unit.icon}</span><div><div class="eyebrow">${unit.code} · EIXO DO COMPLEXO</div><h1>${escapeHtml(unit.name)}</h1><p>${escapeHtml(unit.description)}</p></div></div>
      ${unitHeroMetrics}
    </section>
    <div class="unit-module-grid">
      ${unitActivityPanels}
      ${costPanel}
      ${closurePanel}
      ${unitStaffPanel}
    </div>
    <div class="unit-shared-links">${unitSharedLinks}</div>`;
}

function renderDairy() {
  const selectedMonth = $("#dairy-month")?.value || monthKey(new Date());
  const summary = summarizeDairy(selectedMonth, state.dairy);
  const collaboratorRows = state.dairy.collaborators.map((person) =>
    `<tr><td><strong>${escapeHtml(person.name)}</strong></td><td>${escapeHtml(person.role || "Função a definir")}</td><td>${escapeHtml(person.notes || "—")}</td><td><div class="table-actions"><button class="table-action" data-action="edit-dairy-collaborator" data-id="${escapeAttribute(person.id)}">Editar</button><button class="table-action delete" data-action="delete-dairy-collaborator" data-id="${escapeAttribute(person.id)}">Excluir</button></div></td></tr>`
  ).join("");
  const [year, month] = selectedMonth.split("-").map(Number);
  const lastDay = new Date(year, month, 0).getDate();
  const stockAtMonthEnd = milkBalanceThrough(
    `${selectedMonth}-${String(lastDay).padStart(2, "0")}`,
    state.dairy.milkTransfers,
    state.dairy.productionBatches,
  );
  const transferRows = summary.transfers
    .slice()
    .sort((a, b) => b.date.localeCompare(a.date))
    .map((transfer) => {
      const accepted = transfer.qualityStatus === "liberado"
        ? Math.max(0, Number(transfer.litersReceived || 0) - Number(transfer.litersRejected || 0))
        : 0;
      const quality = {
        liberado: "Liberado",
        aguardando: "Aguardando análise",
        rejeitado: "Rejeitado",
      }[transfer.qualityStatus] || "Aguardando análise";
      const qualityTests = transfer.qualityTests ?? {};
      const numericResults = DAIRY_QUALITY_MEASUREMENTS
        .filter((field) => qualityTests[field.id] !== "" && qualityTests[field.id] !== null && qualityTests[field.id] !== undefined)
        .map((field) => `<div><dt>${escapeHtml(field.label)}</dt><dd>${Number(qualityTests[field.id]).toLocaleString("pt-BR")} ${escapeHtml(field.unit)}</dd></div>`);
      const categoricalResults = DAIRY_QUALITY_RESULTS
        .filter((field) => qualityTests[field.id] && qualityTests[field.id] !== "nao_avaliado")
        .map((field) => {
          const label = field.options.find(([value]) => value === qualityTests[field.id])?.[1] || qualityTests[field.id];
          return `<div><dt>${escapeHtml(field.label)}</dt><dd>${escapeHtml(label)}</dd></div>`;
        });
      const responsibleResults = [
        qualityTests.responsible ? `<div><dt>Responsável</dt><dd>${escapeHtml(qualityTests.responsible)}</dd></div>` : "",
        qualityTests.verifiedBy ? `<div><dt>Verificado por</dt><dd>${escapeHtml(qualityTests.verifiedBy)}</dd></div>` : "",
      ].filter(Boolean);
      const allQualityResults = [...numericResults, ...categoricalResults, ...responsibleResults];
      const qualityDetails = allQualityResults.length
        ? `<details class="dairy-quality-details"><summary>Ver ${allQualityResults.length} resultado(s)</summary><dl>${allQualityResults.join("")}</dl></details>`
        : "Não preenchidas";
      const diagnosis = diagnoseDairyProcess(qualityTests);
      const diagnosisDetails = diagnosis.observedCount
        ? `<details class="dairy-quality-details"><summary>Diagnóstico técnico: ${escapeHtml(diagnosis.summary)}</summary><dl>${diagnosis.checks.map((check) => `<div><dt>${escapeHtml(check.label)}</dt><dd>${escapeHtml(check.observedLabel)} · esperado ${escapeHtml(check.expectedLabel)} · ${escapeHtml({
          within: "Dentro da referência",
          outside: "Fora da referência",
          pending: "Pendente",
        }[check.status] || "Pendente")}</dd></div>`).join("")}<div><dt>Fonte</dt><dd>${escapeHtml(DAIRY_TECHNICAL_REFERENCE.label)} · ${escapeHtml(DAIRY_TECHNICAL_REFERENCE.sourceType)} · ${escapeHtml(DAIRY_TECHNICAL_REFERENCE.validationStatus)}</dd></div></dl></details>`
        : `<span class="cell-secondary">Diagnóstico técnico não preenchido</span>`;
      return `<tr>
        <td><strong>${escapeHtml(formatDate(transfer.date))}</strong><small>${escapeHtml(transfer.sampleTime || "Hora não informada")}</small></td>
        <td>${Number(transfer.litersReceived).toLocaleString("pt-BR")} L</td>
        <td>${Number(transfer.litersRejected || 0).toLocaleString("pt-BR")} L</td>
        <td>${accepted.toLocaleString("pt-BR")} L</td>
        <td>${escapeHtml(quality)}</td>
        <td>${qualityDetails}${diagnosisDetails}</td>
        <td>${escapeHtml(transfer.notes || "—")}</td>
        <td><div class="table-actions"><button class="table-action" data-action="edit-dairy-transfer" data-id="${escapeAttribute(transfer.id)}">Editar</button><button class="table-action delete" data-action="delete-dairy-transfer" data-id="${escapeAttribute(transfer.id)}">Excluir</button></div></td>
      </tr>`;
    }).join("");
  const batchRows = summary.batches
    .slice()
    .sort((a, b) => b.date.localeCompare(a.date))
    .map((batch) => {
      const product = DAIRY_PRODUCTS.find((entry) => entry.id === batch.productLine);
      const unitMilkCost = calculateMilkCostPerLiter(
        dairyMonth(batch.date),
        state.dairy.milkTransfers,
        state.dairy.costEntries,
      );
      const costs = calculateBatchCosts(batch, unitMilkCost);
      return `<tr>
        <td><strong>${escapeHtml(formatDate(batch.date))}</strong><small>${escapeHtml(batch.batchCode || "Lote sem código")}</small></td>
        <td><strong>${escapeHtml(product?.name || "Linha não identificada")}</strong><small>${escapeHtml(batch.productName)}</small></td>
        <td>${Number(batch.milkEquivalentLiters).toLocaleString("pt-BR")} L</td>
        <td>${Number(batch.outputQuantity).toLocaleString("pt-BR")} ${escapeHtml(batch.outputUnit)}</td>
        <td>${costs.milkTransferCost === null ? "Pendente" : escapeHtml(formatCurrency(costs.milkTransferCost))}</td>
        <td>${escapeHtml(formatCurrency(costs.processingCost))}</td>
        <td><strong>${costs.totalCost === null ? "Custo do leite pendente" : escapeHtml(formatCurrency(costs.totalCost))}</strong><small>${costs.unitCost === null ? "—" : `${escapeHtml(formatCurrency(costs.unitCost))} / ${escapeHtml(batch.outputUnit)}`}</small></td>
        <td><div class="table-actions"><button class="table-action" data-action="edit-dairy-batch" data-id="${escapeAttribute(batch.id)}">Editar</button><button class="table-action delete" data-action="delete-dairy-batch" data-id="${escapeAttribute(batch.id)}">Excluir</button></div></td>
      </tr>`;
    }).join("");
  const costRows = summary.costEntries
    .slice()
    .sort((a, b) => b.date.localeCompare(a.date))
    .map((entry) => {
      const center = DAIRY_COST_CENTERS.find((item) => item.id === entry.centerId);
      return `<tr>
        <td>${escapeHtml(formatDate(entry.date))}</td>
        <td><strong>${escapeHtml(center?.code || "")}</strong><small>${escapeHtml(center?.name || "Centro não identificado")}</small></td>
        <td><strong>${escapeHtml(entry.description)}</strong><small>${escapeHtml(entry.category || "Despesa")}</small></td>
        <td><strong>${escapeHtml(formatCurrency(entry.amount))}</strong></td>
        <td><div class="table-actions"><button class="table-action" data-action="edit-dairy-cost" data-id="${escapeAttribute(entry.id)}">Editar</button><button class="table-action delete" data-action="delete-dairy-cost" data-id="${escapeAttribute(entry.id)}">Excluir</button></div></td>
      </tr>`;
    }).join("");
  const centerRows = summary.centerCosts.map((center) => {
    const centerBatches = summary.batches.filter((batch) => batch.productLine === center.id);
    const hasPendingMilkCost = centerBatches.some((batch) => calculateMilkCostPerLiter(
      dairyMonth(batch.date),
      state.dairy.milkTransfers,
      state.dairy.costEntries,
    ) === null);
    const batchMilkCost = centerBatches.reduce((sum, batch) => {
      const costPerLiter = calculateMilkCostPerLiter(
        dairyMonth(batch.date),
        state.dairy.milkTransfers,
        state.dairy.costEntries,
      );
      return sum + (calculateBatchCosts(batch, costPerLiter).milkTransferCost || 0);
    }, 0);
    return `<tr>
      <td><strong>${escapeHtml(center.code)}</strong><small>${escapeHtml(center.group)}</small></td>
      <td>${escapeHtml(center.name)}</td>
      <td>${escapeHtml(formatCurrency(center.expenses))}</td>
      <td>${!centerBatches.length ? "—" : hasPendingMilkCost ? "Pendente" : escapeHtml(formatCurrency(batchMilkCost))}</td>
      <td>${escapeHtml(formatCurrency(center.batchCosts))}</td>
    </tr>`;
  }).join("");
  $("#page-dairy").innerHTML = `
    ${heading("CASE AGRO · CENTRO DE CUSTO", "Laticínio", "Registre a transferência do leite próprio, os custos por centro e os lotes de fabricação.", `<button class="button button-outline" data-action="back-agro">← Voltar ao CASE AGRO</button>`)}
    <div class="dairy-toolbar"><label for="dairy-month">Período</label><input class="field-input" type="month" id="dairy-month" value="${escapeAttribute(selectedMonth)}"></div>
    <div class="dairy-metrics">
      <article><span>LEITE RECEBIDO</span><strong>${summary.litersReceived.toLocaleString("pt-BR")} L</strong></article>
      <article><span>LEITE LIBERADO</span><strong>${summary.litersAccepted.toLocaleString("pt-BR")} L</strong></article>
      <article><span>UTILIZADO EM LOTES</span><strong>${summary.litersConsumed.toLocaleString("pt-BR")} L</strong></article>
      <article><span>SALDO ATÉ O FIM DO MÊS</span><strong>${stockAtMonthEnd.toLocaleString("pt-BR")} L</strong></article>
      <article><span>CUSTO DO LEITE · ${escapeHtml(selectedMonth)}</span><strong>${summary.milkCostPerLiter === null ? "Aguardando custos" : `${escapeHtml(formatCurrency(summary.milkCostPerLiter))} / L`}</strong></article>
    </div>
    <section class="dairy-notice"><strong>Critério de apuração</strong><span>O custo mensal do leite é calculado pelos gastos do centro 1.01 divididos pelos litros liberados no mesmo mês. O valor transferido para os lotes é interno; não deve ser somado novamente como despesa do CASE AGRO. Custos comuns dos centros 2.01 e 3.01 ficam sem rateio automático.</span></section>
    <section class="unit-module-panel dairy-panel">
      <div class="unit-module-heading"><div><span class="unit-module-icon staff-icon">◎</span><div><h2>Colaboradores do Laticínio</h2><p>${state.dairy.collaborators.length} pessoa(s) cadastrada(s) para análises e conferência</p></div></div><button class="button button-primary button-small" data-action="new-dairy-collaborator">＋ Incluir colaborador</button></div>
      <div class="table-wrap"><table class="data-table"><thead><tr><th>Nome</th><th>Função</th><th>Observações</th><th>Ações</th></tr></thead><tbody>${collaboratorRows || `<tr><td colspan="4" class="table-empty">Nenhum colaborador específico do Laticínio cadastrado.</td></tr>`}</tbody></table></div>
    </section>
    <section class="unit-module-panel dairy-panel">
      <div class="unit-module-heading"><div><span class="unit-module-icon">◉</span><div><h2>Centros de custo</h2><p>Custos externos, transferência interna do leite e custos diretos dos lotes apresentados separadamente</p></div></div></div>
      <div class="table-wrap"><table class="data-table"><thead><tr><th>Código</th><th>Centro de custo</th><th>Despesas registradas</th><th>Leite transferido aos lotes</th><th>Custos diretos dos lotes</th></tr></thead><tbody>${centerRows}</tbody></table></div>
    </section>
    <section class="unit-module-panel dairy-panel">
      <div class="unit-module-heading"><div><span class="unit-module-icon">≈</span><div><h2>Recepção e qualidade do leite</h2><p>${summary.transfers.length} registro(s) no período · somente leite liberado pode ser consumido em lotes</p></div></div><button class="button button-primary button-small" data-action="new-dairy-transfer">＋ Registrar recebimento</button></div>
      <div class="table-wrap"><table class="data-table"><thead><tr><th>Data / hora</th><th>Recebido</th><th>Rejeitado</th><th>Liberado</th><th>Situação</th><th>Análises da ficha</th><th>Observações</th><th>Ações</th></tr></thead><tbody>${transferRows || `<tr><td class="table-empty" colspan="8">Nenhum recebimento registrado neste período.</td></tr>`}</tbody></table></div>
    </section>
    <section class="unit-module-panel dairy-panel">
      <div class="unit-module-heading"><div><span class="unit-module-icon">▤</span><div><h2>Lotes de fabricação</h2><p>${summary.batches.length} lote(s) no período · a manteiga usa litros equivalentes de leite para custeio</p></div></div><button class="button button-primary button-small" data-action="new-dairy-batch">＋ Registrar lote</button></div>
      <div class="table-wrap"><table class="data-table"><thead><tr><th>Data / código</th><th>Linha / produto</th><th>Leite equivalente</th><th>Produção</th><th>Transferência do leite</th><th>Processamento</th><th>Custo do lote / unitário</th><th>Ações</th></tr></thead><tbody>${batchRows || `<tr><td class="table-empty" colspan="8">Nenhum lote registrado neste período.</td></tr>`}</tbody></table></div>
    </section>
    <section class="unit-module-panel dairy-panel">
      <div class="unit-module-heading"><div><span class="unit-module-icon staff-icon">↗</span><div><h2>Despesas dos centros</h2><p>${summary.costEntries.length} lançamento(s) no período · custos diretos das linhas são informados nos lotes</p></div></div><button class="button button-primary button-small" data-action="new-dairy-cost">＋ Lançar despesa</button></div>
      <div class="table-wrap"><table class="data-table"><thead><tr><th>Data</th><th>Centro</th><th>Descrição / categoria</th><th>Valor</th><th>Ações</th></tr></thead><tbody>${costRows || `<tr><td class="table-empty" colspan="5">Nenhuma despesa registrada neste período.</td></tr>`}</tbody></table></div>
    </section>
    <p class="dairy-footnote">O custo calculado por lote inclui o leite transferido e os custos diretos informados para aquele lote. Ainda não inclui rateio de custos gerais do laticínio, expedição ou câmara fria. Para manteiga, informe o volume de leite equivalente ao creme utilizado; o critério de coprodutos deve ser validado antes do fechamento contábil.</p>`;
}

function renderPrograms() {
  const cards = state.programs.map((program) => {
    const activities = program.activities.map((activity) => `<li>${escapeHtml(activity)}</li>`).join("");
    const materials = program.materials?.length
      ? `<div class="program-materials"><strong>Materiais descritos na proposta</strong><span>${program.materials.map(escapeHtml).join(" · ")}</span></div>`
      : "";
    return `
      <article class="program-card">
        <div class="program-card-top">
          <span class="program-age">${escapeHtml(program.age)}</span>
          ${sitePill(program.site)}
        </div>
        <h2>${escapeHtml(program.stage)}</h2>
        <h3>${escapeHtml(program.name)}</h3>
        <p class="program-objective">${escapeHtml(program.objective)}</p>
        <p class="program-intro">${escapeHtml(program.introduction)}</p>
        <details class="program-details">
          <summary>Ver atividades e programação de 4 horas</summary>
          <ol>${activities}</ol>
          <div class="program-schedule-list">${program.schedule.map((block) => `<div><span>${escapeHtml(block.label)}</span><strong>${Number(block.minutes)} min</strong></div>`).join("")}</div>
          <small class="program-source-note">A proposta informa a duração total; exceto a trilha longa (~40 min), a distribuição de minutos é uma sugestão editável para validação da Diretoria.</small>
          ${materials}
        </details>
        <div class="program-actions">
          <button class="button button-outline button-small" data-action="edit-program-schedule" data-id="${escapeAttribute(program.id)}">Editar agenda</button>
          <button class="button button-primary button-small" data-action="plan-program" data-id="${escapeAttribute(program.id)}">＋ Planejar visita</button>
        </div>
      </article>`;
  }).join("");
  $("#page-programs").innerHTML = `
    ${heading("PROPOSTA PEDAGÓGICA · ROTEIROS CADASTRADOS", "Roteiros por faixa etária", "Os percursos, os locais, a equipe indicada e os materiais vêm da proposta pedagógica; os horários por atividade são editáveis.", `<button class="button button-outline" data-action="print"><span>▤</span> Imprimir roteiros</button>`)}
    <div class="alert-banner"><span class="alert-symbol">◷</span><div><strong>4 horas por grupo.</strong> A proposta informa a duração total e aproximadamente 40 minutos para a trilha longa, mas não define horários para cada atividade. Os tempos detalhados abaixo são uma sugestão de planejamento. Ajuste cada agenda e confirme os turnos com a Diretoria antes de comunicar as escolas.</div></div>
    <div class="program-source"><strong>Equipe indicada na proposta:</strong> Cezar, Iasmin, Isabela, Larissa e Matheus. <strong>Endereço, escola, preços e capacidade dos veículos</strong> não estão especificados; cadastre-os quando forem confirmados.</div>
    <div class="program-grid">${cards}</div>`;
}

function formatMonth(month) {
  return new Intl.DateTimeFormat("pt-BR", { month: "long", year: "numeric" }).format(month);
}

function renderAgenda() {
  const year = calendarMonth.getFullYear();
  const month = calendarMonth.getMonth();
  const firstDay = new Date(year, month, 1);
  const mondayOffset = (firstDay.getDay() + 6) % 7;
  const start = new Date(year, month, 1 - mondayOffset);
  const items = [];
  for (let index = 0; index < 42; index++) {
    const day = new Date(start);
    day.setDate(start.getDate() + index);
    const key = dateKey(day);
    const dayVisits = state.visits.filter((visit) => visit.date === key && visit.status !== "cancelada");
    const classes = ["calendar-day"];
    if (day.getMonth() !== month) classes.push("outside");
    if (key === todayKey()) classes.push("today");
    items.push(`
      <div class="${classes.join(" ")}">
        <span class="calendar-day-number">${day.getDate()}</span>
        ${dayVisits.slice(0, 2).map((visit) => `<button class="calendar-event${visit.site === "Case Ilha Verde" ? " island-event" : ""}" data-action="edit-visit" data-id="${escapeAttribute(visit.id)}" title="${escapeAttribute(visit.schoolName || getSchoolName(visit))} ${escapeAttribute(visit.startTime)}">${escapeHtml(visit.startTime)} · ${escapeHtml(visit.schoolName || getSchoolName(visit))}</button>`).join("")}
        ${dayVisits.length > 2 ? `<span class="calendar-event">+${dayVisits.length - 2} visitações</span>` : ""}
      </div>`);
  }
  const monthVisits = state.visits
    .filter((visit) => monthKey(parseDate(visit.date) || new Date(0)) === monthKey(calendarMonth) && visit.status !== "cancelada")
    .sort((a, b) => `${a.date} ${a.startTime}`.localeCompare(`${b.date} ${b.startTime}`));
  const list = monthVisits.length
    ? monthVisits.map((visit) => `<div class="calendar-day-list"><time>${escapeHtml(formatDate(visit.date, { day: "numeric", month: "short" }))}<br>${escapeHtml(visit.startTime)}</time><div><strong>${escapeHtml(visit.schoolName || getSchoolName(visit))} · ${Number(visit.students)} alunos</strong><small>${escapeHtml(visit.title || "Visitação pedagógica")} · ${escapeHtml(visit.site)} · ${statusLabel(visit.status)}</small></div><button class="table-action" data-action="edit-visit" data-id="${escapeAttribute(visit.id)}">Abrir</button></div>`).join("")
    : emptyState("▦", "Este mês está disponível", "Cadastre uma visitação para preencher a agenda.", "new-visit");

  $("#page-agenda").innerHTML = `
    ${heading("CALENDÁRIO DE VISITAÇÃO", "Agenda pedagógica", "Acompanhe datas, horários e grupos que visitarão o Case Viver e o Case Ilha Verde.", pageActions({ add: "new-visit", report: true }))}
    <div class="calendar-header">
      <strong>${escapeHtml(formatMonth(calendarMonth))}</strong>
      <div class="calendar-controls"><button class="icon-button" data-action="calendar-prev" aria-label="Mês anterior">‹</button><button class="button button-outline button-small" data-action="calendar-today">Hoje</button><button class="icon-button" data-action="calendar-next" aria-label="Próximo mês">›</button></div>
    </div>
    <div class="calendar-grid" aria-label="Calendário do mês">
      ${["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"].map((day) => `<div class="calendar-weekday">${day}</div>`).join("")}
      ${items.join("")}
    </div>
    <section class="section-card" style="margin-top:15px"><h2>Visitas programadas no mês</h2><p>Abra uma visita para revisar seus dados ou imprimir a agenda individual.</p></section>
    <div class="calendar-list">${list}</div>`;
}

function statusLabel(status) {
  return { planejada: "Planejada", confirmada: "Confirmada", concluída: "Concluída", cancelada: "Cancelada" }[status] ?? status ?? "Sem situação";
}

function renderVisits() {
  const query = ($("#visits-search")?.value || "").trim().toLocaleLowerCase("pt-BR");
  const filter = $("#visits-status")?.value || "todas";
  const visits = [...state.visits]
    .filter((visit) => (filter === "todas" || visit.status === filter))
    .filter((visit) => !query || `${visit.schoolName} ${getSchoolName(visit)} ${visit.title} ${visit.site} ${visit.date}`.toLocaleLowerCase("pt-BR").includes(query))
    .sort((a, b) => `${a.date} ${a.startTime}`.localeCompare(`${b.date} ${b.startTime}`));
  const rows = visits.map((visit) => {
    const staffNames = (visit.staffAssignments ?? []).map((assignment) => getStaffName(assignment.staffId)).join(", ");
    const school = state.schools.find((entry) => entry.id === visit.schoolId);
    const route = school?.address ? directionsUrl(school.address, getSiteAddress(visit.site) || visit.site) : "";
    return `<tr>
      <td><span class="cell-primary">${escapeHtml(formatDate(visit.date, { day: "numeric", month: "short", year: "numeric" }))}</span><span class="cell-secondary">${escapeHtml(visit.startTime)}–${escapeHtml(addMinutes(visit.startTime, 240))}</span></td>
      <td><span class="cell-primary">${escapeHtml(visit.schoolName || getSchoolName(visit))}</span><span class="cell-secondary">${escapeHtml(visit.title || "Visitação pedagógica")}</span></td>
      <td>${sitePill(visit.site)}</td>
      <td><span class="cell-primary">${Number(visit.students)} alunos</span><span class="cell-secondary">${staffNames ? escapeHtml(staffNames) : "Equipe não atribuída"}</span></td>
      <td>${statusPill(visit.status)}</td>
      <td><div class="table-actions">${route ? `<a class="table-action link-map" href="${escapeAttribute(route)}" target="_blank" rel="noopener noreferrer">Mapa</a>` : ""}<button class="table-action" data-action="visit-report" data-id="${escapeAttribute(visit.id)}">Agenda</button><button class="table-action" data-action="edit-visit" data-id="${escapeAttribute(visit.id)}">Editar</button><button class="table-action delete" data-action="delete-visit" data-id="${escapeAttribute(visit.id)}">Excluir</button></div></td>
    </tr>`;
  }).join("");
  $("#page-visits").innerHTML = `
    ${heading("PROGRAMAÇÃO ESCOLAR", "Visitações", "Cadastre, edite e acompanhe os grupos com agenda de quatro horas.", pageActions({ add: "new-visit", report: true }))}
    <div class="alert-banner"><span class="alert-symbol">◉</span><div><strong>Limite recomendado: 40 alunos por visita.</strong> A atividade simultânea divide a turma em dois grupos equilibrados e alterna a passagem pelo Case Viver e pelo Case Ilha Verde.</div></div>
    <div class="toolbar"><div class="toolbar-group"><div class="search-field"><span>⌕</span><input class="field-input" type="search" id="visits-search" placeholder="Buscar escola ou roteiro" value="${escapeAttribute($("#visits-search")?.value || "")}"></div><select class="field-select filter-select" id="visits-status" aria-label="Filtrar por situação"><option value="todas">Todas as situações</option>${["planejada", "confirmada", "concluída", "cancelada"].map((status) => `<option value="${status}" ${filter === status ? "selected" : ""}>${statusLabel(status)}</option>`).join("")}</select></div><span class="metric-caption">${visits.length} registro${visits.length === 1 ? "" : "s"}</span></div>
    <div class="table-wrap"><table class="data-table"><thead><tr><th>Data / horário</th><th>Escola / grupo</th><th>Local</th><th>Participantes / equipe</th><th>Situação</th><th>Ações</th></tr></thead><tbody>${rows || `<tr><td class="table-empty" colspan="6">${query || filter !== "todas" ? "Não há visitações para esses filtros." : "Nenhuma visitação cadastrada. Adicione a primeira para começar."}</td></tr>`}</tbody></table></div>`;
}

function renderMaintenance() {
  const query = ($("#maintenance-search")?.value || "").trim().toLocaleLowerCase("pt-BR");
  const filter = $("#maintenance-status")?.value || "todas";
  const tasks = [...state.maintenance]
    .filter((task) => filter === "todas" || task.status === filter)
    .filter((task) => !query || `${task.title} ${task.site} ${task.space} ${task.assignee}`.toLocaleLowerCase("pt-BR").includes(query))
    .sort((a, b) => (a.dueDate || "9999").localeCompare(b.dueDate || "9999"));
  const rows = tasks.map((task) => `
    <tr>
      <td><span class="cell-primary">${escapeHtml(task.title)}</span><span class="cell-secondary">${escapeHtml(task.notes || "Sem detalhes complementares")}</span></td>
      <td>${sitePill(task.site)}</td>
      <td><span class="cell-primary">${escapeHtml(task.space || "Local geral")}</span></td>
      <td>${task.dueDate ? `<span class="cell-primary">${escapeHtml(formatDate(task.dueDate, { day: "numeric", month: "short", year: "numeric" }))}</span>` : `<span class="cell-secondary">Prazo a definir</span>`}</td>
      <td>${statusPill(task.status)}</td>
      <td><div class="table-actions">${task.assignee ? `<span class="cell-secondary">${escapeHtml(task.assignee)}</span>` : ""}<button class="table-action" data-action="edit-maintenance" data-id="${escapeAttribute(task.id)}">Editar</button>${task.status !== "concluída" ? `<button class="table-action" data-action="complete-maintenance" data-id="${escapeAttribute(task.id)}">Concluir</button>` : ""}<button class="table-action delete" data-action="delete-maintenance" data-id="${escapeAttribute(task.id)}">Excluir</button></div></td>
    </tr>`).join("");
  const openCount = state.maintenance.filter((task) => task.status !== "concluída").length;
  $("#page-maintenance").innerHTML = `
    ${heading("PREPARAÇÃO DOS AMBIENTES", "Manutenção e demandas", "Agende com antecedência os cuidados necessários para receber cada grupo.", pageActions({ add: "new-maintenance", report: true }))}
    <div class="metrics-grid">${metricCard("DEMANDAS EM ABERTO", openCount, "a programar, pendentes ou em andamento", "⌁")}${CASE_UNITS.slice(0, 4).map((unit) => metricCard(unit.name.toUpperCase(), state.maintenance.filter((task) => task.site === unit.name && task.status !== "concluída").length, "demandas a acompanhar", unit.icon)).join("")}</div>
    <div class="toolbar"><div class="toolbar-group"><div class="search-field"><span>⌕</span><input class="field-input" type="search" id="maintenance-search" placeholder="Buscar demanda ou espaço" value="${escapeAttribute($("#maintenance-search")?.value || "")}"></div><select class="field-select filter-select" id="maintenance-status" aria-label="Filtrar por situação"><option value="todas">Todas as situações</option>${["pendente", "em andamento", "concluída"].map((status) => `<option value="${status}" ${filter === status ? "selected" : ""}>${statusLabel(status)}</option>`).join("")}</select></div><span class="metric-caption">${tasks.length} demanda${tasks.length === 1 ? "" : "s"}</span></div>
    <div class="table-wrap"><table class="data-table"><thead><tr><th>Demanda</th><th>Local</th><th>Espaço</th><th>Prazo</th><th>Situação</th><th>Responsável / ações</th></tr></thead><tbody>${rows || `<tr><td class="table-empty" colspan="6">${query || filter !== "todas" ? "Não há demandas para esses filtros." : "Nenhuma demanda cadastrada. Use “Adicionar” para lançar manutenção antecipada."}</td></tr>`}</tbody></table></div>`;
}

function renderLibrary() {
  const tab = state.settings.libraryTab in LIBRARY_TABS ? state.settings.libraryTab : "schools";
  const config = LIBRARY_TABS[tab];
  const query = libraryQuery.trim().toLocaleLowerCase("pt-BR");
  const records = state[tab].filter((record) => `${record.name} ${record.notes || ""} ${record.site || ""} ${record.role || ""} ${record.condition || ""} ${record.address || ""} ${record.size || ""}`.toLocaleLowerCase("pt-BR").includes(query));
  const rows = records.map((record) => libraryRow(tab, record)).join("");
  const staffWeekly = tab === "staff" ? renderStaffWeekly() : "";
  const vehicleOperations = tab === "vehicles" ? renderVehicleOperations() : "";
  const uniformMovements = tab === "uniforms" ? renderUniformMovements() : "";
  $("#page-library").innerHTML = `
    ${heading("CADASTROS DA OPERAÇÃO", "Bibliotecas de apoio", "Mantenha atualizadas as escolas, os espaços, os equipamentos, os veículos e os colaboradores.", `<button class="button button-outline" data-action="print"><span>▤</span> Imprimir lista</button>`)}
    <div class="alert-banner"><span class="alert-symbol">i</span><div>A biblioteca inicial traz as referências da proposta e exemplos informados pelo administrador. <strong>Confira localizações e quantidades com a equipe antes de usar no planejamento da visita.</strong> Você pode incluir, editar e excluir registros e espaços sem limite.</div></div>
    <div class="library-tabs" role="tablist" aria-label="Bibliotecas">
      ${Object.entries(LIBRARY_TABS).map(([key, item]) => `<button class="library-tab ${tab === key ? "active" : ""}" role="tab" aria-selected="${tab === key}" data-action="library-tab" data-tab="${key}">${escapeHtml(item.title)} <span>(${state[key].length})</span></button>`).join("")}
    </div>
    <div class="library-toolbar"><div><strong>${escapeHtml(config.title)}</strong><br><small>${records.length} cadastro${records.length === 1 ? "" : "s"}${query ? " encontrados" : ""}</small></div><div class="toolbar-group"><div class="search-field"><span>⌕</span><input class="field-input" type="search" id="library-search" placeholder="Buscar nesta biblioteca" value="${escapeAttribute(libraryQuery)}"></div><button class="button button-primary button-small" data-action="new-${config.action}">＋ ${escapeHtml(config.add)}</button></div></div>
    <div class="table-wrap"><table class="data-table"><thead><tr>${config.columns.map((column) => `<th>${escapeHtml(column)}</th>`).join("")}</tr></thead><tbody>${rows || `<tr><td class="table-empty" colspan="${config.columns.length}">${query ? "Nenhum cadastro corresponde à busca." : `Nenhum registro em “${escapeHtml(config.title)}”. Use o botão acima para adicionar.`}</td></tr>`}</tbody></table></div>
    ${staffWeekly}
    ${vehicleOperations}
    ${uniformMovements}
    <datalist id="school-suggestions">${state.schools.map((school) => `<option value="${escapeAttribute(school.name)}">`).join("")}</datalist>`;
}

function renderStaffWeekly() {
  const defaultRange = currentWeekRange();
  const from = state.settings.staffWeekFrom || defaultRange.from;
  const to = state.settings.staffWeekTo || defaultRange.to;
  const entries = state.staffSchedules
    .filter((entry) => entry.date >= from && entry.date <= to)
    .sort((a, b) => a.date.localeCompare(b.date) || a.staffName.localeCompare(b.staffName, "pt-BR"));
  const rows = entries.map((entry) => `
    <tr>
      <td>${escapeHtml(entry.date)}</td>
      <td><span class="cell-primary">${escapeHtml(entry.staffName)}</span></td>
      <td>${escapeHtml(staffShiftLabel(entry.shift))}</td>
      <td>${escapeHtml(formatCurrency(entry.value))}</td>
      <td>${escapeHtml(entry.signature || "—")}</td>
      <td><div class="table-actions"><button class="table-action" data-action="edit-staff-schedule" data-id="${escapeAttribute(entry.id)}">Editar</button><button class="table-action delete" data-action="delete-staff-schedule" data-id="${escapeAttribute(entry.id)}">Excluir</button></div></td>
    </tr>`).join("");
  const total = staffScheduleTotal(state.staffSchedules, from, to);
  const totalsByPerson = staffScheduleTotalsByPerson(state.staffSchedules, from, to);
  const paymentRows = totalsByPerson.map((person) => `
    <tr>
      <td><span class="cell-primary">${escapeHtml(person.staffName)}</span></td>
      <td>${person.days} dia(s)</td>
      <td>${escapeHtml(formatCurrency(person.value))}</td>
    </tr>`).join("");
  const closedWeek = (state.closedStaffWeeks || []).find((week) => week.from === from && week.to === to);
  return `
    <section class="unit-module-panel staff-weekly-panel">
      <div class="unit-module-heading">
        <div><span class="unit-module-icon staff-icon">R$</span><div><h2>Custeio semanal da equipe</h2><p>${entries.length} lançamento(s) no período selecionado</p></div></div>
        <button class="button button-primary button-small" data-action="new-staff-schedule" ${state.staff.length ? "" : "disabled"}>＋ Lançar dia e colaborador</button>
      </div>
      <div class="toolbar-group staff-week-range">
        <label class="form-group"><span>Segunda-feira</span><input class="field-input" type="date" id="staff-week-from" value="${escapeAttribute(from)}"></label>
        <label class="form-group"><span>Sexta-feira</span><input class="field-input" type="date" id="staff-week-to" value="${escapeAttribute(to)}" readonly></label>
        <button class="button button-outline button-small" data-action="apply-staff-week">Aplicar semana</button>
        <button class="button button-primary button-small" data-action="close-staff-week" ${closedWeek ? "disabled" : ""}>${closedWeek ? "Semana fechada" : "Fechar semana"}</button>
        ${closedWeek ? `<button class="button button-outline button-small" data-action="print-staff-payment">Imprimir fechamento</button>` : ""}
        <strong class="staff-week-total">Total da semana: ${escapeHtml(formatCurrency(total))}</strong>
      </div>
      <p class="metric-caption">${closedWeek ? "Semana fechada para pagamento." : "Semana de trabalho: segunda a sexta. Cadastre cada colaborador separadamente em cada dia."} O valor é preenchido automaticamente conforme a função e o turno.</p>
      <div class="table-wrap"><table class="data-table"><thead><tr><th>Dia</th><th>Colaborador</th><th>Turno</th><th>Valor (R$)</th><th>Assinatura</th><th>Ações</th></tr></thead><tbody>${rows || `<tr><td class="table-empty" colspan="6">${state.staff.length ? "Nenhum lançamento para este período." : "Cadastre colaboradores antes de lançar os dias trabalhados."}</td></tr>`}</tbody></table></div>
      <div class="staff-payment-summary">
        <h3>Fechamento para pagamento</h3>
        <div class="table-wrap"><table class="data-table"><thead><tr><th>Colaborador</th><th>Comparecimentos</th><th>Total a pagar</th></tr></thead><tbody>${paymentRows || `<tr><td class="table-empty" colspan="3">Nenhum valor lançado nesta semana.</td></tr>`}</tbody></table></div>
      </div>
    </section>`;
}

function renderVehicleOperations() {
  const parameters = state.settings.vehicleOperatingCosts;
  const operation = calculateVehicleOperatingCosts(state.visits, state.schools, state.vehicles, parameters);
  const number = (value) => new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 2 }).format(value);
  const rows = operation.lines.map((line) => `
    <tr>
      <td>${escapeHtml(formatDate(line.date))}</td>
      <td><span class="cell-primary">${escapeHtml(line.schoolName)}</span><span class="cell-secondary">${escapeHtml(line.groupName)}</span></td>
      <td><span class="cell-secondary">${escapeHtml(line.source)}</span></td>
      <td>${escapeHtml(line.vehicleNames)}</td>
      <td>${line.students}</td>
      <td>${line.hasDistance ? `${number(line.oneWayDistance)} km` : "A informar"}</td>
      <td>${line.hasDistance ? `${number(line.kilometers)} km` : "—"}</td>
      <td>${line.hasDistance ? `${number(line.fuelLiters)} L` : "—"}</td>
      <td>${line.hasDistance ? escapeHtml(formatCurrency(line.fuelCost)) : "—"}</td>
      <td>${line.hasDistance ? escapeHtml(formatCurrency(line.maintenanceCost)) : "—"}</td>
      <td>${line.hasDistance ? escapeHtml(formatCurrency(line.totalCost)) : `<span class="cost-zero">Distância pendente</span>`}</td>
      <td>${line.hasDistance ? escapeHtml(formatCurrency(line.costPerStudent)) : "—"}</td>
    </tr>`).join("");
  const schoolRows = operation.bySchool.map((school) => `
    <tr>
      <td>${escapeHtml(school.schoolName)}</td>
      <td>${school.trips}</td>
      <td>${school.students}</td>
      <td>${number(school.kilometers)} km</td>
      <td>${escapeHtml(formatCurrency(school.totalCost))}</td>
      <td>${escapeHtml(formatCurrency(school.costPerStudent))}</td>
    </tr>`).join("");
  const formatField = (id, label, value, step = "0.01") => `
    <label class="form-group">
      <span>${label}</span>
      <input class="field-input" type="number" id="${id}" min="0" step="${step}" value="${escapeAttribute(value)}">
    </label>`;
  return `
    <section class="unit-module-panel vehicle-operations-panel">
      <div class="unit-module-heading">
        <div><span class="unit-module-icon staff-icon">R$</span><div><h2>Custo operacional dos veículos</h2><p>Estimativa das visitas concluídas com veículo designado</p></div></div>
      </div>
      <div class="vehicle-cost-fields">
        ${formatField("vehicle-cost-diesel", "Diesel S10 (R$/L)", parameters.dieselPricePerLiter)}
        ${formatField("vehicle-cost-efficiency", "Consumo médio (km/L)", parameters.kilometersPerLiter, "0.1")}
        ${formatField("vehicle-cost-tires", "Pneus e recapagem (R$/km)", parameters.tireCostPerKm)}
        ${formatField("vehicle-cost-oil", "Óleo e filtros (R$/km)", parameters.oilAndFiltersCostPerKm)}
        ${formatField("vehicle-cost-mechanics", "Manutenção mecânica (R$/km)", parameters.mechanicalMaintenanceCostPerKm)}
      </div>
      <div class="vehicle-cost-actions">
        <span class="metric-caption">Custo calculado: ${escapeHtml(formatCurrency(operation.costPerKm))} por km</span>
        <button class="button button-outline button-small" data-action="save-vehicle-operating-costs">Salvar parâmetros</button>
      </div>
      <p class="unit-module-note">O detalhamento inclui 18 turnos importados da planilha de novembro/2026 e visitas concluídas cadastradas no sistema. Cada turno da planilha considera ida e volta; o veículo específico não foi identificado no arquivo. Se cadastrar novamente um turno da planilha como visita concluída, ele será contado duas vezes. O custo do motorista não está incluído.</p>
      ${operation.missingDistance ? `<p class="form-note-box vehicle-cost-warning">${operation.missingDistance} visita(s) concluída(s) não entraram nos totais porque falta cadastrar a distância da escola.</p>` : ""}
      <div class="vehicle-cost-summary">
        <span class="report-stat"><strong>${operation.trips}</strong>Viagens</span>
        <span class="report-stat"><strong>${number(operation.totalKm)} km</strong>Distância total</span>
        <span class="report-stat"><strong>${number(operation.fuelLiters)} L</strong>Diesel estimado</span>
        <span class="report-stat"><strong>${escapeHtml(formatCurrency(operation.fuelCost))}</strong>Combustível</span>
        <span class="report-stat"><strong>${escapeHtml(formatCurrency(operation.maintenanceCost))}</strong>Pneus e manutenção</span>
        <span class="report-stat"><strong>${escapeHtml(formatCurrency(operation.costPerStudent))}</strong>Média por aluno</span>
        <span class="report-stat report-stat-total"><strong>${escapeHtml(formatCurrency(operation.totalCost))}</strong>Custo total</span>
      </div>
      <div class="section-card vehicle-cost-section"><h3>Detalhamento por viagem</h3></div>
      <div class="table-wrap"><table class="data-table"><thead><tr><th>Data</th><th>Escola / turma</th><th>Origem</th><th>Veículo(s)</th><th>Alunos</th><th>Distância ida</th><th>Km rodados</th><th>Diesel</th><th>Combustível</th><th>Pneus / mecânica</th><th>Total da viagem</th><th>Custo / aluno</th></tr></thead><tbody>${rows || `<tr><td class="table-empty" colspan="12">Nenhum turno informado.</td></tr>`}</tbody></table></div>
      <div class="section-card vehicle-cost-section"><h3>Resumo por escola</h3></div>
      <div class="table-wrap"><table class="data-table"><thead><tr><th>Escola</th><th>Viagens</th><th>Alunos</th><th>Km rodados</th><th>Custo total</th><th>Custo / aluno</th></tr></thead><tbody>${schoolRows || `<tr><td class="table-empty" colspan="6">Não há viagens com distância cadastrada para resumir.</td></tr>`}</tbody></table></div>
    </section>`;
}

function staffShiftLabel(shift) {
  if (shift === "integral") return "07:00 às 17:00 · Integral";
  if (shift === "meio-turno-manha") return "07:00 às 12:00 · 1/2 turno da manhã";
  if (shift === "meio-turno") return "13:00 às 17:00 · 1/2 turno da tarde";
  return "A definir";
}

function renderUniformMovements() {
  const entries = [...(state.uniformTransactions || [])].sort((a, b) => b.date.localeCompare(a.date));
  const rows = entries.map((entry) => {
    const uniform = state.uniforms.find((item) => item.id === entry.uniformId);
    const label = uniform ? `${uniform.name} · ${uniform.size}` : "Uniforme removido";
    return `<tr>
      <td>${escapeHtml(formatDate(entry.date))}</td>
      <td><span class="cell-primary">${escapeHtml(label)}</span></td>
      <td>${entry.kind === "entrada" ? "Entrada" : "Saída"}</td>
      <td>${Number(entry.quantity || 0)} unidade(s)</td>
      <td>${escapeHtml(entry.person || "—")}</td>
      <td>${escapeHtml(entry.notes || "—")}</td>
      <td><div class="table-actions"><button class="table-action delete" data-action="delete-uniform-movement" data-id="${escapeAttribute(entry.id)}">Excluir</button></div></td>
    </tr>`;
  }).join("");
  return `
    <section class="unit-module-panel">
      <div class="unit-module-heading">
        <div><span class="unit-module-icon staff-icon">U</span><div><h2>Controle e lançamentos de uniformes</h2><p>Entradas somam ao estoque e saídas registram entregas aos colaboradores.</p></div></div>
        <button class="button button-primary button-small" data-action="new-uniform-movement" ${state.uniforms.length ? "" : "disabled"}>＋ Novo lançamento</button>
      </div>
      <div class="table-wrap"><table class="data-table"><thead><tr><th>Data</th><th>Peça / tamanho</th><th>Tipo</th><th>Quantidade</th><th>Colaborador / pessoa</th><th>Observações</th><th>Ações</th></tr></thead><tbody>${rows || `<tr><td class="table-empty" colspan="7">${state.uniforms.length ? "Nenhum lançamento registrado." : "Cadastre primeiro uma peça e tamanho na biblioteca."}</td></tr>`}</tbody></table></div>
    </section>`;
}

function libraryRow(tab, record) {
  const actions = (action) => `<div class="table-actions"><button class="table-action" data-action="edit-${action}" data-id="${escapeAttribute(record.id)}">Editar</button><button class="table-action delete" data-action="delete-library" data-tab="${escapeAttribute(tab)}" data-id="${escapeAttribute(record.id)}">Excluir</button></div>`;
  if (tab === "schools") {
    const maps = record.address ? `<a class="link-map" href="${escapeAttribute(directionsUrl(record.address, getSiteAddress("Case Viver") || "Case Viver, Viamão, RS"))}" target="_blank" rel="noopener noreferrer">Abrir mapa →</a>` : `<span class="cell-secondary">Adicione o endereço para abrir a rota</span>`;
    return `<tr><td><span class="cell-primary">${escapeHtml(record.name)}</span><span class="cell-secondary">${escapeHtml(record.address || "Endereço não informado")}</span></td><td>${record.distanceViver ? `${escapeHtml(record.distanceViver)} km` : "A informar"}<span class="cell-secondary">até Case Viver</span></td><td>${maps}</td><td>${record.phone ? escapeHtml(record.phone) : "—"}</td><td>${actions("school")}</td></tr>`;
  }
  if (tab === "spaces") {
    return `<tr><td><span class="cell-primary">${escapeHtml(record.name)}</span></td><td>${sitePill(record.site)}</td><td>${escapeHtml(record.notes || "—")}</td><td>${actions("space")}</td></tr>`;
  }
  if (tab === "equipment") {
    return `<tr><td><span class="cell-primary">${escapeHtml(record.name)}</span><span class="cell-secondary">${escapeHtml(record.notes || "Equipamento da biblioteca")}</span></td><td>${sitePill(record.site)}</td><td><span class="cell-primary">${record.quantity === null || record.quantity === "" || record.quantity === undefined ? "A informar" : Number(record.quantity)}</span></td><td>${escapeHtml(record.condition || "A conferir")}</td><td>${actions("equipment")}</td></tr>`;
  }
  if (tab === "vehicles") {
    return `<tr><td><span class="cell-primary">${escapeHtml(record.name)}</span><span class="cell-secondary">${escapeHtml(record.notes || "Veículo cadastrado")}</span></td><td>${sitePill(record.site || "Case Viver")}</td><td>${Number(record.capacity || 0)} assentos</td><td>${Number(record.quantity || 1)} veículo(s)</td><td>${actions("vehicle")}</td></tr>`;
  }
  if (tab === "uniforms") {
    return `<tr><td><span class="cell-primary">${escapeHtml(record.name)}</span></td><td>${sitePill(record.site || COMPLEX_SCOPE)}</td><td><strong>${escapeHtml(record.size)}</strong></td><td>${Number(record.quantity || 0)} unidade(s)</td><td>${record.unitCost === "" || record.unitCost === null || record.unitCost === undefined ? "—" : escapeHtml(formatCurrency(record.unitCost))}</td><td>${escapeHtml(record.notes || "—")}</td><td>${actions("uniform")}</td></tr>`;
  }
  return `<tr><td><span class="cell-primary">${escapeHtml(record.name)}</span></td><td>${escapeHtml(record.role || "Atuação a definir")}</td><td>${escapeHtml(record.phone || "—")}</td><td>${actions("staff")}</td></tr>`;
}

function renderFinance() {
  const estimate = estimateVisitCosts(state.visits, state.financeItems);
  const average = estimate.children ? estimate.total / estimate.children : 0;
  const maxCost = Math.max(...state.financeItems.map((item) => Number(item.quantity ?? item.perStudent ?? 0) * Number(item.unitCost || 0)), 0);
  const fiscalNotes = state.fiscalNotes ?? [];
  const visibleFinanceItems = state.financeItems.filter((item) => {
    if (financeCategoryFilter === "cleaning") return item.category === "Limpeza e higiene";
    if (financeCategoryFilter === "production") return item.category !== "Limpeza e higiene";
    return true;
  });
  const visibleFinanceTotal = visibleFinanceItems.reduce((sum, item) => sum + Number(item.quantity ?? item.perStudent ?? 0) * Number(item.unitCost || 0), 0);
  const items = visibleFinanceItems.map((item) => {
    const quantity = Number(item.quantity ?? item.perStudent ?? 0);
    const subtotal = quantity * Number(item.unitCost || 0);
    return `
    <tr>
      <td>${escapeHtml(item.date ? formatDate(item.date) : "")}</td>
      <td>${escapeHtml(item.category || "Alimentação")}</td>
      <td><span class="cell-primary">${escapeHtml(item.description || item.name)}</span><span class="cell-secondary">${escapeHtml([item.designation, item.site || COMPLEX_SCOPE].filter(Boolean).join(" · "))}</span></td>
      <td>${quantity} ${escapeHtml(item.unit || "unidade")}</td>
      <td>${Number(item.unitCost) > 0 ? formatCurrency(item.unitCost) : `<span class="cost-zero">Defina o preço</span>`}</td>
      <td><div class="table-actions"><span class="cell-primary">${formatCurrency(subtotal)}</span><button class="table-action" data-action="edit-finance-item" data-id="${escapeAttribute(item.id)}">Editar</button><button class="table-action delete" data-action="delete-library" data-tab="financeItems" data-id="${escapeAttribute(item.id)}">Excluir</button></div><div class="cost-progress" title="${maxCost ? Math.round((subtotal / maxCost) * 100) : 0}% do maior lançamento"><span style="width:${maxCost ? Math.round((subtotal / maxCost) * 100) : 0}%"></span></div></td>
    </tr>`;
  }).join("");
  const totalReleased = state.financeItems.reduce((sum, item) => sum + Number(item.quantity ?? item.perStudent ?? 0) * Number(item.unitCost || 0), 0);
  const cleaningHygieneTotal = state.financeItems
    .filter((item) => item.category === "Limpeza e higiene")
    .reduce((sum, item) => sum + Number(item.quantity ?? item.perStudent ?? 0) * Number(item.unitCost || 0), 0);
  const productionTotal = totalReleased - cleaningHygieneTotal;
  const fiscalNoteRows = fiscalNotes.map((note) => {
    const linkedItem = state.financeItems.find((item) => item.id === note.financeItemId);
    const linkedDescription = linkedItem?.description || linkedItem?.name || note.financeDescription || (note.financeItemId ? "Lançamento removido" : "Sem vínculo");
    return `<tr>
      <td>${escapeHtml(note.date ? formatDate(note.date) : "")}</td>
      <td><span class="cell-primary">${escapeHtml(note.supplier)}</span></td>
      <td>${escapeHtml(note.invoiceNumber)}</td>
      <td>${escapeHtml(linkedDescription)}</td>
      <td><strong>${escapeHtml(formatCurrency(note.amount))}</strong></td>
      <td><div class="table-actions"><button class="table-action" data-action="open-fiscal-note" data-id="${escapeAttribute(note.id)}">Abrir PDF</button><button class="table-action" data-action="edit-fiscal-note" data-id="${escapeAttribute(note.id)}">Editar</button><button class="table-action delete" data-action="delete-fiscal-note" data-id="${escapeAttribute(note.id)}">Excluir</button></div></td>
    </tr>`;
  }).join("");
  const fiscalNotesTotal = fiscalNotes.reduce((sum, note) => sum + Number(note.amount || 0), 0);
  const utilityEstimates = state.utilityEstimates ?? [];
  const utilityEstimateCards = utilityEstimates.map((entry) => {
    const summary = summarizeUtilityCosts(entry);
    const numberFormat = new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const rows = summary.rows.map((row) => `
      <tr>
        <td>${escapeHtml(row.label)}</td>
        <td>${numberFormat.format(row.consumption)} ${escapeHtml(row.unit || "")}</td>
        <td>${escapeHtml(formatCurrency(row.cost))}</td>
      </tr>`).join("");
    return `<article class="section-card">
      <div class="library-toolbar">
        <div><h3>${escapeHtml(entry.site)} · ${escapeHtml(entry.period)}</h3><small>${Number(entry.students).toLocaleString("pt-BR")} aluno(s)${entry.turns ? ` · ${Number(entry.turns)} turnos` : ""}</small></div>
        <div class="table-actions"><button class="table-action" data-action="edit-utility-estimate" data-id="${escapeAttribute(entry.id)}">Editar</button><button class="table-action delete" data-action="delete-utility-estimate" data-id="${escapeAttribute(entry.id)}">Excluir</button></div>
      </div>
      <div class="table-wrap"><table class="data-table"><thead><tr><th>Utilidade / insumo</th><th>Consumo máximo estimado</th><th>Valor máximo estimado (R$)</th></tr></thead><tbody>
        ${rows}
        <tr><th colspan="2">TOTAL GERAL (ENERGIA + ÁGUA + ESGOTO)</th><th>${escapeHtml(formatCurrency(summary.total))}</th></tr>
        <tr><th colspan="2">CUSTO MÉDIO POR ALUNO (${Number(entry.students).toLocaleString("pt-BR")} alunos)</th><th>${escapeHtml(formatCurrency(summary.perStudent))}</th></tr>
      </tbody></table></div>
      ${entry.method ? `<p class="metric-caption">${escapeHtml(entry.method)}</p>` : ""}
    </article>`;
  }).join("");
  $("#page-finance").innerHTML = `
    ${heading("COMPRAS/PRODUÇÃO", "Compras/Produção", "Registre ingredientes, utensílios e itens de limpeza e higiene em categorias separadas.", pageActions({ add: "new-finance-item", report: true }))}
    <div class="alert-banner"><span class="alert-symbol">◉</span><div><strong>Registro de custo efetivo.</strong> Esta área registra os consumos realizados e não faz planejamento financeiro estimado.</div></div>
    <div class="finance-grid">
      <div>
        <div class="estimate-box"><div class="estimate-field"><label>LANÇAMENTOS</label><span class="cell-primary">${state.financeItems.length}</span></div><div class="estimate-field"><label>TOTAL GERAL</label><span class="cell-primary">${escapeHtml(formatCurrency(totalReleased))}</span></div><div class="estimate-field"><label>ATIVIDADES NO CASE VIVER</label><span class="cell-primary">${state.financeItems.filter((item) => item.site === "Case Viver").length}</span></div></div>
        <div class="library-toolbar"><span class="metric-caption">${visibleFinanceItems.length} item(ns) exibido(s) · subtotal ${escapeHtml(formatCurrency(visibleFinanceTotal))}</span>${selectField("Exibir categoria", "finance-category-filter", [["all", "Todas"], ["production", "Produção"], ["cleaning", "Limpeza e higiene"]], financeCategoryFilter)}</div>
        <div class="table-wrap"><table class="data-table"><thead><tr><th>Data</th><th>Categoria</th><th>Descrição</th><th>Quantidade</th><th>Valor unitário</th><th>Valor total</th></tr></thead><tbody>${items || `<tr><td class="table-empty" colspan="6">${financeCategoryFilter === "cleaning" ? "Nenhum item de limpeza e higiene cadastrado." : "Nenhum lançamento de consumo cadastrado."}</td></tr>`}</tbody></table></div>
      </div>
      <aside class="finance-summary">
        <div class="eyebrow" style="color:#c4e495">COMPRAS/PRODUÇÃO</div>
        <h2>Total geral</h2>
        <p>Soma dos custos efetivos lançados.</p>
        <div class="finance-total">${formatCurrency(totalReleased)}</div>
        <div class="finance-stat"><span>Produção</span><strong>${formatCurrency(productionTotal)}</strong></div>
        <div class="finance-stat"><span>Limpeza e higiene</span><strong>${formatCurrency(cleaningHygieneTotal)}</strong></div>
        <div class="finance-stat"><span>Case Viver</span><strong>${formatCurrency(state.financeItems.filter((item) => item.site === "Case Viver").reduce((sum, item) => sum + Number(item.quantity ?? item.perStudent ?? 0) * Number(item.unitCost || 0), 0))}</strong></div>
        <div class="finance-stat"><span>Lançamentos com valor</span><strong>${state.financeItems.filter((item) => Number(item.unitCost) > 0).length} / ${state.financeItems.length}</strong></div>
        <button class="button finance-compute" data-action="new-finance-item">＋ Novo lançamento</button>
      </aside>
    </div>
    <section class="section-card" aria-labelledby="utility-estimates-title">
      <div class="library-toolbar">
        <div><h2 id="utility-estimates-title">Consolidação de custos operacionais (energia + água)</h2><small>Valores máximos estimados vinculados à unidade e ao período do evento; não são valores medidos em fatura.</small></div>
        <button class="button button-primary button-small" data-action="new-utility-estimate">＋ Nova estimativa</button>
      </div>
      ${utilityEstimateCards || `<p class="table-empty">Nenhuma estimativa de consumo cadastrada.</p>`}
    </section>
    <section class="section-card" aria-labelledby="fiscal-notes-title">
      <div class="library-toolbar">
        <div><h2 id="fiscal-notes-title">Notas Fiscais</h2><small>${fiscalNotes.length} documento(s) · Total registrado: ${escapeHtml(formatCurrency(fiscalNotesTotal))}</small></div>
        <button class="button button-primary button-small" data-action="new-fiscal-note">＋ Nova nota fiscal</button>
      </div>
      <div class="table-wrap"><table class="data-table"><thead><tr><th>Data</th><th>Fornecedor</th><th>Número</th><th>Lançamento vinculado</th><th>Valor</th><th>Ações</th></tr></thead><tbody>${fiscalNoteRows || `<tr><td class="table-empty" colspan="6">Nenhuma nota fiscal cadastrada.</td></tr>`}</tbody></table></div>
    </section>`;
}

function setReportData() {
  let columns = [];
  let rows = [];
  let stats = [];
  const withinRange = (value) => value && value >= reportFrom && value <= reportTo;
  if (reportArea === "visits") {
    columns = ["Data", "Horário", "Escola", "Grupo", "Alunos", "Status", "Equipe", "Horas de equipe"];
    const visits = state.visits
      .filter((visit) => withinRange(visit.date))
      .filter((visit) => matchesReportVisitClassification(visit, reportVisitClassification))
      .sort((a, b) => `${a.date} ${a.startTime}`.localeCompare(`${b.date} ${b.startTime}`));
    rows = visits.map((visit) => [
      visit.date, visit.startTime, visit.schoolName || getSchoolName(visit), visit.title || "Visitação pedagógica",
      visit.students, statusLabel(visit.status),
      (visit.staffAssignments ?? []).map((entry) => `${getStaffName(entry.staffId)} (${entry.hours}h)`).join(", ") || "Não atribuída",
      getVisitStaffHours(visit),
    ]);
    stats = [
      ["Visitações", visits.length],
      ["Alunos", visits.reduce((sum, visit) => sum + Number(visit.students || 0), 0)],
      ["Horas de equipe", visits.reduce((sum, visit) => sum + getVisitStaffHours(visit), 0)],
    ];
  } else if (reportArea === "maintenance") {
    columns = ["Prazo", "Demanda", "Unidade", "Espaço", "Responsável", "Status", "Detalhes"];
    const tasks = state.maintenance.filter((task) => !task.dueDate || withinRange(task.dueDate));
    rows = tasks.map((task) => [task.dueDate || "Sem prazo", task.title, task.site, task.space, task.assignee || "Não atribuído", statusLabel(task.status), task.notes || ""]);
    stats = [["Demandas", tasks.length], ["Concluídas", tasks.filter((task) => task.status === "concluída").length], ["Pendentes", tasks.filter((task) => task.status !== "concluída").length]];
  } else if (reportArea === "equipment") {
    columns = ["Equipamento", "Unidade", "Quantidade", "Condição", "Observações"];
    rows = state.equipment.map((item) => [item.name, item.site, item.quantity, item.condition || "A conferir", item.notes || ""]);
    stats = [["Equipamentos", state.equipment.length], ["Unidades inventariadas", state.equipment.reduce((sum, item) => sum + Number(item.quantity || 0), 0)]];
  } else if (reportArea === "vehicles") {
    columns = ["Veículo", "Unidade", "Assentos por veículo", "Número de veículos", "Assentos cadastrados", "Observações"];
    rows = state.vehicles.map((item) => [item.name, item.site, item.capacity, item.quantity, Number(item.capacity || 0) * Number(item.quantity || 0), item.notes || ""]);
    stats = [["Veículos cadastrados", state.vehicles.reduce((sum, item) => sum + Number(item.quantity || 0), 0)], ["Assentos cadastrados", state.vehicles.reduce((sum, item) => sum + Number(item.capacity || 0) * Number(item.quantity || 0), 0)]];
  } else if (reportArea === "staff") {
    const entries = state.staffSchedules.filter((entry) => withinRange(entry.date));
    columns = ["Dia", "Colaborador", "Atuação", "Turno", "Valor (R$)", "Assinatura"];
    rows = entries.map((entry) => [
      entry.date,
      entry.staffName,
      entry.role || "A definir",
      staffShiftLabel(entry.shift),
      Number(entry.value || 0).toFixed(2),
      entry.signature || "",
    ]);
    stats = [["Lançamentos diários", entries.length], ["Custo total da equipe", formatCurrency(entries.reduce((sum, entry) => sum + Number(entry.value || 0), 0))], ["Colaboradores cadastrados", state.staff.length]];
  } else if (reportArea === "schools") {
    columns = ["Escola", "Endereço", "Contato", "Distância até Case Viver (km)", "Observações"];
    rows = state.schools.map((school) => [school.name, school.address || "", school.phone || "", school.distanceViver || "", school.notes || ""]);
    stats = [["Escolas", state.schools.length], ["Rotas com distância informada", state.schools.filter((school) => Number(school.distanceViver) > 0).length]];
  } else if (reportArea === "finance") {
    columns = ["Categoria", "Descrição", "Unidade / eixo", "Quantidade", "Unidade", "Preço unitário (R$)", "Valor total (R$)"];
    rows = state.financeItems.map((item) => {
      const quantity = Number(item.quantity ?? item.perStudent ?? 0);
      return [item.category || "Alimentação", item.description || item.name, item.site || COMPLEX_SCOPE, quantity, item.unit || "unidade", Number(item.unitCost).toFixed(2), (quantity * Number(item.unitCost || 0)).toFixed(2)];
    });
    stats = [["Lançamentos efetivos", state.financeItems.length], ["Case Viver", formatCurrency(state.financeItems.filter((item) => item.site === "Case Viver").reduce((sum, item) => sum + Number(item.quantity ?? item.perStudent ?? 0) * Number(item.unitCost || 0), 0))], ["Total geral", formatCurrency(state.financeItems.reduce((sum, item) => sum + Number(item.quantity ?? item.perStudent ?? 0) * Number(item.unitCost || 0), 0))]];
  } else if (reportArea === "expenses") {
    const vehicleCosts = calculateVehicleOperatingCosts(
      state.visits,
      state.schools,
      state.vehicles,
      state.settings.vehicleOperatingCosts,
    );
    const closedWeeks = refreshClosedStaffWeeks(state.closedStaffWeeks || [], state.staffSchedules || []);
    const expenses = summarizeExpenses(state.financeItems, closedWeeks, vehicleCosts.totalCost, state.utilityEstimates || []);
    const cleaningHygieneTotal = expenses.financeItems
      .filter((item) => item.category === "Limpeza e higiene")
      .reduce((sum, item) => sum + Number(item.quantity ?? item.perStudent ?? 0) * Number(item.unitCost || 0), 0);
    columns = ["Data / período", "Categoria", "Descrição", "Unidade / colaborador", "Quantidade / comparecimentos", "Valor (R$)"];
    rows = expenses.closedWeeks.map((week) => {
      const period = `${formatDate(week.from)} a ${formatDate(week.to)}`;
      const payments = week.payments || [];
      const weekTotal = Number(week.total ?? payments.reduce((sum, payment) => sum + Number(payment.value || 0), 0));
      const attendanceDays = payments.reduce((sum, payment) => sum + Number(payment.days || 0), 0);
      return [period, "Fechamento semanal de pagamentos", "Total do fechamento", "Equipe", `${payments.length} colaborador(es) · ${attendanceDays} dia(s)`, formatCurrency(weekTotal)];
    });
    rows.push(...expenses.financeItems.map((item) => [
      item.date ? formatDate(item.date) : "",
      item.category === "Limpeza e higiene" ? "Limpeza e higiene" : "Compras/Produção",
      item.description || item.name,
      item.site || COMPLEX_SCOPE,
      `${Number(item.quantity ?? item.perStudent ?? 0)} ${item.unit || "unidade"}`,
      formatCurrency(Number(item.quantity ?? item.perStudent ?? 0) * Number(item.unitCost || 0)),
    ]));
    rows.push(...expenses.utilityEstimates.flatMap((estimate) => {
      const [energy, water, sewage] = estimate.summary.rows;
      const utilityRows = [
        energy,
        {
          ...water,
          label: "Água e esgoto",
          cost: water.cost + sewage.cost,
          costMin: water.cost + sewage.cost,
          costMax: water.cost + sewage.cost,
        },
      ];
      return utilityRows.map((item) => [
        estimate.period,
        "Consumo operacional estimado (energia e água)",
        item.label,
        estimate.site,
        `${Number(item.consumption ?? item.consumptionMax ?? 0).toLocaleString("pt-BR", { maximumFractionDigits: 2 })} ${item.unit || ""}`,
        formatCurrency(item.cost ?? item.costMax ?? 0),
      ]);
    }));
    rows.push(...vehicleCosts.lines.map((line) => [
      line.date ? formatDate(line.date) : "",
      "Custo operacional dos veículos (estimado)",
      `${line.schoolName} · ${line.groupName}`,
      line.source,
      `${Number(line.kilometers).toFixed(2)} km · ${line.vehicleNames}`,
      formatCurrency(line.totalCost),
    ]));
    const formatCostRange = (min, max) => Math.round(min * 100) === Math.round(max * 100)
      ? formatCurrency(min)
      : `${formatCurrency(min)} – ${formatCurrency(max)}`;
    stats = [
      ["Fechamentos semanais", formatCurrency(expenses.paymentTotal)],
      ["Compras/Produção", formatCurrency(expenses.financeTotal - cleaningHygieneTotal)],
      ["Limpeza e higiene", formatCurrency(cleaningHygieneTotal)],
      ["Custo operacional dos veículos (estimado)", formatCurrency(expenses.vehicleOperatingTotal)],
      ["Energia elétrica (estimado)", formatCurrency(expenses.utilityCosts.energyMax)],
      ["Água e esgoto (estimado)", formatCurrency(expenses.waterAndSewageMax)],
      ["Custo total acumulado", formatCurrency(expenses.totalMax)],
    ];
  } else {
    reportArea = "overview";
    const visits = state.visits.filter((visit) => withinRange(visit.date));
    const tasks = state.maintenance.filter((task) => !task.dueDate || withinRange(task.dueDate));
    columns = ["Indicador", "Total"];
    rows = [
      ["Visitações no período", visits.length],
      ["Alunos previstos", visits.reduce((sum, visit) => sum + Number(visit.students || 0), 0)],
      ["Horas de equipe programadas", visits.reduce((sum, visit) => sum + getVisitStaffHours(visit), 0)],
      ["Demandas de manutenção", tasks.length],
      ["Demandas de manutenção concluídas", tasks.filter((task) => task.status === "concluída").length],
      ["Escolas cadastradas", state.schools.length],
      ["Equipamentos cadastrados", state.equipment.length],
      ["Veículos cadastrados", state.vehicles.length],
      ["Colaboradores cadastrados", state.staff.length],
      ["Espaços cadastrados", state.spaces.length],
      ["Custo efetivo lançado", formatCurrency(state.financeItems.reduce((sum, item) => sum + Number(item.quantity ?? item.perStudent ?? 0) * Number(item.unitCost || 0), 0))],
    ];
    stats = [["Visitações", visits.length], ["Alunos", visits.reduce((sum, visit) => sum + Number(visit.students || 0), 0)], ["Manutenções abertas", tasks.filter((task) => task.status !== "concluída").length]];
  }
  reportData = { columns, rows, stats };
}

function renderReports() {
  setReportData();
  const headingText = {
    visits: "Visitações por escola, data e equipe",
    maintenance: "Demandas e prazos por unidade",
    equipment: "Inventário de equipamentos",
    vehicles: "Capacidade de veículos cadastrados",
    staff: "Horas de trabalho programadas",
    schools: "Escolas e dados de deslocamento",
    finance: "Previsão de alimentos e utensílios",
    expenses: "Pagamentos + Compras/Produção + custo estimado dos veículos",
    overview: "Resumo administrativo da operação",
  }[reportArea];
  const table = reportData.rows.map((row) => `<tr>${row.map((cell) => `<td>${escapeHtml(cell)}</td>`).join("")}</tr>`).join("");
  const periodLabel = reportArea === "expenses" ? "Acumulado geral" : `${formatDate(reportFrom)} a ${formatDate(reportTo)}`;
  $("#page-reports").innerHTML = `
    ${heading("ACOMPANHAMENTO ADMINISTRATIVO", "Relatórios", "Selecione uma área para preparar, imprimir ou exportar somente os dados necessários.", pageActions({ report: true }))}
    <div class="report-header-print"><strong>Case Viver · ${escapeHtml(headingText)}</strong><p>Período: ${escapeHtml(periodLabel)}${reportArea === "visits" ? ` · Classificação: ${escapeHtml(visitClassificationLabel(reportVisitClassification))}` : ""} · Emitido em ${escapeHtml(formatDate(todayKey()))}</p></div>
    <div class="report-controls">
      <div class="form-group"><label for="report-area">ÁREA DO RELATÓRIO</label><select class="field-select" id="report-area">${[
        ["visits", "Visitações"], ["maintenance", "Manutenção"], ["equipment", "Equipamentos"],
        ["vehicles", "Veículos"], ["staff", "Colaboradores"], ["schools", "Escolas e trajetos"],
        ["finance", "Compras/Produção"], ["expenses", "Despesas e custo total"], ["overview", "Resumo geral"],
      ].map(([value, name]) => `<option value="${value}" ${reportArea === value ? "selected" : ""}>${name}</option>`).join("")}</select></div>
      ${reportArea === "expenses"
        ? `<div class="form-group"><span class="field-label">PERÍODO</span><strong>Acumulado geral</strong></div>`
        : `<div class="form-group"><label for="report-from">DE</label><input class="field-input" id="report-from" type="date" value="${escapeAttribute(reportFrom)}"></div>
      <div class="form-group"><label for="report-to">ATÉ</label><input class="field-input" id="report-to" type="date" value="${escapeAttribute(reportTo)}"></div>`}
      ${reportArea === "visits"
        ? `<div class="form-group"><label for="report-visitation-classification">STATUS / TIPO</label><select class="field-select" id="report-visitation-classification">${[
          ["todos", "Todos"], ["santa-isabel", "Santa Isabel"], ["viamopolis", "Viamópolis"], ["formandos", "Formandos"],
        ].map(([value, name]) => `<option value="${value}" ${reportVisitClassification === value ? "selected" : ""}>${name}</option>`).join("")}</select></div>`
        : ""}
      <button class="button button-primary" data-action="refresh-report">Gerar relatório</button>
    </div>
    <div class="report-summary">${reportData.stats.map(([name, value]) => `<span class="report-stat${name === "Custo total acumulado" ? " report-stat-total" : ""}"><strong>${escapeHtml(value)}</strong>${escapeHtml(name)}</span>`).join("")}</div>
    <div class="section-card"><h2>${escapeHtml(headingText)}</h2><p>${reportData.rows.length} linha(s) no relatório · período ${escapeHtml(periodLabel)}.${reportArea === "expenses" ? " Inclui fechamentos, Compras/Produção, limpeza e higiene, estimativas de energia e água e custo operacional de veículos. Confira possível duplicidade se turnos da planilha forem cadastrados novamente como visitas ou se custos de combustível/manutenção já estiverem lançados em Compras/Produção." : ""}</p></div>
    <div class="table-wrap"><table class="data-table"><thead><tr>${reportData.columns.map((column) => `<th>${escapeHtml(column)}</th>`).join("")}</tr></thead><tbody>${table || `<tr><td class="table-empty" colspan="${reportData.columns.length}">Não há registros para este relatório.</td></tr>`}</tbody></table></div>
    <div class="toolbar" style="margin-top:12px"><span class="metric-caption">Confirme os números e a disponibilidade dos recursos com a equipe antes de tomar decisões.</span><button class="button button-outline button-small" data-action="export-report">↓ Exportar CSV</button></div>`;
}

function renderSettings() {
  const schedule = state.settings.interleavedSchedule || DEFAULT_SCHEDULE;
  const totalMinutes = schedule.reduce((sum, block) => sum + Number(block.minutes || 0), 0);
  $("#page-settings").innerHTML = `
    ${heading("ADMINISTRAÇÃO DO PAINEL", "Configurações", "Atualize os endereços, a apresentação do sistema e os tempos propostos para organizar cada visita.", `<button class="button button-primary" data-action="save-settings">Salvar alterações</button>`)}
    <div class="settings-grid">
      <section class="settings-card">
        <div class="eyebrow">IDENTIFICAÇÃO</div><h2>Unidades e deslocamento</h2>
        <p>Os endereços alimentam os links de trajeto no Google Maps. O serviço fornece as rotas; distâncias devem ser registradas após conferência.</p>
        <div class="settings-fields"><div class="form-group"><label for="setting-name">NOME DO PAINEL</label><input class="field-input" id="setting-name" value="${escapeAttribute(state.settings.name)}" maxlength="60"></div><div></div>
          <div class="form-group"><label for="setting-viver">ENDEREÇO DO CASE VIVER</label><input class="field-input" id="setting-viver" value="${escapeAttribute(state.settings.caseViverAddress)}" placeholder="Endereço completo, Viamão — RS"></div>
          <div class="form-group"><label for="setting-ilha">ENDEREÇO DO CASE ILHA VERDE</label><input class="field-input" id="setting-ilha" value="${escapeAttribute(state.settings.ilhaVerdeAddress)}" placeholder="Endereço completo, Viamão — RS"></div>
        </div>
      </section>
      <section class="settings-card">
        <div class="eyebrow">VISITAÇÃO PEDAGÓGICA</div><h2>Roteiro integrado · dois Cases</h2>
        <p>Edite os nomes e os minutos da agenda integrada, quando dois grupos alternam entre as unidades. Os roteiros individuais são ajustados na tela Roteiros pedagógicos. Toda agenda precisa somar exatamente 240 minutos.</p>
        ${schedule.map((block) => `<div class="settings-row"><div><strong>${escapeHtml(block.label)}</strong><small>${block.kind === "rotation" ? "Vivência por grupos em locais alternados" : "Etapa comum ao roteiro"}</small></div><label class="toggle-label"><input type="text" class="field-input schedule-name" aria-label="Nome da etapa" data-block-id="${escapeAttribute(block.id)}" value="${escapeAttribute(block.label)}" maxlength="54" style="width:155px;min-height:31px;padding:5px 7px"><span><input class="number-input schedule-minutes" type="number" min="1" max="240" aria-label="Duração em minutos" data-block-id="${escapeAttribute(block.id)}" value="${Number(block.minutes)}"> min</span></label></div>`).join("")}
        <div class="form-note-box"><span>◷</span><span>Soma atual: <strong id="schedule-total">${totalMinutes} minutos</strong> de 240. ${totalMinutes === 240 ? "Pronto para usar." : "Ajuste os tempos antes de salvar."}</span></div>
        <button class="button button-primary button-small" data-action="save-schedule" style="margin-top:12px">Salvar roteiro</button>
      </section>
      <section class="settings-card">
        <div class="eyebrow">CÓPIA DE SEGURANÇA</div><h2>Proteja seus registros</h2>
        <p>Exporte uma cópia antes de trocar de computador ou navegador. Para restaurar, escolha um arquivo JSON exportado pelo sistema.</p>
        <div class="backup-actions"><button class="button button-outline button-small" data-action="export-backup">↓ Baixar arquivo JSON</button><button class="button button-outline button-small" data-action="import-backup">↑ Restaurar arquivo JSON</button><input id="backup-file" type="file" accept=".json,application/json" hidden></div>
        <div class="privacy-notice"><strong>Atenção:</strong> este protótipo salva tudo somente neste navegador. Não há senha, banco de dados compartilhado ou proteção de acesso. Não guarde informações pessoais sensíveis em computador compartilhado; não publique o servidor na internet.</div>
      </section>
      <section class="settings-card">
        <div class="eyebrow">APROVAÇÃO E IMPLANTAÇÃO</div><h2>Próximos passos antes de usar</h2>
        <p>Confirme com a Diretoria a duração, os horários e os percursos. A proposta original descreve turnos de 3h30, enquanto informa visitas com duração de 4h.</p>
        <div class="settings-row"><div><strong>Uma conta administrativa compartilhada</strong><small>Exige autenticação e uma instalação segura com armazenamento central.</small></div></div>
        <div class="settings-row"><div><strong>Endereços, distâncias e rotas</strong><small>Devem ser verificados com cada escola e unidade.</small></div></div>
        <div class="settings-row"><div><strong>Equipe, veículos, insumos e custos</strong><small>Confira disponibilidade real e preços antes de confirmar uma visita.</small></div></div>
        <button class="text-button" data-nav="reports">Abrir relatórios administrativos →</button>
      </section>
    </div>`;
}

function statusOptions(current) {
  return ["planejada", "confirmada", "concluída", "cancelada"].map((status) => `<option value="${status}" ${status === current ? "selected" : ""}>${statusLabel(status)}</option>`).join("");
}

function openModal({ title, description = "", body, submitLabel = "Salvar", onSubmit, onDelete = null, wide = false, novalidate = false }) {
  const modal = $("#app-modal");
  const content = $("#modal-content");
  content.innerHTML = `
    <div class="modal-head">
      <div class="modal-title"><h2 id="modal-title">${escapeHtml(title)}</h2><p>${escapeHtml(description)}</p></div>
      <button type="button" class="modal-close" data-action="close-modal" aria-label="Fechar janela">×</button>
    </div>
    <form class="modal-form" id="modal-form" autocomplete="off" ${wide ? 'data-wide="true"' : ""} ${novalidate ? "novalidate" : ""}>
      ${body}
      <div class="modal-actions">
        ${onDelete ? `<button class="button button-danger button-small" type="button" data-action="${escapeAttribute(onDelete.action)}" data-id="${escapeAttribute(onDelete.id)}">${escapeHtml(onDelete.label)}</button>` : "<span></span>"}
        <div class="modal-actions-right"><button class="button button-outline button-small" type="button" data-action="close-modal">Cancelar</button><button class="button button-primary button-small" type="submit">${escapeHtml(submitLabel)}</button></div>
      </div>
    </form>`;
  content.dataset.submit = onSubmit;
  if (typeof modal.showModal === "function") modal.showModal();
  else modal.setAttribute("open", "");
  const quantity = $("#field-quantity");
  const unitCost = $("#field-unitCost");
  const total = $("#field-total");
  if (quantity && unitCost && total) {
    const updateTotal = () => {
      const quantityValue = Number(quantity.value || 0);
      const unitCostValue = Number(unitCost.value || 0);
      total.value = (quantityValue * unitCostValue).toFixed(2);
    };
    quantity.addEventListener("input", updateTotal);
    unitCost.addEventListener("input", updateTotal);
    updateTotal();
  }
}

function formField(label, name, value = "", options = {}) {
  const { type = "text", placeholder = "", required = false, min = null, max = null, step = null, wide = false, help = "", list = "", autocomplete = "", readonly = false } = options;
  const attrs = `${required ? "required" : ""} ${min !== null ? `min="${min}"` : ""} ${max !== null ? `max="${max}"` : ""} ${step ? `step="${step}"` : ""} ${list ? `list="${list}"` : ""} ${readonly ? "readonly" : ""}`;
  let field = `<input class="field-input" id="field-${escapeAttribute(name)}" name="${escapeAttribute(name)}" type="${type}" value="${escapeAttribute(value)}" placeholder="${escapeAttribute(placeholder)}" ${autocomplete ? `autocomplete="${escapeAttribute(autocomplete)}"` : ""} ${attrs}>`;
  if (type === "textarea") field = `<textarea class="field-textarea" id="field-${escapeAttribute(name)}" name="${escapeAttribute(name)}" placeholder="${escapeAttribute(placeholder)}" ${required ? "required" : ""}>${escapeHtml(value)}</textarea>`;
  return `<div class="form-group${wide ? " span-2" : ""}"><label for="field-${escapeAttribute(name)}">${escapeHtml(label)}</label>${field}${help ? `<small class="metric-caption">${escapeHtml(help)}</small>` : ""}</div>`;
}

function selectField(label, name, options, current, { wide = false, required = false } = {}) {
  return `<div class="form-group${wide ? " span-2" : ""}"><label for="field-${escapeAttribute(name)}">${escapeHtml(label)}</label><select class="field-select" id="field-${escapeAttribute(name)}" name="${escapeAttribute(name)}" ${required ? "required" : ""}>${options.map(([value, text]) => `<option value="${escapeAttribute(value)}" ${String(value) === String(current) ? "selected" : ""}>${escapeHtml(text)}</option>`).join("")}</select></div>`;
}

function checkGroup(label, name, options, selected, { wide = true, sublabel = "" } = {}) {
  const controls = options.length
    ? `<div class="checklist">${options.map((entry) => `<label class="check-option"><input type="checkbox" name="${escapeAttribute(name)}" value="${escapeAttribute(entry.id)}" ${selected.some((item) => item.id === entry.id) ? "checked" : ""}><span>${escapeHtml(entry.name)}</span>${sublabel ? `<small>${escapeHtml(sublabel(entry))}</small>` : ""}</label>`).join("")}</div>`
    : `<p class="form-note">Cadastre ${name === "staff" ? "colaboradores" : "veículos"} na biblioteca antes de atribuir ${name === "staff" ? "a equipe" : "o transporte"}.</p>`;
  return `<div class="form-group${wide ? " span-2" : ""}"><span class="field-label">${escapeHtml(label)}</span>${controls}</div>`;
}

function vehicleAssignmentGroup(label, vehicles, current) {
  const selected = new Set(current.vehicleIds ?? []);
  const controls = vehicles.length
    ? `<div class="checklist">${vehicles.map((vehicle) => {
      const available = Number(vehicle.quantity || 1);
      const previousCount = current.vehicleCounts?.[vehicle.id];
      const count = previousCount ?? (selected.has(vehicle.id) && !current.vehicleCounts ? available : 1);
      return `<div class="check-option"><label style="display:flex;flex:1;align-items:center;gap:7px"><input type="checkbox" name="vehicleIds" value="${escapeAttribute(vehicle.id)}" ${selected.has(vehicle.id) ? "checked" : ""}><span>${escapeHtml(vehicle.name)}</span></label><small>${Number(vehicle.capacity)} assentos/unidade · ${available} na frota</small><input class="number-input" type="number" name="vehicleCount-${escapeAttribute(vehicle.id)}" min="1" max="${available}" step="1" value="${escapeAttribute(count)}" aria-label="Quantidade de ${escapeAttribute(vehicle.name)} nesta visita"></div>`;
    }).join("")}</div>`
    : `<p class="form-note">Cadastre veículos na biblioteca antes de atribuir o transporte.</p>`;
  return `<div class="form-group span-2"><span class="field-label">${escapeHtml(label)}</span>${controls}</div>`;
}

function getVisitVehicleCount(visit, vehicle) {
  return Number(visit.vehicleCounts?.[vehicle.id] ?? vehicle.quantity ?? 1);
}

function showVisitModal(visit = null, programId = null) {
  const defaultProgram = state.programs.find((program) => program.id === programId)
    ?? state.programs.find((program) => program.id === visit?.programId)
    ?? state.programs[0];
  const current = visit ?? {
    title: defaultProgram.name,
    programId: defaultProgram.id,
    mode: "program",
    schoolId: "",
    schoolName: "",
    site: defaultProgram.site,
    date: "",
    startTime: "08:00",
    students: "",
    status: "planejada",
    notes: "",
    staffAssignments: [],
    vehicleIds: [],
    vehicleCounts: {},
  };
  const selectedProgram = state.programs.find((program) => program.id === current.programId) ?? defaultProgram;
  const assignments = current.staffAssignments ?? [];
  const schoolOptions = [["", "Selecione uma escola cadastrada"], ...state.schools.map((school) => [school.id, school.name])];
  const body = `
    <div class="form-grid">
      <div class="form-divider">DADOS DA VISITAÇÃO</div>
      ${selectField("Roteiro da proposta pedagógica", "programId", state.programs.map((program) => [program.id, program.id === "pre-3-a-4-anos" ? "Pré de 3 a 4 anos" : `${program.stage} · ${program.age}`]), selectedProgram.id, { wide: true })}
      <div class="form-group span-2"><div class="program-summary" id="selected-program-summary"><strong>${escapeHtml(selectedProgram.name)} · ${escapeHtml(selectedProgram.age)}</strong><span>${escapeHtml(selectedProgram.objective)}</span><ul>${selectedProgram.activities.slice(0, 3).map((activity) => `<li>${escapeHtml(activity)}</li>`).join("")}</ul></div></div>
      ${formField("Nome do grupo / turma", "title", current.title || selectedProgram.name, { placeholder: "Informe turma ou ano escolar quando confirmado", wide: true })}
      ${selectField("Escola cadastrada", "schoolId", schoolOptions, current.schoolId || "")}
      ${formField("Nome da escola / origem", "schoolName", current.schoolName || state.schools.find((school) => school.id === current.schoolId)?.name || "", { placeholder: "Cadastre ou informe a escola", required: true, list: "school-suggestions" })}
      ${formField("Data da visita", "date", current.date, { type: "date", required: true })}
      ${formField("Horário de início", "startTime", current.startTime, { type: "time", required: true })}
      ${formField("Alunos", "students", current.students, { type: "number", min: 1, step: 1, required: true, placeholder: "Digite a quantidade" })}
      ${selectField("Situação", "status", [["planejada", "Planejada"], ["confirmada", "Confirmada"], ["concluída", "Concluída"], ["cancelada", "Cancelada"]], current.status)}
      ${selectField("Formato da visita", "mode", [["program", "Seguir o roteiro no local proposto"], ["interleaved", "Visita integrada: dois grupos, dois Cases"]], current.mode ?? "program", { wide: true })}
      <div class="form-group span-2"><span class="form-note-box">◷ Duração total de <strong>4 horas</strong>. A idade, o objetivo e as atividades vêm da proposta pedagógica. Os horários por etapa são sugestões editáveis; preencha data e escola somente quando estiverem confirmadas.</span></div>
      <div class="form-divider">PLANEJAMENTO DE RECURSOS</div>
      ${selectField("Unidade / eixo de referência", "site", UNIT_OPTIONS.slice(0, -1), current.site || "Case Viver")}
      ${formField("Observações do roteiro", "notes", current.notes, { type: "textarea", placeholder: "Informações da visita e confirmações necessárias", wide: true })}
        <div class="form-group span-2"><span class="field-label">Colaboradores e horas programadas</span>
          ${state.staff.length
            ? `<div class="checklist">${state.staff.map((person) => {
              const assigned = assignments.find((item) => item.staffId === person.id);
              return `<div class="check-option"><label style="display:flex;flex:1;align-items:center;gap:7px"><input type="checkbox" name="staff" value="${escapeAttribute(person.id)}" ${assigned ? "checked" : ""}><span>${escapeHtml(person.name)}</span></label><input class="number-input" type="number" name="staffHours-${escapeAttribute(person.id)}" min="0.5" max="24" step="0.5" value="${escapeAttribute(assigned?.hours ?? 4)}" aria-label="Horas de ${escapeAttribute(person.name)}"></div>`;
            }).join("")}</div><small class="metric-caption">Marque cada colaborador e informe suas horas individuais para esta visita.</small>`
            : `<p class="form-note">Cadastre colaboradores na biblioteca antes de atribuir a equipe.</p>`}
        </div>
      ${vehicleAssignmentGroup("Veículos designados", state.vehicles, current)}
      <div class="form-group span-2"><span class="form-note-box">↗ A capacidade dos veículos será comparada ao número de alunos. A equipe deve confirmar assentos, motorista, acompanhantes e rota antes da visita.</span></div>
      ${state.schools.length ? `<datalist id="school-suggestions">${state.schools.map((school) => `<option value="${escapeAttribute(school.name)}"></option>`).join("")}</datalist>` : ""}
    </div>`;
  openModal({
    title: visit ? "Editar visitação" : "Planejar visitação",
    description: "Roteiro da proposta, turma, escola, equipe e organização da visita.",
    body,
    submitLabel: visit ? "Salvar alterações" : "Criar visitação",
    onSubmit: "save-visit",
    onDelete: visit ? { action: "delete-visit", id: visit.id, label: "Excluir visitação" } : null,
    wide: true,
    novalidate: true,
  });
  $("#modal-form").dataset.recordId = visit?.id ?? "";
  const programSelect = $('[name="programId"]', $("#modal-content"));
  if (programSelect) programSelect.dataset.programId = selectedProgram.id;
}

function showProgramScheduleModal(program) {
  if (!program) throw new Error("Roteiro pedagógico não encontrado.");
  const blocks = program.schedule.map((block) => `
    <div class="program-editor-block">
      <input class="field-input program-block-name" aria-label="Nome da atividade" data-block-id="${escapeAttribute(block.id)}" value="${escapeAttribute(block.label)}" maxlength="75" required>
      <input class="field-input program-block-minutes" type="number" aria-label="Duração em minutos" data-block-id="${escapeAttribute(block.id)}" value="${Number(block.minutes)}" min="1" max="240" required>
      <button class="program-block-move" type="button" aria-label="Mover etapa para cima" data-action="move-program-block" data-direction="-1">↑</button>
      <button class="program-block-move" type="button" aria-label="Mover etapa para baixo" data-action="move-program-block" data-direction="1">↓</button>
      <button class="program-block-remove" type="button" aria-label="Excluir atividade" data-action="remove-program-block">×</button>
    </div>`).join("");
  openModal({
    title: `Agenda · ${program.name}`,
    description: "Altere a ordem, as atividades e a distribuição sugerida para completar quatro horas.",
    body: `<div class="form-grid">
      <div class="form-group span-2"><span class="form-note-box">A proposta especifica quatro horas por grupo e cerca de 40 minutos para a trilha longa; não determina os horários detalhados. Confirme e ajuste esta agenda com a Diretoria.</span></div>
      <div class="form-group span-2" id="program-blocks">${blocks}</div>
      <div class="form-group span-2"><div class="program-sum-label">Tempo planejado: <strong id="program-schedule-total">${program.schedule.reduce((sum, block) => sum + Number(block.minutes), 0)} / 240 minutos</strong></div><button class="button button-outline button-small route-editor-add" type="button" data-action="add-program-block">＋ Adicionar etapa</button></div>
    </div>`,
    submitLabel: "Salvar agenda de 4 horas",
    onSubmit: "save-program-schedule",
  });
  $("#modal-form").dataset.programId = program.id;
}

function updateProgramScheduleTotal() {
  const total = $$(".program-block-minutes", $("#modal-content")).reduce((sum, input) => sum + Number(input.value || 0), 0);
  const target = $("#program-schedule-total");
  if (target) target.textContent = `${total} / 240 minutos${total === 240 ? " · total correto" : ""}`;
}

function addProgramBlock() {
  const container = $("#program-blocks");
  if (!container) return;
  container.insertAdjacentHTML("beforeend", `
    <div class="program-editor-block">
      <input class="field-input program-block-name" aria-label="Nome da atividade" data-block-id="" value="" maxlength="75" placeholder="Nome da etapa" required>
      <input class="field-input program-block-minutes" type="number" aria-label="Duração em minutos" data-block-id="" value="1" min="1" max="240" required>
      <button class="program-block-move" type="button" aria-label="Mover etapa para cima" data-action="move-program-block" data-direction="-1">↑</button>
      <button class="program-block-move" type="button" aria-label="Mover etapa para baixo" data-action="move-program-block" data-direction="1">↓</button>
      <button class="program-block-remove" type="button" aria-label="Excluir atividade" data-action="remove-program-block">×</button>
    </div>`);
  updateProgramScheduleTotal();
  $$(".program-block-name", container).at(-1)?.focus();
}

function moveProgramBlock(button) {
  const row = button.closest(".program-editor-block");
  const direction = Number(button.dataset.direction);
  const sibling = direction < 0 ? row.previousElementSibling : row.nextElementSibling;
  if (!sibling || !row.parentElement) return;
  if (direction < 0) row.parentElement.insertBefore(row, sibling);
  else row.parentElement.insertBefore(sibling, row);
  row.querySelector(".program-block-name").focus();
}

function saveProgramSchedule(form) {
  const program = state.programs.find((entry) => entry.id === form.dataset.programId);
  if (!program) throw new Error("Roteiro pedagógico não encontrado.");
  const schedule = $$(".program-editor-block", form).map((row) => ({
    id: row.querySelector(".program-block-name").dataset.blockId || uid(),
    label: row.querySelector(".program-block-name").value.trim(),
    minutes: Number(row.querySelector(".program-block-minutes").value),
    kind: "program",
  }));
  validateSchedule(schedule);
  program.schedule = schedule;
  if (!persist()) return;
  closeModal();
  renderPage(activePage);
  notify("Agenda do roteiro atualizada.");
}

function readFormValues(form) {
  const data = Object.fromEntries(new FormData(form).entries());
  for (const key of form.querySelectorAll('input[type="checkbox"][name]')) {
    if (!data[key.name]) data[key.name] = [];
  }
  const entries = [...form.querySelectorAll('input[type="checkbox"][name]:checked')];
  for (const entry of entries) {
    if (!Array.isArray(data[entry.name])) data[entry.name] = [];
    data[entry.name].push(entry.value);
  }
  return data;
}

function saveVisit(data) {
  const students = Number(data.students);
  if (!Number.isSafeInteger(students) || students < 1) throw new RangeError("Informe uma quantidade válida de alunos (número inteiro maior que zero).");
  if (!parseDate(data.date)) throw new Error("Selecione uma data válida para a visitação.");
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(String(data.startTime || ""))) {
    throw new Error("Informe um horário de início válido.");
  }
  if (!String(data.schoolName || "").trim()) {
    throw new Error("Informe o nome da escola ou origem.");
  }
  const program = state.programs.find((item) => item.id === data.programId);
  if (!program) throw new Error("Selecione um roteiro da proposta pedagógica.");
  validateSchedule(data.mode === "interleaved" ? state.settings.interleavedSchedule : program.schedule);
  const school = state.schools.find((item) => item.id === data.schoolId);
  const assignedStaff = Array.isArray(data.staff) ? data.staff : [];
  const selectedVehicles = Array.isArray(data.vehicleIds) ? data.vehicleIds : [];
  const form = $("#modal-form");
  const assignmentHours = new Map(
    assignedStaff.map((staffId) => {
      const input = form.querySelector(`[name="staffHours-${CSS.escape(staffId)}"]`);
      const hours = Number(input?.value ?? 4);
      if (!Number.isFinite(hours) || hours < 0.5 || hours > 24) {
        throw new RangeError(`Informe horas entre 0,5 e 24 para ${getStaffName(staffId)}.`);
      }
      return [staffId, hours];
    }),
  );
  const vehicleCounts = Object.fromEntries(selectedVehicles.map((vehicleId) => {
    const vehicle = state.vehicles.find((item) => item.id === vehicleId);
    if (!vehicle) throw new Error("Um veículo selecionado não está mais cadastrado.");
    const available = Number(vehicle.quantity || 1);
    const input = form.querySelector(`[name="vehicleCount-${CSS.escape(vehicleId)}"]`);
    const count = Number(input?.value);
    if (!Number.isInteger(count) || count < 1 || count > available) {
      throw new RangeError(`Informe de 1 a ${available} unidade(s) de ${vehicle.name} para esta visita.`);
    }
    return [vehicleId, count];
  }));
  const vehicleSeats = state.vehicles.filter((vehicle) => selectedVehicles.includes(vehicle.id))
    .reduce((sum, vehicle) => sum + Number(vehicle.capacity || 0) * vehicleCounts[vehicle.id], 0);
  if (vehicleSeats && vehicleSeats < students && !window.confirm(`A capacidade selecionada é de ${vehicleSeats} assentos para ${students} alunos. Deseja salvar mesmo assim e revisar o transporte depois?`)) {
    throw new Error("Revise os veículos antes de salvar a visitação.");
  }
  const id = $("#modal-form").dataset.recordId || uid();
  const existing = state.visits.find((item) => item.id === id);
  const record = {
    ...(existing ?? {}),
    id,
    title: String(data.title || "").trim(),
    programId: program.id,
    mode: data.mode === "interleaved" ? "interleaved" : "program",
    schoolId: school?.id || "",
    schoolName: String(data.schoolName || school?.name || "").trim(),
    site: data.site,
    date: data.date,
    startTime: data.startTime,
    students,
    status: data.status,
    notes: String(data.notes || "").trim(),
    staffAssignments: assignedStaff.map((staffId) => ({ staffId, hours: assignmentHours.get(staffId) })),
    vehicleIds: selectedVehicles,
    vehicleCounts,
  };
  if (existing) Object.assign(existing, record);
  else state.visits.push(record);
  state.visits.sort((a, b) => `${a.date} ${a.startTime}`.localeCompare(`${b.date} ${b.startTime}`));
  persist();
  closeModal();
  renderPage(activePage);
  notify(existing ? "Alterações da visitação salvas." : "Visitação adicionada à agenda.");
}

function showMaintenanceModal(task = null) {
  const current = task ?? {
    title: "",
    site: "Case Viver",
    space: "",
    dueDate: localDate(3),
    status: "pendente",
    assignee: "",
    notes: "",
  };
  const spaceDatalist = state.spaces.map((space) => `<option value="${escapeAttribute(space.name)}" data-site="${escapeAttribute(space.site)}"></option>`).join("");
  const people = [["", "A definir"], ...state.staff.map((person) => [person.name, person.name])];
  const body = `<div class="form-grid">
    ${formField("Nome da demanda", "title", current.title, { placeholder: "Ex.: aparar a grama do acesso", required: true, wide: true })}
    ${selectField("Unidade", "site", UNIT_OPTIONS, current.site)}
    ${formField("Espaço (cadastre quantos precisar)", "space", current.space, { placeholder: "Ex.: trilha, viveiro, lago ou outro", list: "spaces-suggestions" })}
    ${formField("Data pretendida", "dueDate", current.dueDate, { type: "date" })}
    ${selectField("Situação", "status", [["pendente", "Pendente"], ["em andamento", "Em andamento"], ["concluída", "Concluída"]], current.status)}
    ${selectField("Responsável", "assignee", people, current.assignee)}
    ${formField("Descrição / materiais necessários", "notes", current.notes, { type: "textarea", placeholder: "Detalhes e necessidade de manutenção", wide: true })}
    <datalist id="spaces-suggestions">${spaceDatalist}</datalist>
    <div class="form-group span-2"><span class="form-note-box">⌁ A biblioteca inclui manutenção de rotina como exemplo; cadastre somente serviços e prazos confirmados com a equipe.</span></div>
  </div>`;
  openModal({
    title: task ? "Editar demanda de manutenção" : "Programar manutenção",
    description: "Organize com antecedência os cuidados do espaço.",
    body,
    submitLabel: task ? "Salvar alterações" : "Lançar demanda",
    onSubmit: "save-maintenance",
    onDelete: task ? { action: "delete-maintenance", id: task.id, label: "Excluir demanda" } : null,
  });
}

function showSchoolModal(school = null) {
  const current = school ?? { name: "", address: "", phone: "", distanceViver: "", distanceIlha: "", notes: "" };
  const body = `<div class="form-grid">
    ${formField("Nome da escola", "name", current.name, { required: true, placeholder: "Nome para identificar a origem da visita", wide: true })}
    ${formField("Endereço de partida", "address", current.address, { placeholder: "Rua, número, município e estado", wide: true })}
    ${formField("Contato", "phone", current.phone, { placeholder: "Telefone para planejamento" })}
    ${formField("Distância até Case Viver (km)", "distanceViver", current.distanceViver, { type: "number", min: 0, step: "0.1", placeholder: "Informe após conferir no mapa" })}
    ${formField("Distância até Case Ilha Verde (km)", "distanceIlha", current.distanceIlha, { type: "number", min: 0, step: "0.1", placeholder: "Informe após conferir no mapa" })}
    ${formField("Observações do trajeto / contato", "notes", current.notes, { type: "textarea", wide: true })}
    <div class="form-group span-2"><span class="form-note-box">↗ Salve o endereço da unidade em Configurações. O link de mapa abre o Google Maps para consultar o trajeto e registrar a distância manualmente.</span></div>
  </div>`;
  openModal({
    title: school ? "Editar cadastro escolar" : "Cadastrar escola",
    description: "Mantenha a origem e o deslocamento das turmas.",
    body,
    submitLabel: school ? "Salvar alterações" : "Adicionar escola",
    onSubmit: "save-school",
    onDelete: school ? { action: "delete-library", id: school.id, label: "Excluir escola" } : null,
  });
}

function showSpaceModal(space = null) {
  const current = space ?? { name: "", site: "Case Viver", notes: "" };
  openModal({
    title: space ? "Editar espaço" : "Cadastrar espaço",
    description: "Crie quantos espaços de trabalho e visitação forem necessários.",
    body: `<div class="form-grid">
      ${formField("Nome do espaço", "name", current.name, { required: true, placeholder: "Ex.: quadra de areia, horta, acesso", wide: true })}
      ${selectField("Unidade", "site", UNIT_OPTIONS, current.site)}
      ${formField("Observações", "notes", current.notes, { type: "textarea", wide: true })}
    </div>`,
    submitLabel: space ? "Salvar alterações" : "Adicionar espaço",
    onSubmit: "save-space",
    onDelete: space ? { action: "delete-library", id: space.id, label: "Excluir espaço" } : null,
  });
}

function showEquipmentModal(equipment = null, defaultSite = COMPLEX_SCOPE) {
  const current = equipment ?? { name: "", site: defaultSite, quantity: "", condition: "", notes: "" };
  openModal({
    title: equipment ? "Editar equipamento" : "Cadastrar equipamento",
    description: "Registre materiais e brinquedos disponíveis para as atividades.",
    body: `<div class="form-grid">
      ${formField("Equipamento / recurso", "name", current.name, { required: true, placeholder: "Ex.: tirolesa, pedalinhos, lupas" })}
      ${selectField("Unidade", "site", UNIT_OPTIONS, current.site)}
      ${formField("Quantidade disponível", "quantity", current.quantity, { type: "number", min: 0, max: 9999, step: 1, required: true, placeholder: "Informe a quantidade real" })}
      ${formField("Condição / próxima conferência", "condition", current.condition, { placeholder: "Opcional", wide: true })}
      ${formField("Observações", "notes", current.notes, { type: "textarea", wide: true })}
    </div>`,
    submitLabel: equipment ? "Salvar alterações" : "Adicionar equipamento",
    onSubmit: "save-equipment",
    onDelete: equipment ? { action: "delete-library", id: equipment.id, label: "Excluir equipamento" } : null,
  });
}

function uniformSizes(name) {
  if (name === "Camiseta") return ["P", "M", "G", "GG", "EXG"];
  if (name === "Calça") return ["P", "M", "G", "GG", "EXG"];
  if (name === "Colete") return ["P", "M", "G", "GG"];
  if (name === "Jaleco Branco") return ["P", "M", "G"];
  if (name === "Touca Branca") return ["Único"];
  return ["P", "M", "G", "GG", "EXG", "PM", "Único"];
}

function showUniformModal(uniform = null) {
  const current = uniform ?? { name: "Calça", site: COMPLEX_SCOPE, size: "P", quantity: "", unitCost: "", notes: "" };
  openModal({
    title: uniform ? "Editar uniforme" : "Cadastrar uniforme",
    description: "Cadastre cada peça separadamente por unidade e tamanho.",
    body: `<div class="form-grid">
      ${selectField("Peça", "name", [["Calça", "Calça"], ["Camiseta", "Camiseta"], ["Colete", "Colete"], ["Jaleco Branco", "Jaleco Branco"], ["Touca Branca", "Touca Branca"]], current.name)}
      ${selectField("Unidade", "site", UNIT_OPTIONS, current.site || COMPLEX_SCOPE)}
      ${selectField("Tamanho", "size", uniformSizes(current.name).map((size) => [size, size]), current.size)}
      ${formField("Quantidade em estoque", "quantity", current.quantity, { type: "number", min: 0, max: 99999, step: 1, required: true })}
      ${formField("Custo unitário (R$)", "unitCost", current.unitCost ?? "", { type: "number", min: 0, step: "0.01" })}
      ${formField("Observações", "notes", current.notes, { type: "textarea", wide: true })}
    </div>`,
    submitLabel: uniform ? "Salvar alterações" : "Adicionar uniforme",
    onSubmit: "save-uniform",
    onDelete: uniform ? { action: "delete-library", id: uniform.id, label: "Excluir uniforme" } : null,
  });
  const nameField = $("#field-name");
  const sizeField = $("#field-size");
  nameField?.addEventListener("change", () => {
    const sizes = uniformSizes(nameField.value);
    sizeField.innerHTML = sizes.map((size) => `<option value="${escapeAttribute(size)}">${escapeHtml(size)}</option>`).join("");
  });
}

function showUniformMovementModal() {
  if (!state.uniforms.length) throw new Error("Cadastre pelo menos uma peça de uniforme.");
  openModal({
    title: "Novo lançamento de uniforme",
    description: "Registre entrada de mercadorias ou entrega aos colaboradores.",
    body: `<div class="form-grid">
      ${formField("Data", "date", todayKey(), { type: "date", required: true })}
      ${selectField("Tipo", "kind", [["entrada", "Entrada / compra"], ["saída", "Saída / entrega"]], "entrada")}
      ${selectField("Peça e tamanho", "uniformId", [["", "Selecione"], ...state.uniforms.map((item) => [item.id, `${item.name} · ${item.size} · ${item.site || COMPLEX_SCOPE}`])], "", { required: true })}
      ${formField("Quantidade", "quantity", "", { type: "number", min: 1, max: 99999, step: 1, required: true })}
      ${formField("Colaborador / pessoa", "person", "", { placeholder: "Obrigatório em saídas", wide: true })}
      ${formField("Observações", "notes", "", { type: "textarea", wide: true })}
    </div>`,
    submitLabel: "Salvar lançamento",
    onSubmit: "save-uniform-movement",
  });
}

function showVehicleModal(vehicle = null) {
  const current = vehicle ?? { name: "", site: COMPLEX_SCOPE, capacity: "", quantity: "", notes: "" };
  openModal({
    title: vehicle ? "Editar veículo" : "Cadastrar veículo",
    description: "Registre a capacidade para comparar assentos e tamanho da turma.",
    body: `<div class="form-grid">
      ${formField("Identificação do veículo", "name", current.name, { required: true, placeholder: "Ex.: ônibus, van 1" })}
      ${selectField("Unidade responsável", "site", UNIT_OPTIONS, current.site || COMPLEX_SCOPE)}
      ${formField("Assentos por veículo", "capacity", current.capacity, { type: "number", min: 1, max: 100, step: 1, required: true })}
      ${formField("Veículos deste tipo", "quantity", current.quantity, { type: "number", min: 1, max: 99, step: 1, required: true })}
      ${formField("Observações", "notes", current.notes, { type: "textarea", wide: true })}
    </div>`,
    submitLabel: vehicle ? "Salvar alterações" : "Adicionar veículo",
    onSubmit: "save-vehicle",
    onDelete: vehicle ? { action: "delete-library", id: vehicle.id, label: "Excluir veículo" } : null,
  });
}

function showStaffModal(person = null, defaultSite = COMPLEX_SCOPE) {
  const current = person ?? { name: "", role: "", phone: "", notes: "", site: defaultSite };
  openModal({
    title: person ? "Editar colaborador" : "Cadastrar colaborador",
    description: "Cadastre as pessoas que poderão receber lançamentos por dia e turno.",
    body: `<div class="form-grid">
      ${formField("Nome do colaborador", "name", current.name, { required: true, placeholder: "Nome para identificar a equipe", wide: true, autocomplete: "off" })}
      ${selectField("Unidade / eixo de atuação", "site", UNIT_OPTIONS, current.site || COMPLEX_SCOPE)}
      ${formField("Atuação / atividade", "role", current.role, { placeholder: "Ex.: apoio, recepção, trilhas", wide: true })}
      ${formField("Contato", "phone", current.phone, { placeholder: "Opcional", wide: true })}
      ${formField("Observações", "notes", current.notes, { type: "textarea", wide: true })}
    </div>`,
    submitLabel: person ? "Salvar alterações" : "Adicionar colaborador",
    onSubmit: "save-staff",
    onDelete: person ? { action: "delete-library", id: person.id, label: "Excluir colaborador" } : null,
  });
}

function showStaffScheduleModal(entry = null) {
  if (!state.staff.length) throw new Error("Cadastre pelo menos um colaborador antes de lançar uma diária.");
  const current = entry ?? {
    date: state.settings.staffWeekFrom || todayKey(),
    staffId: "",
    shift: "integral",
    signature: "",
  };
  const people = [["", "Selecione o colaborador"], ...state.staff.map((person) => [person.id, person.name])];
  const selectedPerson = state.staff.find((person) => person.id === current.staffId);
  const initialValue = entry && entry.value !== undefined
    ? Number(entry.value)
    : staffShiftValue(selectedPerson?.role, current.shift);
  openModal({
    title: entry ? "Editar lançamento diário" : "Lançar colaborador no dia",
    description: "Cada linha registra uma pessoa em uma data. O valor é calculado automaticamente.",
    body: `<div class="form-grid">
      ${formField("Dia", "date", current.date, { type: "date", required: true })}
      ${selectField("Colaborador", "staffId", people, current.staffId || "", { required: true })}
      ${selectField("Turno", "shift", [["integral", "Integral · 07:00 às 17:00"], ["meio-turno", "1/2 turno da tarde · 13:00 às 17:00"], ["meio-turno-manha", "1/2 turno da manhã · 07:00 às 12:00"]], current.shift, { required: true })}
      ${formField("Valor (R$)", "value", initialValue === null ? "" : initialValue.toFixed(2), { type: "number", min: 0, step: "0.01", help: "Use zero para colaboradores sem remuneração neste lançamento." })}
      <div class="form-group"><button class="button button-outline button-small" type="button" id="zero-staff-value">Zerar valor do lançamento</button></div>
      ${formField("Assinatura", "signature", current.signature || "", { placeholder: "Nome ou rubrica", wide: true })}
      <div class="form-group span-2"><span class="form-note-box">Equipe: R$ 150,00 integral ou R$ 75,00 por 1/2 turno. Motorista: R$ 220,00 integral ou R$ 110,00 por 1/2 turno.</span></div>
    </div>`,
    submitLabel: entry ? "Salvar lançamento" : "Adicionar ao dia",
    onSubmit: "save-staff-schedule",
  });
  const personSelect = $("#field-staffId");
  const shift = $("#field-shift");
  const value = $("#field-value");
  const zeroValue = $("#zero-staff-value");
  const updateValue = () => {
    const person = state.staff.find((item) => item.id === personSelect.value);
    const amount = staffShiftValue(person?.role, shift.value);
    value.value = amount === null ? "" : amount.toFixed(2);
  };
  personSelect.addEventListener("change", updateValue);
  shift.addEventListener("change", updateValue);
  zeroValue?.addEventListener("click", () => {
    value.value = "0.00";
    value.focus();
  });
}

function showFinanceItemModal(item = null, defaultSite = COMPLEX_SCOPE) {
  const current = item ?? { name: "", description: "", designation: "", category: "Produção", quantity: "", unit: "unidade", unitCost: "", site: defaultSite, date: todayKey() };
  const categoryOptions = [["Produção", "Produção"], ["Limpeza e higiene", "Limpeza e higiene"], ["Alimentação", "Alimentação (registro existente)"]];
  if (current.category && !categoryOptions.some(([value]) => value === current.category)) {
    categoryOptions.push([current.category, `${current.category} (registro existente)`]);
  }
  const quantity = Number(item?.quantity ?? item?.perStudent ?? "");
  const total = quantity * Number(current.unitCost || 0);
  openModal({
    title: item ? "Editar lançamento" : "Novo lançamento de consumo",
    description: "Informe a data, o consumo e o valor da despesa.",
    body: `<div class="form-grid">
      ${formField("Descrição", "description", current.description || current.name, { required: true, placeholder: "Ex.: arroz para o lanche", wide: true })}
      ${formField("Denominação / tamanho", "designation", current.designation || "", { placeholder: "Ex.: peça pequena (P) ou peça grande (G)", wide: true })}
      ${selectField("Categoria", "category", categoryOptions, current.category || "Alimentação", { wide: true })}
      <div class="form-group span-2"><span class="form-note-box">Descreva o item ou a despesa com clareza (por exemplo: alimento, utensílio, material ou serviço).</span></div>
      ${formField("Data do lançamento", "date", current.date || "", { type: "date", required: true })}
      ${selectField("Unidade / eixo", "site", UNIT_OPTIONS, current.site || COMPLEX_SCOPE)}
      ${formField("Quantidade", "quantity", quantity || "", { type: "number", min: 0, step: "0.01", required: true })}
      ${selectField("Unidade", "unit", [["unidade", "Unidade"], ["kg", "Kg"], ["litro", "Litro"], ["galão", "Galão"], ["pacote", "Pacote"], ["garrafa", "Garrafa"]], current.unit || "unidade")}
      ${formField("Preço unitário (R$)", "unitCost", current.unitCost, { type: "number", min: 0, step: "0.01", required: true })}
      ${formField("Valor total (R$)", "total", total ? total.toFixed(2) : "0.00", { type: "number", min: 0, step: "0.01", wide: true, readonly: true })}
      <div class="form-group span-2"><span class="form-note-box">O valor total é calculado automaticamente pela quantidade multiplicada pelo valor unitário.</span></div>
    </div>`,
    submitLabel: item ? "Salvar alterações" : "Adicionar lançamento",
    onSubmit: "save-finance-item",
    onDelete: item ? { action: "delete-library", id: item.id, label: "Excluir insumo" } : null,
  });
}

function showDairyTransferModal(transfer = null) {
  const current = transfer ?? {
    date: todayKey(),
    sampleTime: "",
    litersReceived: "",
    litersRejected: 0,
    qualityStatus: "aguardando",
    notes: "",
  };
  const quality = current.qualityTests ?? {};
  const processProductOptions = DAIRY_PROCESS_PRODUCTS.map((product) => [product.id, product.label]);
  const collaboratorOptions = [
    ["", "Selecione o colaborador"],
    ...state.dairy.collaborators.map((person) => [person.name, person.name]),
  ];
  const responsibleOptions = quality.responsible && !state.dairy.collaborators.some((person) => person.name === quality.responsible)
    ? [...collaboratorOptions, [quality.responsible, `${quality.responsible} (registro anterior)`]]
    : collaboratorOptions;
  const verifiedByOptions = quality.verifiedBy && !state.dairy.collaborators.some((person) => person.name === quality.verifiedBy)
    ? [...collaboratorOptions, [quality.verifiedBy, `${quality.verifiedBy} (registro anterior)`]]
    : collaboratorOptions;
  openModal({
    title: transfer ? "Editar recebimento de leite" : "Registrar recebimento de leite",
    description: "Registre a transferência própria da ordenha Jersey para o laticínio.",
    body: `<div class="form-grid">
      ${formField("Data da coleta", "date", current.date, { type: "date", required: true })}
      ${formField("Hora da coleta", "sampleTime", current.sampleTime || "", { type: "time" })}
      ${formField("Litros recebidos", "litersReceived", current.litersReceived, { type: "number", min: 0.01, step: "0.01", required: true })}
      ${formField("Litros rejeitados", "litersRejected", current.litersRejected ?? 0, { type: "number", min: 0, step: "0.01", required: true })}
      ${selectField("Resultado da qualidade", "qualityStatus", [["aguardando", "Aguardando análise"], ["liberado", "Liberado"], ["rejeitado", "Rejeitado"]], current.qualityStatus || "aguardando", { required: true })}
      <div class="form-divider span-2">Análises do leite cru</div>
      ${DAIRY_QUALITY_MEASUREMENTS.map((field) => formField(`${field.label} (${field.unit})`, field.id, quality[field.id] ?? "", { type: "number", step: field.step })).join("")}
      ${DAIRY_QUALITY_RESULTS.map((field) => selectField(field.label, field.id, field.options, quality[field.id] || "nao_avaliado")).join("")}
      <div class="form-divider span-2">Processo técnico e diagnóstico</div>
      ${selectField("Produto / processo", "processProduct", processProductOptions, quality.processProduct || "leite-pasteurizado")}
      ${DAIRY_PROCESS_MEASUREMENTS.map((field) => formField(`${field.label} (${field.unit})`, field.id, quality[field.id] ?? "", { type: "number", step: field.step })).join("")}
      ${selectField("Responsável pela análise", "responsible", responsibleOptions, quality.responsible || "")}
      ${selectField("Conferido / verificado por", "verifiedBy", verifiedByOptions, quality.verifiedBy || "")}
      ${formField("Observações / referência da medição", "notes", current.notes, { wide: true, placeholder: "Ex.: medidor da tubulação, tanque ou observações adicionais" })}
      <div class="form-group span-2"><span class="form-note-box">Preencha os resultados conforme a ficha. Os valores de referência impressos não são impostos como limites; a liberação é selecionada manualmente. Somente leite liberado entra no estoque disponível e no cálculo do custo mensal por litro.</span></div>
    </div>`,
    submitLabel: transfer ? "Salvar recebimento" : "Registrar recebimento",
    onSubmit: "save-dairy-transfer",
    wide: true,
  });
  if (transfer) editIdInModal(transfer.id);
}

function showDairyCollaboratorModal(person = null) {
  const current = person ?? { name: "", role: "", notes: "" };
  openModal({
    title: person ? "Editar colaborador do Laticínio" : "Cadastrar colaborador do Laticínio",
    description: "Cadastre pessoas que podem responder pela análise ou conferência do leite.",
    body: `<div class="form-grid">
      ${formField("Nome", "name", current.name, { required: true, wide: true })}
      ${formField("Função", "role", current.role || "", { placeholder: "Ex.: responsável pela análise", wide: true })}
      ${formField("Observações", "notes", current.notes || "", { type: "textarea", wide: true })}
    </div>`,
    submitLabel: person ? "Salvar alterações" : "Cadastrar colaborador",
    onSubmit: "save-dairy-collaborator",
    onDelete: person ? { action: "delete-dairy-collaborator", id: person.id, label: "Excluir colaborador do Laticínio" } : null,
  });
  if (person) editIdInModal(person.id);
}

function showDairyCostModal(entry = null) {
  const current = entry ?? {
    date: todayKey(),
    centerId: "herd",
    category: "Alimentação",
    description: "",
    amount: "",
  };
  const centers = DAIRY_EXPENSE_CENTERS.map((center) => [
    center.id,
    `${center.code} · ${center.name}`,
  ]);
  openModal({
    title: entry ? "Editar despesa do CASE AGRO" : "Lançar despesa do CASE AGRO",
    description: "Registre despesas da pecuária leiteira, custos comuns do laticínio ou apoio.",
    body: `<div class="form-grid">
      ${formField("Data", "date", current.date, { type: "date", required: true })}
      ${selectField("Centro de custo", "centerId", centers, current.centerId || "herd", { required: true })}
      ${selectField("Categoria", "category", [["Alimentação", "Alimentação do rebanho"], ["Sanidade", "Sanidade e medicamentos"], ["Mão de obra", "Mão de obra"], ["Energia e água", "Energia e água"], ["Qualidade e higienização", "Qualidade e higienização"], ["Manutenção", "Manutenção"], ["Expedição", "Expedição e logística"], ["Outros", "Outros"]], current.category || "Outros", { wide: true })}
      ${formField("Descrição", "description", current.description, { required: true, wide: true, placeholder: "Ex.: silagem, reagentes, higienização CIP" })}
      ${formField("Valor (R$)", "amount", current.amount, { type: "number", min: 0.01, step: "0.01", required: true, wide: true })}
      <div class="form-group span-2"><span class="form-note-box">Os custos diretos das linhas 2.02 a 2.05 são informados nos lotes de fabricação. Os custos comuns dos centros 2.01 e 3.01 ainda não são rateados automaticamente.</span></div>
    </div>`,
    submitLabel: entry ? "Salvar despesa" : "Lançar despesa",
    onSubmit: "save-dairy-cost",
  });
  if (entry) editIdInModal(entry.id);
}

function showDairyBatchModal(batch = null) {
  const defaultLine = batch?.productLine || DAIRY_PRODUCTS[0].id;
  const defaultProductName = DAIRY_PRODUCTS.find((product) => product.id === defaultLine)?.name || "";
  const current = batch ?? {
    date: todayKey(),
    batchCode: "",
    productLine: defaultLine,
    productName: "",
    milkEquivalentLiters: "",
    outputQuantity: "",
    outputUnit: defaultLine === "pasteurized" ? "L" : defaultLine === "yogurt" ? "unidade" : "kg",
    ingredientsCost: 0,
    packagingCost: 0,
    laborCost: 0,
    energyCost: 0,
    otherCost: 0,
    notes: "",
  };
  openModal({
    title: batch ? "Editar lote de fabricação" : "Registrar lote de fabricação",
    description: "Informe o leite equivalente usado e os custos diretos deste lote.",
    body: `<div class="form-grid">
      ${formField("Data de fabricação", "date", current.date, { type: "date", required: true })}
      ${formField("Código do lote", "batchCode", current.batchCode, { placeholder: "Opcional" })}
      ${selectField("Centro de custo / linha", "productLine", DAIRY_PRODUCTS.map((product) => [product.id, `${DAIRY_COST_CENTERS.find((center) => center.id === product.centerId)?.code} · ${product.name}`]), current.productLine, { required: true })}
      ${formField("Produto / variedade", "productName", current.productName || "", { placeholder: defaultProductName })}
      ${formField("Leite equivalente utilizado (L)", "milkEquivalentLiters", current.milkEquivalentLiters, { type: "number", min: 0.01, step: "0.01", required: true })}
      ${formField("Quantidade produzida", "outputQuantity", current.outputQuantity, { type: "number", min: 0.01, step: "0.01", required: true })}
      ${selectField("Unidade de produção", "outputUnit", [["L", "Litros"], ["kg", "Quilos"], ["unidade", "Unidades"]], current.outputUnit || "kg", { required: true })}
      <div class="form-divider span-2">Custos diretos do lote (R$)</div>
      ${formField("Ingredientes / insumos", "ingredientsCost", current.ingredientsCost ?? 0, { type: "number", min: 0, step: "0.01", required: true })}
      ${formField("Embalagens e rótulos", "packagingCost", current.packagingCost ?? 0, { type: "number", min: 0, step: "0.01", required: true })}
      ${formField("Mão de obra direta", "laborCost", current.laborCost ?? 0, { type: "number", min: 0, step: "0.01", required: true })}
      ${formField("Energia / processamento", "energyCost", current.energyCost ?? 0, { type: "number", min: 0, step: "0.01", required: true })}
      ${formField("Outros custos diretos", "otherCost", current.otherCost ?? 0, { type: "number", min: 0, step: "0.01", required: true })}
      ${formField("Observações / perdas / coprodutos", "notes", current.notes, { wide: true, placeholder: "Para manteiga, informe o leite equivalente ao creme utilizado." })}
      <div class="form-group span-2"><span class="form-note-box">O custo do leite é calculado com os custos mensais da pecuária leiteira. Os campos acima compõem o custo direto do lote. Custos comuns aguardam critério de rateio.</span></div>
    </div>`,
    submitLabel: batch ? "Salvar lote" : "Registrar lote",
    onSubmit: "save-dairy-batch",
  });
  if (batch) editIdInModal(batch.id);
}

function showUtilityEstimateModal(estimate = null) {
  const current = estimate ?? {
    site: CASE_UNITS[0].name,
    period: "",
    students: "",
    turns: "",
    energy: { consumption: "", cost: "" },
    water: { consumption: "", cost: "" },
    sewage: { cost: "" },
    method: "",
  };
  openModal({
    title: estimate ? "Editar estimativa de consumo" : "Nova estimativa de consumo",
    description: "Informe os maiores valores estimados para o consumo de energia, água e esgoto deste evento e unidade.",
    body: `<div class="form-grid">
      ${selectField("Unidade / eixo", "site", UNIT_OPTIONS, current.site || CASE_UNITS[0].name, { required: true })}
      ${formField("Período do evento", "period", current.period, { required: true, placeholder: "Ex.: 10 a 25 de novembro de 2026" })}
      ${formField("Alunos atendidos", "students", current.students, { type: "number", min: 1, step: 1, required: true })}
      ${formField("Turnos do evento", "turns", current.turns ?? "", { type: "number", min: 0, step: 1 })}
      ${formField("Energia · consumo máximo estimado (kWh)", "energyConsumption", current.energy.consumption ?? current.energy.consumptionMax ?? "", { type: "number", min: 0, step: "0.01", required: true })}
      ${formField("Energia · custo máximo estimado (R$)", "energyCost", current.energy.cost ?? current.energy.costMax ?? "", { type: "number", min: 0, step: "0.01", required: true })}
      ${formField("Água · consumo máximo estimado (m³)", "waterConsumption", current.water.consumption ?? current.water.consumptionMax ?? "", { type: "number", min: 0, step: "0.01", required: true })}
      ${formField("Água · custo máximo estimado (R$)", "waterCost", current.water.cost ?? current.water.costMax ?? "", { type: "number", min: 0, step: "0.01", required: true })}
      ${formField("Esgoto · custo máximo estimado (R$)", "sewageCost", current.sewage.cost ?? current.sewage.costMax ?? "", { type: "number", min: 0, step: "0.01", required: true })}
      ${formField("Origem / premissas da estimativa", "method", current.method, { type: "textarea", wide: true, placeholder: "Ex.: estimativa por fotos e premissas de uso; não é leitura de medidor ou fatura." })}
    </div>`,
    submitLabel: estimate ? "Salvar alterações" : "Salvar estimativa",
    onSubmit: "save-utility-estimate",
    onDelete: estimate ? { action: "delete-utility-estimate", id: estimate.id, label: "Excluir estimativa" } : null,
    wide: true,
  });
}

function showFiscalNoteModal(note = null) {
  const financeItemOptions = [
    ["", "Sem vínculo com lançamento"],
    ...state.financeItems.map((item) => [item.id, `${item.date ? formatDate(item.date) : "Sem data"} · ${item.description || item.name}`]),
  ];
  openModal({
    title: note ? "Editar nota fiscal" : "Cadastrar nota fiscal",
    description: note ? "Atualize os dados da nota. Selecione outro arquivo apenas se quiser substituí-lo." : "Registre os dados da nota e anexe o arquivo PDF ou uma imagem.",
    body: `<div class="form-grid">
      ${formField("Fornecedor", "supplier", note?.supplier || "", { required: true, wide: true })}
      ${formField("Número da nota", "invoiceNumber", note?.invoiceNumber || "", { required: true })}
      ${formField("Data de emissão", "date", note?.date || todayKey(), { type: "date", required: true })}
      ${formField("Valor total (R$)", "amount", note ? String(note.amount) : "", { placeholder: "Ex.: 1.000,00", required: true, help: "Aceita valores com ponto ou vírgula." })}
      ${selectField("Lançamento financeiro relacionado", "financeItemId", financeItemOptions, note?.financeItemId || "")}
      <div class="form-group span-2"><label for="field-invoiceFile">Arquivo da nota (PDF ou imagem)</label><input class="field-input" id="field-invoiceFile" name="invoiceFile" type="file" accept="application/pdf,image/*,.pdf,.jpg,.jpeg,.png,.heic,.heif,.webp" ${note ? "" : "required"}><small class="metric-caption">${note ? `Arquivo atual: ${escapeHtml(note.name)}. Selecione outro arquivo somente para substituí-lo.` : "Anexe o PDF ou uma foto da nota para consultar posteriormente."}</small></div>
    </div>`,
    submitLabel: note ? "Salvar alterações" : "Salvar nota fiscal",
    onSubmit: "save-fiscal-note",
    wide: true,
  });
}

function editIdInModal(id) {
  $("#modal-form").dataset.recordId = id;
}

function closeModal() {
  const modal = $("#app-modal");
  if (typeof modal.close === "function" && modal.open) modal.close();
  else modal.removeAttribute("open");
  $("#modal-content").replaceChildren();
}

function handleSubmit(event) {
  const form = event.target.closest("#modal-form");
  if (!form) return;
  event.preventDefault();
  const data = readFormValues(form);
  const handler = form.closest("#modal-content").dataset.submit;
  if (handler === "save-fiscal-note") {
    const submitButton = form.querySelector('button[type="submit"]');
    submitButton.disabled = true;
    saveFiscalNote(data, form.dataset.recordId).catch((error) => {
      notify(error.message || "Não foi possível salvar a nota fiscal.", true);
      if (submitButton.isConnected) submitButton.disabled = false;
    });
    return;
  }
  if (handler === "save-utility-estimate") {
    try {
      saveUtilityEstimate(data, form.dataset.recordId);
    } catch (error) {
      notify(error.message || "Não foi possível salvar a estimativa.", true);
    }
    return;
  }
  try {
    const handlers = {
      "save-visit": saveVisit,
      "save-program-schedule": saveProgramSchedule,
      "save-maintenance": saveMaintenance,
      "save-school": saveSchool,
      "save-space": saveSpace,
      "save-equipment": saveEquipment,
      "save-uniform": saveUniform,
      "save-uniform-movement": saveUniformMovement,
      "save-vehicle": saveVehicle,
      "save-staff": saveStaff,
      "save-staff-schedule": saveStaffSchedule,
      "save-finance-item": saveFinanceItem,
      "save-dairy-transfer": saveDairyTransfer,
      "save-dairy-cost": saveDairyCost,
      "save-dairy-batch": saveDairyBatch,
      "save-dairy-collaborator": saveDairyCollaborator,
    };
    const save = handlers[handler];
    if (!save) throw new Error("Este tipo de cadastro não pode ser salvo.");
    save(data, form.dataset.recordId);
  } catch (error) {
    notify(error.message || "Não foi possível salvar o cadastro.", true);
  }
}

function saveMaintenance(data, id) {
  const record = {
    id: id || uid(),
    title: String(data.title || "").trim(),
    site: data.site,
    space: String(data.space || "").trim(),
    dueDate: data.dueDate,
    status: data.status,
    assignee: data.assignee || "",
    notes: String(data.notes || "").trim(),
  };
  if (!record.title) throw new Error("Informe o nome da demanda.");
  const existing = state.maintenance.find((item) => item.id === id);
  if (existing) Object.assign(existing, record);
  else state.maintenance.push(record);
  persist();
  closeModal();
  renderPage(activePage);
  notify(existing ? "Demanda atualizada." : "Demanda de manutenção lançada.");
}

function saveSchool(data, id) {
  const record = {
    id: id || uid(),
    name: String(data.name || "").trim(),
    address: String(data.address || "").trim(),
    phone: String(data.phone || "").trim(),
    distanceViver: Number(data.distanceViver) || "",
    distanceIlha: Number(data.distanceIlha) || "",
    notes: String(data.notes || "").trim(),
  };
  if (!record.name) throw new Error("Informe o nome da escola.");
  const existing = state.schools.find((item) => item.id === id);
  if (existing) Object.assign(existing, record);
  else state.schools.push(record);
  persist();
  closeModal();
  renderPage(activePage);
  notify(existing ? "Cadastro da escola atualizado." : "Escola adicionada à biblioteca.");
}

function saveSpace(data, id) {
  const record = { id: id || uid(), name: String(data.name || "").trim(), site: data.site, notes: String(data.notes || "").trim() };
  if (!record.name) throw new Error("Informe o nome do espaço.");
  const existing = state.spaces.find((item) => item.id === id);
  if (existing) Object.assign(existing, record);
  else state.spaces.push(record);
  persist();
  closeModal();
  renderPage(activePage);
  notify(existing ? "Espaço atualizado." : "Espaço adicionado à biblioteca.");
}

function saveEquipment(data, id) {
  const quantity = Number(data.quantity);
  if (!Number.isInteger(quantity) || quantity < 0) throw new RangeError("Informe uma quantidade inteira igual ou maior que zero.");
  const record = { id: id || uid(), name: String(data.name || "").trim(), site: data.site, quantity, condition: String(data.condition || "").trim(), notes: String(data.notes || "").trim() };
  if (!record.name) throw new Error("Informe o nome do equipamento.");
  const existing = state.equipment.find((item) => item.id === id);
  if (existing) Object.assign(existing, record);
  else state.equipment.push(record);
  persist();
  closeModal();
  renderPage(activePage);
  notify(existing ? "Equipamento atualizado." : "Equipamento adicionado à biblioteca.");
}

function saveUniform(data, id) {
  const quantity = Number(data.quantity);
  if (!Number.isInteger(quantity) || quantity < 0) throw new RangeError("Informe uma quantidade inteira igual ou maior que zero.");
  const unitCost = data.unitCost === "" ? "" : Number(data.unitCost);
  if (unitCost !== "" && (!Number.isFinite(unitCost) || unitCost < 0)) throw new RangeError("Informe um custo unitário válido, igual ou maior que zero.");
  const record = {
    id: id || uid(),
    name: String(data.name || "").trim(),
    site: data.site,
    size: String(data.size || "").trim(),
    quantity,
    unitCost,
    notes: String(data.notes || "").trim(),
  };
  if (!record.name || !record.size) throw new Error("Informe a peça e o tamanho.");
  const existing = state.uniforms.find((item) => item.id === id);
  if (existing) Object.assign(existing, record);
  else state.uniforms.push(record);
  persist();
  closeModal();
  renderPage(activePage);
  notify(existing ? "Uniforme atualizado." : "Uniforme cadastrado.");
}

function saveUniformMovement(data) {
  const quantity = Number(data.quantity);
  const uniform = state.uniforms.find((item) => item.id === data.uniformId);
  if (!uniform) throw new Error("Selecione uma peça de uniforme.");
  if (!Number.isInteger(quantity) || quantity < 1) throw new RangeError("Informe uma quantidade inteira maior que zero.");
  if (data.kind === "saída" && quantity > Number(uniform.quantity || 0)) {
    throw new RangeError(`Estoque insuficiente. Há ${Number(uniform.quantity || 0)} unidade(s) de ${uniform.name} tamanho ${uniform.size}.`);
  }
  if (data.kind === "saída" && !String(data.person || "").trim()) {
    throw new Error("Informe a pessoa que recebeu o uniforme.");
  }
  uniform.quantity = Number(uniform.quantity || 0) + (data.kind === "entrada" ? quantity : -quantity);
  state.uniformTransactions.push({
    id: uid(),
    date: data.date,
    kind: data.kind,
    uniformId: uniform.id,
    quantity,
    person: String(data.person || "").trim(),
    notes: String(data.notes || "").trim(),
  });
  persist();
  closeModal();
  renderLibrary();
  notify(data.kind === "entrada" ? "Entrada registrada no estoque." : "Saída registrada no estoque.");
}

function saveVehicle(data, id) {
  const capacity = Number(data.capacity);
  const quantity = Number(data.quantity);
  if (!Number.isInteger(capacity) || capacity < 1 || !Number.isInteger(quantity) || quantity < 1) {
    throw new RangeError("Informe uma capacidade e uma quantidade inteira maiores que zero.");
  }
  const record = { id: id || uid(), name: String(data.name || "").trim(), site: data.site, capacity, quantity, notes: String(data.notes || "").trim() };
  if (!record.name) throw new Error("Informe o nome do veículo.");
  const existing = state.vehicles.find((item) => item.id === id);
  if (existing) Object.assign(existing, record);
  else state.vehicles.push(record);
  persist();
  closeModal();
  renderPage(activePage);
  notify(existing ? "Veículo atualizado." : "Veículo adicionado à biblioteca.");
}

function saveVehicleOperatingCosts() {
  const parameters = {
    dieselPricePerLiter: Number($("#vehicle-cost-diesel").value),
    kilometersPerLiter: Number($("#vehicle-cost-efficiency").value),
    tireCostPerKm: Number($("#vehicle-cost-tires").value),
    oilAndFiltersCostPerKm: Number($("#vehicle-cost-oil").value),
    mechanicalMaintenanceCostPerKm: Number($("#vehicle-cost-mechanics").value),
  };
  if (!Number.isFinite(parameters.dieselPricePerLiter) || parameters.dieselPricePerLiter <= 0
    || !Number.isFinite(parameters.kilometersPerLiter) || parameters.kilometersPerLiter <= 0
    || ![parameters.tireCostPerKm, parameters.oilAndFiltersCostPerKm, parameters.mechanicalMaintenanceCostPerKm].every((cost) => Number.isFinite(cost) && cost >= 0)) {
    throw new RangeError("Informe valores válidos; o consumo médio deve ser maior que zero.");
  }
  state.settings.vehicleOperatingCosts = parameters;
  persist();
  renderLibrary();
  notify("Parâmetros de custo dos veículos salvos.");
}

function saveStaff(data, id) {
  const record = { id: id || uid(), name: String(data.name || "").trim(), site: data.site || COMPLEX_SCOPE, role: String(data.role || "").trim(), phone: String(data.phone || "").trim(), notes: String(data.notes || "").trim() };
  if (!record.name) throw new Error("Informe o nome do colaborador.");
  const existing = state.staff.find((item) => item.id === id);
  if (existing) Object.assign(existing, record);
  else state.staff.push(record);
  persist();
  closeModal();
  renderPage(activePage);
  notify(existing ? "Colaborador atualizado." : "Colaborador adicionado à biblioteca.");
}

function saveStaffSchedule(data, id) {
  const person = state.staff.find((item) => item.id === data.staffId);
  if (!person) throw new Error("Selecione um colaborador cadastrado.");
  if (!parseDate(data.date)) throw new Error("Informe um dia válido para o lançamento.");
  if (data.date < state.settings.staffWeekFrom || data.date > state.settings.staffWeekTo) {
    throw new Error("O dia do lançamento precisa estar dentro do período semanal selecionado.");
  }
  const value = data.value === undefined || data.value === ""
    ? staffShiftValue(person.role, data.shift)
    : Number(data.value);
  if (!Number.isFinite(value) || value < 0) throw new RangeError("Informe um valor igual ou maior que zero.");
  const record = {
    id: id || uid(),
    date: data.date,
    staffId: person.id,
    staffName: person.name,
    role: person.role || "",
    shift: data.shift,
    value,
    signature: String(data.signature || "").trim(),
  };
  assertUniqueStaffSchedule(state.staffSchedules, record, id);
  const existing = state.staffSchedules.find((item) => item.id === id);
  if (existing) Object.assign(existing, record);
  else state.staffSchedules.push(record);
  persist();
  closeModal();
  renderLibrary();
  notify(existing ? "Lançamento diário atualizado." : "Lançamento diário adicionado.");
}

function applyStaffWeek() {
  const from = $("#staff-week-from").value;
  const start = parseDate(from);
  if (!start) throw new Error("Informe a segunda-feira da semana.");
  start.setHours(12, 0, 0, 0);
  if (start.getDay() !== 1) throw new Error("A semana deve começar em uma segunda-feira.");
  const end = new Date(start);
  end.setDate(end.getDate() + 4);
  const to = dateKey(end);
  state.settings.staffWeekFrom = from;
  state.settings.staffWeekTo = to;
  persist();
  renderLibrary();
}

function closeStaffWeek() {
  const from = state.settings.staffWeekFrom || currentWeekRange().from;
  const to = state.settings.staffWeekTo || currentWeekRange().to;
  const totals = staffScheduleTotalsByPerson(state.staffSchedules, from, to);
  if (!totals.length) throw new Error("Não há lançamentos nesta semana para fechar.");
  const existing = (state.closedStaffWeeks || []).find((week) => week.from === from && week.to === to);
  if (existing) throw new Error("Esta semana já está fechada.");
  const closedWeek = {
    from,
    to,
    closedAt: todayKey(),
    total: staffScheduleTotal(state.staffSchedules, from, to),
    payments: totals.map((person) => ({
      staffId: person.staffId,
      staffName: person.staffName,
      days: person.days,
      value: person.value,
    })),
  };
  state.closedStaffWeeks.push(closedWeek);
  persist();
  renderLibrary();
  notify("Semana fechada e total consolidado para pagamento.");
  printStaffPayment(closedWeek);
}

function printStaffPayment(week) {
  if (!week) return;
  const paymentRows = (week.payments || []).map((payment) => `
    <tr>
      <td>${escapeHtml(payment.staffName)}</td>
      <td>${Number(payment.days || 0)} dia(s)</td>
      <td>${escapeHtml(formatCurrency(Number(payment.value || 0)))}</td>
    </tr>`).join("");
  $("#print-document").innerHTML = `
    <div class="print-cover">
      <div class="print-kicker">CASE VIVER · FECHAMENTO SEMANAL</div>
      <h1>Relatório para pagamento</h1>
      <div class="print-facts">
        <span><strong>Período</strong>${escapeHtml(formatDate(week.from))} a ${escapeHtml(formatDate(week.to))}</span>
        <span><strong>Data do fechamento</strong>${escapeHtml(formatDate(week.closedAt))}</span>
        <span><strong>Total geral</strong>${escapeHtml(formatCurrency(Number(week.total || 0)))}</span>
      </div>
      <table class="print-table">
        <thead><tr><th>Colaborador</th><th>Comparecimentos</th><th>Total a pagar</th></tr></thead>
        <tbody>${paymentRows}</tbody>
        <tfoot><tr><th colspan="2">TOTAL DA SEMANA</th><th>${escapeHtml(formatCurrency(Number(week.total || 0)))}</th></tr></tfoot>
      </table>
      <footer>Fechamento administrativo · documento exclusivo para pagamento</footer>
    </div>`;
  const cleanup = () => {
    document.body.classList.remove("individual-print");
    $("#print-document").replaceChildren();
    window.removeEventListener("afterprint", cleanup);
  };
  document.body.classList.add("individual-print");
  window.addEventListener("afterprint", cleanup, { once: true });
  window.print();
  window.setTimeout(cleanup, 3000);
}

function saveFinanceItem(data, id) {
  const unitCost = Number(data.unitCost);
  const quantity = Number(data.quantity);
  if (!Number.isFinite(unitCost) || unitCost < 0 || !Number.isFinite(quantity) || quantity < 0) {
    throw new RangeError("Preço e quantidade devem ser números iguais ou maiores que zero.");
  }
  const date = String(data.date || "");
  const parsedDate = parseDate(date);
  if (!parsedDate || dateKey(parsedDate) !== date) throw new Error("Informe uma data válida para o lançamento.");
  const description = String(data.description || "").trim();
  const record = { id: id || uid(), name: description, description, designation: String(data.designation || "").trim(), category: String(data.category || "Produção"), date, quantity, perStudent: quantity, unit: String(data.unit || "").trim(), unitCost, total: quantity * unitCost, site: data.site || COMPLEX_SCOPE };
  if (!record.description || !record.unit) throw new Error("Informe a descrição e a unidade.");
  const existing = state.financeItems.find((item) => item.id === id);
  if (existing) Object.assign(existing, record);
  else state.financeItems.push(record);
  persist();
  closeModal();
  renderPage(activePage);
  notify(existing ? "Lançamento atualizado." : "Custo efetivo lançado.");
}

function saveDairyTransfer(data, id) {
  const litersReceived = Number(data.litersReceived);
  const litersRejected = Number(data.litersRejected);
  if (!dairyMonth(data.date) || !Number.isFinite(litersReceived) || litersReceived <= 0) {
    throw new RangeError("Informe uma data e um volume recebido maior que zero.");
  }

  if (!Number.isFinite(litersRejected) || litersRejected < 0 || litersRejected > litersReceived) {
    throw new RangeError("O volume rejeitado deve estar entre zero e os litros recebidos.");
  }
  if (!["aguardando", "liberado", "rejeitado"].includes(data.qualityStatus)) {
    throw new Error("Selecione uma situação de qualidade válida.");
  }
  const record = {
    id: id || uid(),
    date: data.date,
    sampleTime: String(data.sampleTime || "").trim(),
    litersReceived,
    litersRejected,
    qualityStatus: data.qualityStatus,
    qualityTests: normalizeDairyQuality(data),
    notes: String(data.notes || "").trim(),
  };
  const transfers = state.dairy.milkTransfers.filter((transfer) => transfer.id !== id);
  transfers.push(record);
  validateMilkBalance(transfers, state.dairy.productionBatches);
  state.dairy.milkTransfers = transfers;
  if (!persist()) return;
  closeModal();
  renderPage(activePage);
  notify(id ? "Recebimento de leite atualizado." : "Recebimento de leite registrado.");
}

function saveDairyCollaborator(data, id) {
  const name = String(data.name || "").trim();
  if (!name) throw new RangeError("Informe o nome do colaborador do Laticínio.");
  const record = {
    id: id || uid(),
    name,
    role: String(data.role || "").trim(),
    notes: String(data.notes || "").trim(),
  };
  const existing = state.dairy.collaborators.find((person) => person.id === id);
  if (existing) Object.assign(existing, record);
  else state.dairy.collaborators.push(record);
  if (!persist()) return;
  closeModal();
  renderPage(activePage);
  notify(existing ? "Colaborador do Laticínio atualizado." : "Colaborador do Laticínio cadastrado.");
}

function saveDairyCost(data, id) {
  const amount = Number(data.amount);
  if (!dairyMonth(data.date) || !Number.isFinite(amount) || amount <= 0) {
    throw new RangeError("Informe uma data e um valor maior que zero.");
  }
  if (!DAIRY_EXPENSE_CENTERS.some((center) => center.id === data.centerId)) {
    throw new Error("Selecione um centro de custo válido para esta despesa.");
  }
  const record = {
    id: id || uid(),
    date: data.date,
    centerId: data.centerId,
    category: String(data.category || "Outros").trim(),
    description: String(data.description || "").trim(),
    amount,
  };
  if (!record.description) throw new Error("Informe a descrição da despesa.");
  const existing = state.dairy.costEntries.find((entry) => entry.id === id);
  if (existing) Object.assign(existing, record);
  else state.dairy.costEntries.push(record);
  if (!persist()) return;
  closeModal();
  renderPage(activePage);
  notify(id ? "Despesa do CASE AGRO atualizada." : "Despesa do CASE AGRO registrada.");
}

function saveDairyBatch(data, id) {
  const milkEquivalentLiters = Number(data.milkEquivalentLiters);
  const outputQuantity = Number(data.outputQuantity);
  const costs = Object.fromEntries(["ingredientsCost", "packagingCost", "laborCost", "energyCost", "otherCost"]
    .map((field) => [field, Number(data[field])]));
  if (!dairyMonth(data.date) || !Number.isFinite(milkEquivalentLiters) || milkEquivalentLiters <= 0) {
    throw new RangeError("Informe uma data e um volume de leite equivalente maior que zero.");
  }
  if (!Number.isFinite(outputQuantity) || outputQuantity <= 0) {
    throw new RangeError("A quantidade produzida deve ser maior que zero.");
  }
  if (!DAIRY_PRODUCTS.some((product) => product.id === data.productLine)) {
    throw new Error("Selecione uma linha de produção válida.");
  }
  if (!["L", "kg", "unidade"].includes(data.outputUnit)) {
    throw new Error("Selecione uma unidade de produção válida.");
  }
  if (Object.values(costs).some((amount) => !Number.isFinite(amount) || amount < 0)) {
    throw new RangeError("Os custos diretos devem ser valores iguais ou maiores que zero.");
  }
  const product = DAIRY_PRODUCTS.find((entry) => entry.id === data.productLine);
  const record = {
    id: id || uid(),
    date: data.date,
    batchCode: String(data.batchCode || "").trim(),
    productLine: product.id,
    productName: String(data.productName || "").trim() || product.name,
    milkEquivalentLiters,
    outputQuantity,
    outputUnit: data.outputUnit,
    ...costs,
    notes: String(data.notes || "").trim(),
  };
  const batches = state.dairy.productionBatches.filter((batch) => batch.id !== id);
  batches.push(record);
  validateMilkBalance(state.dairy.milkTransfers, batches);
  state.dairy.productionBatches = batches;
  if (!persist()) return;
  closeModal();
  renderPage(activePage);
  notify(id ? "Lote de fabricação atualizado." : "Lote de fabricação registrado.");
}

function deleteDairyRecord(collection, id, label) {
  const nextRecords = state.dairy[collection].filter((record) => record.id !== id);
  if (nextRecords.length === state.dairy[collection].length || !confirmAction(`Excluir ${label}?`)) return;
  if (collection === "milkTransfers") {
    validateMilkBalance(nextRecords, state.dairy.productionBatches);
  }
  state.dairy[collection] = nextRecords;
  if (!persist()) return;
  renderPage(activePage);
  notify(`${label.charAt(0).toUpperCase()}${label.slice(1)} excluído.`);
}

function saveUtilityEstimate(data, id) {
  const turns = data.turns === "" ? 0 : Number(data.turns);
  const estimate = {
    id: id || uid(),
    site: String(data.site || "").trim(),
    period: String(data.period || "").trim(),
    students: Number(data.students),
    turns,
    method: String(data.method || "").trim(),
    energy: {
      consumption: Number(data.energyConsumption),
      unit: "kWh",
      cost: Number(data.energyCost),
    },
    water: {
      consumption: Number(data.waterConsumption),
      unit: "m³",
      cost: Number(data.waterCost),
    },
    sewage: {
      cost: Number(data.sewageCost),
    },
  };
  if (!estimate.site || !estimate.period) throw new Error("Informe a unidade e o período do evento.");
  if (!Number.isInteger(estimate.turns) || estimate.turns < 0) throw new RangeError("Informe uma quantidade de turnos válida.");
  summarizeUtilityCosts(estimate);
  const index = state.utilityEstimates.findIndex((item) => item.id === id);
  if (index >= 0) state.utilityEstimates[index] = estimate;
  else state.utilityEstimates.unshift(estimate);
  persist();
  closeModal();
  renderPage(activePage);
  notify(index >= 0 ? "Estimativa atualizada." : "Estimativa cadastrada.");
}

function deleteUtilityEstimate(id) {
  const estimate = state.utilityEstimates.find((item) => item.id === id);
  if (!estimate || !confirmAction(`Excluir a estimativa de ${estimate.site} do período ${estimate.period}?`)) return;
  state.utilityEstimates = state.utilityEstimates.filter((item) => item.id !== id);
  persist();
  closeModal();
  renderPage(activePage);
  notify("Estimativa excluída.");
}

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("Não foi possível ler o arquivo selecionado."));
    reader.readAsDataURL(file);
  });
}

async function saveFiscalNote(data, id = "") {
  const file = data.invoiceFile;
  const existingNote = id ? state.fiscalNotes.find((item) => item.id === id) : null;
  if (id && !existingNote) throw new Error("Nota fiscal não encontrada.");
  const hasNewFile = file instanceof File && file.size > 0;
  if (!hasNewFile && !existingNote) throw new Error("Selecione o arquivo da nota fiscal.");
  let fileMetadata = {};
  if (hasNewFile) {
    const fileName = file.name.toLocaleLowerCase("pt-BR");
    const isPdf = file.type === "application/pdf" || fileName.endsWith(".pdf");
    const isImage = file.type.startsWith("image/") || /\.(?:jpe?g|png|heic|heif|webp)$/.test(fileName);
    if (!isPdf && !isImage) throw new Error("O arquivo da nota fiscal deve ser PDF ou imagem.");
    fileMetadata = {
      name: file.name,
      size: file.size,
      type: isPdf ? "pdf" : "image",
      dataUrl: await readFileAsDataUrl(file),
    };
  }
  const supplier = String(data.supplier || "").trim();
  const invoiceNumber = String(data.invoiceNumber || "").trim();
  const date = String(data.date || "");
  const parsedDate = parseDate(date);
  const amount = parseCurrency(data.amount);
  if (!supplier || !invoiceNumber) throw new Error("Informe o fornecedor e o número da nota fiscal.");
  if (!parsedDate || dateKey(parsedDate) !== date) throw new Error("Informe uma data de emissão válida.");
  if (!Number.isFinite(amount) || amount < 0) throw new RangeError("Informe um valor válido igual ou maior que zero.");
  const linkedItem = state.financeItems.find((item) => item.id === data.financeItemId);
  if (data.financeItemId && !linkedItem) throw new Error("O lançamento financeiro selecionado não foi encontrado.");
  const note = {
    ...(existingNote || {}),
    id: existingNote?.id || uid(),
    supplier,
    invoiceNumber,
    date,
    amount,
    financeItemId: linkedItem?.id || "",
    financeDescription: linkedItem?.description || linkedItem?.name || "",
    ...fileMetadata,
  };
  await saveDocumentFile(note);
  if (existingNote) state.fiscalNotes = state.fiscalNotes.map((item) => item.id === id ? note : item);
  else state.fiscalNotes.unshift(note);
  persist();
  closeModal();
  renderPage(activePage);
  notify(existingNote ? "Nota fiscal atualizada." : "Nota fiscal cadastrada.");
}

async function deleteFiscalNote(id) {
  const note = state.fiscalNotes.find((item) => item.id === id);
  if (!note || !confirmAction(`Excluir a nota fiscal ${note.invoiceNumber} de ${note.supplier}?`)) return;
  await deleteDocumentFile(note.id);
  state.fiscalNotes = state.fiscalNotes.filter((item) => item.id !== id);
  persist();
  renderPage(activePage);
  notify("Nota fiscal excluída.");
}

function confirmAction(message) {
  return window.confirm(message);
}

function deleteVisit(id) {
  const record = state.visits.find((item) => item.id === id);
  if (!record || !confirmAction(`Excluir a visitação de ${getSchoolName(record)}? Os horários da equipe voltarão a ficar livres no planejamento.`)) return;
  state.visits = state.visits.filter((item) => item.id !== id);
  persist();
  closeModal();
  renderPage(activePage);
  notify("Visitação excluída.");
}

function deleteMaintenance(id) {
  const record = state.maintenance.find((item) => item.id === id);
  if (!record || !confirmAction(`Excluir a demanda “${record.title}”?`)) return;
  state.maintenance = state.maintenance.filter((item) => item.id !== id);
  persist();
  closeModal();
  renderPage(activePage);
  notify("Demanda excluída.");
}

function completeMaintenance(id) {
  const record = state.maintenance.find((item) => item.id === id);
  if (!record) return;
  record.status = "concluída";
  persist();
  renderPage(activePage);
  notify("Demanda marcada como concluída.");
}

function deleteLibraryRecord(tab, id) {
  const record = state[tab]?.find((item) => item.id === id);
  if (!record) return;
  const label = record.name || record.title || "este registro";
  if (!confirmAction(`Excluir “${label}” da biblioteca?`)) return;
  state[tab] = state[tab].filter((item) => item.id !== id);
  if (tab === "staff") {
    state.visits.forEach((visit) => { visit.staffAssignments = (visit.staffAssignments ?? []).filter((entry) => entry.staffId !== id); });
    state.maintenance.forEach((task) => { if (task.assignee === record.name) task.assignee = ""; });
  }
  if (tab === "vehicles") state.visits.forEach((visit) => {
    visit.vehicleIds = (visit.vehicleIds ?? []).filter((vehicleId) => vehicleId !== id);
    if (visit.vehicleCounts) delete visit.vehicleCounts[id];
  });
  if (tab === "schools") state.visits.forEach((visit) => { if (visit.schoolId === id) visit.schoolId = ""; });
  if (tab === "uniforms") state.uniformTransactions = (state.uniformTransactions || []).filter((entry) => entry.uniformId !== id);
  if (tab === "financeItems") {
    state.settings.libraryTab = "schools";
    state.settings.libraryTab = state.settings.libraryTab in LIBRARY_TABS ? state.settings.libraryTab : "schools";
  }
  persist();
  closeModal();
  renderPage(activePage);
  notify(`${label} excluído.`);
}

function showIndividualVisit(visit) {
  if (!visit) throw new Error("Visitação não encontrada.");
  const timeline = buildVisitAgenda(visit);
  const program = getProgram(visit);
  const vehicles = state.vehicles.filter((vehicle) => visit.vehicleIds?.includes(vehicle.id));
  const capacity = vehicles.reduce((sum, vehicle) => sum + Number(vehicle.capacity || 0) * getVisitVehicleCount(visit, vehicle), 0);
  const mappedSchool = state.schools.find((school) => school.id === visit.schoolId);
  const route = mappedSchool?.address
    ? directionsUrl(mappedSchool.address, getSiteAddress(visit.site) || visit.site)
    : "";
  const body = `
    <div class="form-grid">
      <div class="form-group span-2"><span class="field-label">ESCOLA / GRUPO</span><span class="cell-primary">${escapeHtml(visit.schoolName || getSchoolName(visit))} · ${escapeHtml(visit.title || "Visitação pedagógica")}</span></div>
      ${formField("Data", "reportDate", visit.date, { type: "date", wide: true })}
      <div class="form-group"><span class="field-label">TURMA</span><span class="cell-primary">${Number(visit.students)} alunos${visit.mode === "interleaved" ? ` · grupos ${Math.ceil(Number(visit.students) / 2)} + ${Math.floor(Number(visit.students) / 2)}` : ""}</span></div>
      ${program ? `<div class="form-group span-2"><span class="field-label">ROTEIRO PEDAGÓGICO</span><span class="cell-primary">${escapeHtml(program.name)} · ${escapeHtml(program.age)} · ${escapeHtml(program.objective)}</span></div>` : ""}
      <div class="form-group"><span class="field-label">HORÁRIO</span><span class="cell-primary">${escapeHtml(visit.startTime)}–${escapeHtml(addMinutes(visit.startTime, 240))} · 4 horas</span></div>
      <div class="form-group span-2"><span class="field-label">${visit.mode === "interleaved" ? "ROTEIRO E ROTAÇÃO DOS GRUPOS" : "PROGRAMAÇÃO PEDAGÓGICA"}</span><div class="table-wrap"><table class="data-table"><thead><tr><th>Horário</th><th>Atividade</th><th>${visit.mode === "interleaved" ? "Grupo A" : "Grupo"}</th>${visit.mode === "interleaved" ? "<th>Grupo B</th>" : ""}</tr></thead><tbody>${timeline.map((block) => `<tr><td>${escapeHtml(block.startsAt)}–${escapeHtml(block.endsAt)}<br>${block.minutes} min</td><td>${escapeHtml(block.label)}</td><td>${block.rotation ? `${escapeHtml(block.groupA)} · ${block.groupASize} alunos` : visit.mode === "interleaved" ? "Etapa compartilhada" : `${escapeHtml(block.groupA)} · ${block.groupASize} alunos`}</td>${visit.mode === "interleaved" ? `<td>${block.rotation ? `${escapeHtml(block.groupB)} · ${block.groupBSize} alunos` : "Etapa compartilhada"}</td>` : ""}</tr>`).join("")}</tbody></table></div></div>
      <div class="form-group span-2"><span class="field-label">EQUIPE PROGRAMADA</span><span class="cell-primary">${visit.staffAssignments?.length ? visit.staffAssignments.map((assignment) => `${getStaffName(assignment.staffId)} (${assignment.hours}h)`).map(escapeHtml).join(" · ") : "Nenhum colaborador atribuído"}</span></div>
      <div class="form-group span-2"><span class="field-label">TRANSPORTE REGISTRADO</span><span class="cell-primary">${vehicles.length ? `${vehicles.map((vehicle) => `${escapeHtml(vehicle.name)} (${vehicle.capacity} assentos × ${getVisitVehicleCount(visit, vehicle)})`).join(" · ")} · ${capacity} assentos` : "Nenhum veículo selecionado. Confirme transporte e acompanhantes com a equipe."}</span></div>
      ${visit.notes ? `<div class="form-group span-2"><span class="field-label">OBSERVAÇÕES</span><span class="cell-primary">${escapeHtml(visit.notes)}</span></div>` : ""}
      ${route ? `<div class="form-group span-2"><a class="button button-outline" href="${escapeAttribute(route)}" target="_blank" rel="noopener noreferrer">↗ Abrir rota no Google Maps</a></div>` : ""}
      <div class="form-group span-2"><span class="form-note-box">Confirme os horários de deslocamento e os endereços com a equipe. A proposta original registra turnos de 3h30, apesar de indicar visitação de 4h.</span></div>
      <div class="form-group span-2"><button type="button" class="button button-outline" data-action="print-individual" data-id="${escapeAttribute(visit.id)}">▤ Imprimir agenda individual</button></div>
    </div>`;
  openModal({
    title: "Agenda individual da visita",
    description: `${formatDate(visit.date)} · planejamento de equipe e deslocamento.`,
    body,
    submitLabel: "Concluir",
    onSubmit: "close-report",
    onDelete: { action: "edit-visit", id: visit.id, label: "Editar visitação" },
    wide: true,
  });
}

function printIndividualVisit(visit) {
  if (!visit) throw new Error("Visitação não encontrada.");
  const timeline = buildVisitAgenda(visit);
  const program = getProgram(visit);
  const assignmentRows = (visit.staffAssignments ?? []).map((assignment) =>
    `<tr><td>${escapeHtml(getStaffName(assignment.staffId))}</td><td>${escapeHtml(state.staff.find((person) => person.id === assignment.staffId)?.role || "Atuação a confirmar")}</td><td>${Number(assignment.hours)} horas</td></tr>`,
  ).join("");
  const transportRows = state.vehicles.filter((vehicle) => visit.vehicleIds?.includes(vehicle.id)).map((vehicle) =>
    `<tr><td>${escapeHtml(vehicle.name)}</td><td>${escapeHtml(vehicle.site || "Unidade a confirmar")}</td><td>${Number(vehicle.capacity) * getVisitVehicleCount(visit, vehicle)} assentos</td></tr>`,
  ).join("");
  $("#print-document").innerHTML = `
    <div class="print-cover">
      <div class="print-kicker">CASE VIVER · CASE ILHA VERDE</div>
      <h1>Agenda individual de visitação</h1>
      <h2>${escapeHtml(visit.schoolName || getSchoolName(visit))}${visit.title ? ` · ${escapeHtml(visit.title)}` : ""}</h2>
      <div class="print-facts">
        <span><strong>Data</strong>${escapeHtml(formatDate(visit.date, { day: "numeric", month: "long", year: "numeric" }))}</span>
        <span><strong>Horário</strong>${escapeHtml(visit.startTime)}–${escapeHtml(addMinutes(visit.startTime, 240))} · 4 horas</span>
        <span><strong>Participantes</strong>${Number(visit.students)} alunos${visit.mode === "interleaved" ? ` · grupos ${Math.ceil(Number(visit.students) / 2)} e ${Math.floor(Number(visit.students) / 2)}` : ""}</span>
        ${program ? `<span><strong>Roteiro pedagógico</strong>${escapeHtml(program.name)} · ${escapeHtml(program.age)}</span>` : ""}
        <span><strong>Unidade de referência</strong>${escapeHtml(visit.site)}</span>
        <span><strong>Situação</strong>${escapeHtml(statusLabel(visit.status))}</span>
      </div>
      <h3>${visit.mode === "interleaved" ? "Programação e rotação dos grupos" : "Programação pedagógica"}</h3>
      <table class="print-table"><thead><tr><th>Horário</th><th>Etapa</th><th>${visit.mode === "interleaved" ? "Grupo A" : "Grupo"}</th>${visit.mode === "interleaved" ? "<th>Grupo B</th>" : ""}</tr></thead><tbody>
      ${timeline.map((block) => `<tr><td>${escapeHtml(block.startsAt)}–${escapeHtml(block.endsAt)}<br>${block.minutes} min</td><td>${escapeHtml(block.label)}</td><td>${block.rotation ? `${escapeHtml(block.groupA)} · ${block.groupASize} alunos` : visit.mode === "interleaved" ? "Etapa compartilhada" : `${escapeHtml(block.groupA)} · ${block.groupASize} alunos`}</td>${visit.mode === "interleaved" ? `<td>${block.rotation ? `${escapeHtml(block.groupB)} · ${block.groupBSize} alunos` : "Etapa compartilhada"}</td>` : ""}</tr>`).join("")}
      </tbody></table>
      <h3>Equipe e horas programadas</h3>
      <table class="print-table"><thead><tr><th>Colaborador</th><th>Atuação</th><th>Horas previstas</th></tr></thead><tbody>
      ${assignmentRows || '<tr><td colspan="3">Equipe ainda não atribuída.</td></tr>'}
      </tbody></table>
      <h3>Transporte</h3>
      <table class="print-table"><thead><tr><th>Veículo</th><th>Unidade responsável</th><th>Capacidade cadastrada</th></tr></thead><tbody>
      ${transportRows || '<tr><td colspan="3">Veículo ainda não atribuído; confirmar o transporte e a rota.</td></tr>'}
      </tbody></table>
      ${visit.notes ? `<h3>Observações</h3><p>${escapeHtml(visit.notes)}</p>` : ""}
      <p class="print-note">Confirme a duração, os horários, as atividades, o deslocamento e as condições dos espaços com a equipe responsável antes da saída dos alunos.</p>
      <footer>Planejamento administrativo · emitido em ${escapeHtml(formatDate(todayKey(), { day: "numeric", month: "long", year: "numeric" }))}</footer>
    </div>`;
  const cleanup = () => {
    document.body.classList.remove("individual-print");
    $("#print-document").replaceChildren();
    window.removeEventListener("afterprint", cleanup);
  };
  document.body.classList.add("individual-print");
  window.addEventListener("afterprint", cleanup, { once: true });
  window.print();
  window.setTimeout(cleanup, 3000);
}

function printUnitVisitHistory(unitName) {
  const unit = CASE_UNITS.find((item) => item.name === unitName);
  if (!unit) throw new Error("Unidade do complexo não encontrada.");
  const visits = state.visits
    .filter((visit) => visit.site === unitName)
    .sort((a, b) => `${a.date} ${a.startTime}`.localeCompare(`${b.date} ${b.startTime}`));
  const pupils = visits.reduce((sum, visit) => sum + Number(visit.students || 0), 0);
  const unitCosts = state.financeItems.filter((item) => item.site === unitName);
  const staff = state.staff.filter((person) => person.site === unitName);
  const unitStaffIds = new Set(staff.map((person) => person.id));
  const closedWeeks = refreshClosedStaffWeeks(state.closedStaffWeeks || [], state.staffSchedules || [])
    .map((week) => ({
      ...week,
      payments: (week.payments || []).filter((payment) => unitStaffIds.has(payment.staffId)),
    }))
    .filter((week) => (week.payments || []).length > 0)
    .map((week) => ({
      ...week,
      total: (week.payments || []).reduce((sum, payment) => sum + Number(payment.value || 0), 0),
    }));
  const vehicleCosts = calculateVehicleOperatingCosts(
    visits,
    state.schools,
    state.vehicles,
    state.settings.vehicleOperatingCosts,
  );
  const unitUtilities = (state.utilityEstimates || []).filter((estimate) =>
    estimate.site === unitName || estimate.site === COMPLEX_SCOPE
  );
  const expenseSummary = summarizeExpenses(unitCosts, closedWeeks, vehicleCosts.totalCost, unitUtilities);
  const unitCostMetric = `<span><strong>${escapeHtml(formatCurrency(expenseSummary.totalMax))}</strong> custos desta unidade</span>`;
  const rows = visits.map((visit) => {
    const staffNames = (visit.staffAssignments ?? [])
      .map((assignment) => getStaffName(assignment.staffId))
      .filter(Boolean)
      .join(", ");
    return `<tr>
      <td>${escapeHtml(formatDate(visit.date, { day: "2-digit", month: "2-digit", year: "numeric" }))}</td>
      <td>${escapeHtml(visit.startTime)}–${escapeHtml(addMinutes(visit.startTime, 240))}</td>
      <td>${escapeHtml(visit.schoolName || getSchoolName(visit))}<br><small>${escapeHtml(visit.title || "Visitação")}</small></td>
      <td>${Number(visit.students)} alunos</td>
      <td>${escapeHtml(staffNames || "Equipe não atribuída")}</td>
      <td>${escapeHtml(statusLabel(visit.status))}</td>
    </tr>`;
  }).join("");
  $("#print-document").innerHTML = `
    <div class="print-cover">
      <section class="unit-page-hero ${unit.tone}">
        <button type="button" class="unit-back-link">← Voltar ao complexo</button>
        <div class="unit-page-hero-content"><span class="unit-page-emblem">${unit.icon}</span><div><div class="eyebrow">${unit.code} · EIXO DO COMPLEXO</div><h1>${escapeHtml(unit.name)}</h1><p>${escapeHtml(unit.description)}</p></div></div>
        <div class="unit-hero-metrics"><span><strong>${visits.length}</strong> visitações registradas</span><span><strong>${pupils}</strong> alunos</span>${unitCostMetric}</div>
      </section>
      <h1>Histórico de visitações</h1>
      <p>${visits.length} registro(s) · emitido em ${escapeHtml(formatDate(todayKey(), { day: "numeric", month: "long", year: "numeric" }))}</p>
      <table class="print-table">
        <thead><tr><th>Data</th><th>Horário</th><th>Escola / turma</th><th>Participantes</th><th>Equipe</th><th>Status</th></tr></thead>
        <tbody>${rows || `<tr><td colspan="6">Nenhuma visitação cadastrada para ${escapeHtml(unitName)}.</td></tr>`}</tbody>
      </table>
    </div>`;
  const cleanup = () => {
    document.body.classList.remove("history-print");
    $("#print-document").replaceChildren();
    window.removeEventListener("afterprint", cleanup);
  };
  document.body.classList.add("history-print");
  window.addEventListener("afterprint", cleanup, { once: true });
  window.print();
  window.setTimeout(cleanup, 3000);
}

function exportDownload(name, text, type = "text/plain;charset=utf-8") {
  const blob = new Blob(["\ufeff", text], { type });
  const link = document.createElement("a");
  const url = URL.createObjectURL(blob);
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1200);
}

function exportReport() {
  setReportData();
  const rows = [
    [`${state.settings.name} · ${PAGE_TITLES.reports}`],
    [`Área: ${reportArea}`, `Período: ${reportArea === "expenses" ? "Acumulado geral" : `${reportFrom} a ${reportTo}`}`],
    ...(reportArea === "visits" ? [["Classificação", visitClassificationLabel(reportVisitClassification)]] : []),
    ...(reportArea === "expenses" ? [["Resumo", "Valor"], ...reportData.stats] : []),
    reportData.columns,
    ...reportData.rows,
  ];
  const filename = reportArea === "expenses"
    ? `case-viver-${reportArea}-acumulado-geral.csv`
    : `case-viver-${reportArea}-${reportFrom}-${reportTo}.csv`;
  exportDownload(filename, escapeCsv(rows), "text/csv;charset=utf-8");
  notify("Relatório exportado em CSV.");
}

function exportBackup() {
  const json = JSON.stringify({ ...state, exportedAt: new Date().toISOString() }, null, 2);
  exportDownload(`case-viver-backup-${todayKey()}.json`, json, "application/json;charset=utf-8");
  notify("Arquivo de backup baixado.");
}

async function importBackup(file) {
  const raw = await file.text();
  const incoming = JSON.parse(raw);
  const required = ["visits", "maintenance", "schools", "spaces", "equipment", "vehicles", "staff", "financeItems"];
  if (!incoming || ![1, 2].includes(incoming.version) || required.some((key) => !Array.isArray(incoming[key]))) {
    throw new Error("O arquivo não parece ser um backup válido do Case Viver.");
  }
  if (incoming.staffSchedules !== undefined && !Array.isArray(incoming.staffSchedules)) {
    throw new Error("O backup contém lançamentos diários de colaboradores inválidos.");
  }
  if (incoming.closedStaffWeeks !== undefined && !Array.isArray(incoming.closedStaffWeeks)) {
    throw new Error("O backup contém fechamentos semanais inválidos.");
  }
  if (incoming.uniforms !== undefined && !Array.isArray(incoming.uniforms)) {
    throw new Error("O backup contém cadastros de uniformes inválidos.");
  }
  if (incoming.uniformTransactions !== undefined && !Array.isArray(incoming.uniformTransactions)) {
    throw new Error("O backup contém lançamentos de uniformes inválidos.");
  }
  if (incoming.fiscalNotes !== undefined && !Array.isArray(incoming.fiscalNotes)) {
    throw new Error("O backup contém notas fiscais inválidas.");
  }
  if (incoming.utilityEstimates !== undefined && !Array.isArray(incoming.utilityEstimates)) {
    throw new Error("O backup contém estimativas de energia e água inválidas.");
  }
  validateSchedule(incoming.settings?.schedule ?? DEFAULT_SCHEDULE);
  const defaults = makeDefaultState();
  const programs = incoming.programs ?? defaults.programs;
  if (!Array.isArray(programs)) throw new Error("O backup não contém uma biblioteca válida de roteiros pedagógicos.");
  for (const program of programs) validateSchedule(program.schedule);
  const interleavedSchedule = incoming.settings?.interleavedSchedule
    ?? incoming.settings?.schedule
    ?? defaults.settings.interleavedSchedule;
  validateSchedule(interleavedSchedule);
  const dairy = normalizeDairyData(incoming.dairy ?? defaults.dairy);
  if (!confirmAction("Restaurar este arquivo substituirá os dados salvos neste navegador. Esta ação não pode ser desfeita. Deseja continuar?")) return;
  state = {
    ...defaults,
    ...incoming,
    version: 2,
    programs: structuredClone(programs),
    staff: incoming.staff
      .filter((person) => person.notes !== "Nome na equipe responsável indicada pela proposta; a função individual não está especificada.")
      .map((person) => ({ ...person, site: person.site || COMPLEX_SCOPE })),
    staffSchedules: incoming.staffSchedules ?? [],
    closedStaffWeeks: incoming.closedStaffWeeks ?? [],
    uniforms: incoming.uniforms ?? [],
    uniformTransactions: incoming.uniformTransactions ?? [],
    fiscalNotes: incoming.fiscalNotes ?? [],
    utilityEstimates: incoming.utilityEstimates ?? defaults.utilityEstimates,
    dairy,
    financeItems: incoming.financeItems.filter((item) => !isExampleMenuItem(item)).map((item) => ({
      ...item,
      description: item.description || item.name || "",
      quantity: item.quantity ?? item.perStudent ?? 0,
      site: item.site || COMPLEX_SCOPE,
    })),
    settings: {
      ...defaults.settings,
      ...(incoming.settings ?? {}),
      vehicleOperatingCosts: {
        ...defaults.settings.vehicleOperatingCosts,
        ...(incoming.settings?.vehicleOperatingCosts ?? {}),
      },
      interleavedSchedule,
    },
  };
  if (!persist()) return;
  calendarMonth = parseDate(`${state.settings.calendarMonth ?? monthKey(new Date())}-01`) ?? new Date();
  renderPage(activePage);
  notify("Backup restaurado com sucesso.");
}

function saveSettings() {
  state.settings.name = String($("#setting-name").value || "CASE VIVER").trim();
  state.settings.caseViverAddress = String($("#setting-viver").value || "").trim();
  state.settings.ilhaVerdeAddress = String($("#setting-ilha").value || "").trim();
  persist();
  renderPage(activePage);
  notify("Endereços e identificação atualizados.");
}

function saveSchedule() {
  const names = new Map($$(".schedule-name", $("#page-settings")).map((input) => [input.dataset.blockId, input.value.trim()]));
  const times = new Map($$(".schedule-minutes", $("#page-settings")).map((input) => [input.dataset.blockId, Number(input.value)]));
  const schedule = state.settings.interleavedSchedule.map((block) => ({
    ...block,
    label: names.get(block.id) ?? block.label,
    minutes: times.get(block.id) ?? block.minutes,
  }));
  validateSchedule(schedule);
  state.settings.interleavedSchedule = schedule;
  state.settings.schedule = schedule;
  persist();
  renderPage(activePage);
  notify("Roteiro de 4 horas atualizado.");
}

function navigateCalendar(months) {
  calendarMonth = new Date(calendarMonth.getFullYear(), calendarMonth.getMonth() + months, 1);
  state.settings.calendarMonth = monthKey(calendarMonth);
  persist();
  renderAgenda();
}

function saveReportFilters() {
  if (reportArea === "expenses") {
    renderReports();
    return;
  }
  const from = $("#report-from").value;
  const to = $("#report-to").value;
  if (from && to && from > to) throw new Error("A data inicial do relatório deve anteceder a data final.");
  reportFrom = from;
  reportTo = to;
  if (reportArea === "visits") reportVisitClassification = $("#report-visitation-classification").value;
  renderReports();
}

async function openOrDownloadDocument(id, downloadWord = false) {
  const file = state.documents.find((item) => item.id === id);
  if (!file) throw new Error("Documento não encontrado.");
  if (!downloadWord) return openPdfFile(file);
  const response = await fetch(file.dataUrl || `./${encodeURIComponent(file.name)}`);
  if (!response.ok) throw new Error("O arquivo não está disponível neste computador.");
  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = file.name;
  link.style.display = "none";
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1200);
}

async function openPdfFile(file) {
  const pdfWindow = window.open("about:blank", "_blank");
  if (!pdfWindow) throw new Error("O navegador bloqueou a abertura do PDF.");
  try {
    const source = file.dataUrl || `./${encodeURIComponent(file.name)}`;
    const response = await fetch(source);
    if (!response.ok) throw new Error("O arquivo não está disponível neste computador.");
    const blob = await response.blob();
    const url = URL.createObjectURL(blob);
    pdfWindow.location.replace(url);
    pdfWindow.opener = null;
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
  } catch (error) {
    pdfWindow?.close();
    throw error;
  }
}

function handleAction(button) {
  const action = button.dataset.action;
  const id = button.dataset.id;
  if (!action) return;
  try {
    if (action.startsWith("new-")) {
      if (action === "new-visit") showVisitModal();
      else if (action === "new-maintenance") showMaintenanceModal();
      else if (action === "new-school") showSchoolModal();
      else if (action === "new-space") showSpaceModal();
      else if (action === "new-equipment") showEquipmentModal();
      else if (action === "new-uniform") showUniformModal();
      else if (action === "new-uniform-movement") showUniformMovementModal();
      else if (action === "new-vehicle") showVehicleModal();
      else if (action === "new-staff") showStaffModal();
      else if (action === "new-staff-schedule") showStaffScheduleModal();
      else if (action === "new-finance-item") showFinanceItemModal();
      else if (action === "new-fiscal-note") showFiscalNoteModal();
      else if (action === "new-utility-estimate") showUtilityEstimateModal();
      else if (action === "new-dairy-transfer") showDairyTransferModal();
      else if (action === "new-dairy-cost") showDairyCostModal();
      else if (action === "new-dairy-batch") showDairyBatchModal();
      else if (action === "new-dairy-collaborator") showDairyCollaboratorModal();
    } else if (action === "save-document") {
      if (!pendingDocumentUpload) return;
      saveDocumentFile(pendingDocumentUpload).then(() => {
        state.documents.unshift(pendingDocumentUpload);
        persist();
        pendingDocumentUpload = null;
        renderDashboard();
        notify("Documento salvo com sucesso.");
      }).catch((error) => {
        console.error(error);
        notify("Não foi possível salvar o documento neste navegador.", true);
      });
    } else if (action === "open-module") {
      const module = button.dataset.module;
      if (module === "equipment") {
        state.settings.libraryTab = "equipment";
        go("library");
      } else if (module === "menu") {
        go("finance");
      } else if (module === "staff") {
        state.settings.libraryTab = "staff";
        go("library");
      }
    } else if (action === "open-document") {
      openOrDownloadDocument(id, false).catch((error) => notify(error.message || "Não foi possível abrir o PDF.", true));
    } else if (action === "download-document") {
      openOrDownloadDocument(id, true).catch((error) => notify(error.message || "Não foi possível baixar o documento.", true));
    } else if (action === "open-fiscal-note") {
      const note = state.fiscalNotes.find((item) => item.id === id);
      if (!note) throw new Error("Nota fiscal não encontrada.");
      openPdfFile(note).catch((error) => notify(error.message || "Não foi possível abrir a nota fiscal.", true));
    } else if (action === "edit-fiscal-note") {
      const note = state.fiscalNotes.find((item) => item.id === id);
      if (!note) throw new Error("Nota fiscal não encontrada.");
      showFiscalNoteModal(note);
      editIdInModal(id);
    } else if (action === "delete-fiscal-note") {
      deleteFiscalNote(id).catch((error) => notify(error.message || "Não foi possível excluir a nota fiscal.", true));
    } else if (action === "edit-utility-estimate") {
      const estimate = state.utilityEstimates.find((item) => item.id === id);
      if (!estimate) throw new Error("Estimativa de consumo não encontrada.");
      showUtilityEstimateModal(estimate);
      editIdInModal(id);
    } else if (action === "delete-utility-estimate") {
      deleteUtilityEstimate(id);
    } else if (action === "delete-document") {
      state.documents = state.documents.filter((document) => document.id !== id);
      persist();
      renderDashboard();
      notify("Documento excluído.");
    } else if (action === "add-unit-equipment") {
      showEquipmentModal(null, activeUnit);
    } else if (action === "add-unit-menu") {
      showFinanceItemModal(null, activeUnit);
    } else if (action === "save-unit-cost-closure") {
      saveUnitCostClosure(button.dataset.unit);
    } else if (action === "delete-unit-cost-closure") {
      deleteUnitCostClosure(button.dataset.unit);
    } else if (action === "print-unit-cost-closure") {
      printUnitCostClosure(button.dataset.unit);
    } else if (action === "open-dairy-module") {
      activeUnit = "Case Agro";
      go("dairy");
    } else if (action === "back-agro") {
      activeUnit = "Case Agro";
      go("case-space");
    } else if (action === "add-unit-staff") {
      showStaffModal(null, activeUnit);
    } else if (action === "edit-dairy-transfer") {
      const transfer = state.dairy.milkTransfers.find((item) => item.id === id);
      if (!transfer) throw new Error("Recebimento de leite não encontrado.");
      showDairyTransferModal(transfer);
    } else if (action === "edit-dairy-cost") {
      const entry = state.dairy.costEntries.find((item) => item.id === id);
      if (!entry) throw new Error("Despesa do CASE AGRO não encontrada.");
      showDairyCostModal(entry);
    } else if (action === "edit-dairy-batch") {
      const batch = state.dairy.productionBatches.find((item) => item.id === id);
      if (!batch) throw new Error("Lote de fabricação não encontrado.");
      showDairyBatchModal(batch);
    } else if (action === "edit-dairy-collaborator") {
      const person = state.dairy.collaborators.find((item) => item.id === id);
      if (!person) throw new Error("Colaborador do Laticínio não encontrado.");
      showDairyCollaboratorModal(person);
    } else if (action === "delete-dairy-transfer") {
      deleteDairyRecord("milkTransfers", id, "o recebimento de leite");
    } else if (action === "delete-dairy-cost") {
      deleteDairyRecord("costEntries", id, "a despesa");
    } else if (action === "delete-dairy-batch") {
      deleteDairyRecord("productionBatches", id, "o lote de fabricação");
    } else if (action === "delete-dairy-collaborator") {
      deleteDairyRecord("collaborators", id, "o colaborador do Laticínio");
    } else if (action === "edit-visit") {
      const visit = state.visits.find((item) => item.id === id);
      if (!visit) throw new Error("Visitação não encontrada.");
      showVisitModal(visit);
      editIdInModal(id);
    } else if (action === "delete-visit") {
      deleteVisit(id);
    } else if (action === "edit-maintenance") {
      const task = state.maintenance.find((item) => item.id === id);
      if (!task) throw new Error("Demanda de manutenção não encontrada.");
      showMaintenanceModal(task);
      editIdInModal(id);
    } else if (action === "delete-maintenance") {
      deleteMaintenance(id);
    } else if (action === "complete-maintenance") {
      completeMaintenance(id);
    } else if (action === "library-tab") {
      state.settings.libraryTab = button.dataset.tab;
      libraryQuery = "";
      persist();
      renderLibrary();
    } else if (action === "edit-school") {
      showSchoolModal(state.schools.find((item) => item.id === id));
      editIdInModal(id);
    } else if (action === "edit-space") {
      showSpaceModal(state.spaces.find((item) => item.id === id));
      editIdInModal(id);
    } else if (action === "edit-equipment") {
      showEquipmentModal(state.equipment.find((item) => item.id === id));
      editIdInModal(id);
    } else if (action === "edit-uniform") {
      showUniformModal(state.uniforms.find((item) => item.id === id));
      editIdInModal(id);
    } else if (action === "delete-uniform-movement") {
      const entry = (state.uniformTransactions || []).find((item) => item.id === id);
      if (entry && confirmAction(`Excluir este lançamento de uniforme e desfazer o movimento no estoque?`)) {
        const uniform = state.uniforms.find((item) => item.id === entry.uniformId);
        if (uniform) {
          uniform.quantity = Number(uniform.quantity || 0) + (entry.kind === "entrada" ? -Number(entry.quantity || 0) : Number(entry.quantity || 0));
          if (uniform.quantity < 0) uniform.quantity = 0;
        }
        state.uniformTransactions = state.uniformTransactions.filter((item) => item.id !== id);
        persist();
        renderLibrary();
        notify("Lançamento excluído e estoque ajustado.");
      }
    } else if (action === "edit-vehicle") {
      showVehicleModal(state.vehicles.find((item) => item.id === id));
      editIdInModal(id);
    } else if (action === "edit-staff") {
      showStaffModal(state.staff.find((item) => item.id === id));
      editIdInModal(id);
    } else if (action === "edit-staff-schedule") {
      const entry = state.staffSchedules.find((item) => item.id === id);
      if (!entry) throw new Error("Lançamento diário não encontrado.");
      showStaffScheduleModal(entry);
      editIdInModal(id);
    } else if (action === "delete-staff-schedule") {
      const entry = state.staffSchedules.find((item) => item.id === id);
      if (entry && confirmAction(`Excluir o lançamento de ${entry.staffName} em ${entry.date}?`)) {
        state.staffSchedules = state.staffSchedules.filter((item) => item.id !== id);
        persist();
        renderLibrary();
        notify("Lançamento diário excluído.");
      }
    } else if (action === "apply-staff-week") {
      applyStaffWeek();
    } else if (action === "close-staff-week") {
      closeStaffWeek();
    } else if (action === "print-staff-payment") {
      const from = state.settings.staffWeekFrom || currentWeekRange().from;
      const to = state.settings.staffWeekTo || currentWeekRange().to;
      const week = (state.closedStaffWeeks || []).find((item) => item.from === from && item.to === to);
      if (!week) throw new Error("Esta semana não possui fechamento registrado.");
      printStaffPayment(week);
    } else if (action === "edit-finance-item") {
      showFinanceItemModal(state.financeItems.find((item) => item.id === id));
      editIdInModal(id);
    } else if (action === "delete-library") {
      deleteLibraryRecord(button.dataset.tab, id);
    } else if (action === "visit-report") {
      showIndividualVisit(state.visits.find((item) => item.id === id));
    } else if (action === "plan-program") {
      showVisitModal(null, id);
    } else if (action === "edit-program-schedule") {
      const program = state.programs.find((item) => item.id === id);
      if (!program) throw new Error("Roteiro pedagógico não encontrado.");
      showProgramScheduleModal(program);
    } else if (action === "add-program-block") {
      addProgramBlock();
    } else if (action === "remove-program-block") {
      if ($$(".program-editor-block", $("#modal-content")).length <= 1) {
        throw new Error("A agenda precisa conter ao menos uma etapa.");
      }
      button.closest(".program-editor-block").remove();
      updateProgramScheduleTotal();
    } else if (action === "move-program-block") {
      moveProgramBlock(button);
    } else if (action === "print-individual") {
      printIndividualVisit(state.visits.find((item) => item.id === id));
    } else if (action === "print-unit-visits") {
      printUnitVisitHistory(button.dataset.printUnit);
    } else if (action === "close-modal") {
      closeModal();
    } else if (action === "close-report") {
      closeModal();
    } else if (action === "calendar-prev") {
      navigateCalendar(-1);
    } else if (action === "calendar-next") {
      navigateCalendar(1);
    } else if (action === "calendar-today") {
      calendarMonth = new Date();
      state.settings.calendarMonth = monthKey(calendarMonth);
      persist();
      renderAgenda();
    } else if (action === "save-settings") {
      saveSettings();
    } else if (action === "save-vehicle-operating-costs") {
      saveVehicleOperatingCosts();
    } else if (action === "save-schedule") {
      saveSchedule();
    } else if (action === "print") {
      window.print();
    } else if (action === "refresh-report") {
      saveReportFilters();
    } else if (action === "export-report") {
      exportReport();
    } else if (action === "export-backup") {
      exportBackup();
    } else if (action === "import-backup") {
      $("#backup-file")?.click();
    } else if (action === "nav") {
      go(button.dataset.page);
    }
  } catch (error) {
    notify(error.message || "Não foi possível concluir a operação.", true);
  }
}

function updateHeader() {
  $("#today-label").textContent = new Intl.DateTimeFormat("pt-BR", { weekday: "short", day: "numeric", month: "short" }).format(new Date());
  $("#header-add").addEventListener("click", () => showVisitModal());
  $("#menu-toggle").addEventListener("click", () => {
    const sidebar = $("#sidebar");
    const shell = $(".app-shell");
    if (window.matchMedia("(max-width: 780px)").matches) {
      sidebar.classList.toggle("open");
    } else {
      shell.classList.toggle("desktop-sidebar-hidden");
    }
    updateMenuToggle();
  });
  window.addEventListener("resize", updateMenuToggle);
  $("#visit-count").textContent = String(getNextVisits().length);
  $("#maintenance-dot").hidden = !state.maintenance.some((task) => task.status !== "concluída");
  updateMenuToggle();
}

function updateMenuToggle() {
  const isMobile = window.matchMedia("(max-width: 780px)").matches;
  const expanded = isMobile
    ? $("#sidebar").classList.contains("open")
    : !$(".app-shell").classList.contains("desktop-sidebar-hidden");
  $("#menu-toggle").setAttribute("aria-expanded", String(expanded));
  $("#menu-toggle").setAttribute("aria-label", expanded ? "Recolher menu" : "Abrir menu");
}

function setupEvents() {
  document.addEventListener("click", (event) => {
    const button = event.target.closest("[data-action]");
    if (button) {
      event.preventDefault();
      handleAction(button);
      return;
    }
    const unitButton = event.target.closest("[data-unit]");
    if (unitButton) {
      activeUnit = unitButton.dataset.unit;
      go("case-space");
      return;
    }
    const nav = event.target.closest("[data-nav]");
    if (nav) {
      event.preventDefault();
      go(nav.dataset.nav);
      return;
    }
  });
  document.addEventListener("submit", (event) => {
    handleSubmit(event);
    scheduleFormImport();
  });
  document.addEventListener("input", (event) => {
    if (event.target.closest("form")) scheduleFormImport();
    if (event.target.id === "visits-search" || event.target.id === "maintenance-search") renderPage(activePage);
    if (event.target.id === "library-search") {
      libraryQuery = event.target.value;
      renderLibrary();
    }
    if (event.target.classList.contains("schedule-minutes")) {
      const total = $$(".schedule-minutes", $("#page-settings")).reduce((sum, item) => sum + Number(item.value || 0), 0);
      const target = $("#schedule-total");
      if (target) target.textContent = `${total} minutos${total === 240 ? " · total correto" : ` · faltam/sobram ${Math.abs(240 - total)} min.`}`;
    }
    if (event.target.classList.contains("program-block-minutes")) updateProgramScheduleTotal();
    if (event.target.id === "unit-cost-payers" || event.target.id === "unit-cost-ticket") updateUnitCostClosurePreview();
  });
  document.addEventListener("change", (event) => {
    if (event.target.closest("form")) scheduleFormImport();
    if (event.target.id === "dairy-month") renderDairy();
    if (event.target.id === "visits-status" || event.target.id === "maintenance-status" || event.target.id === "unit-visits-classification") renderPage(activePage);
    if (event.target.id === "field-finance-category-filter") {
      financeCategoryFilter = event.target.value;
      renderFinance();
    }
    if (event.target.id === "report-area") {
      reportArea = event.target.value;
      renderReports();
    }
    if (event.target.id === "backup-file" && event.target.files?.[0]) {
      importBackup(event.target.files[0]).catch((error) => notify(error.message || "Não foi possível restaurar o backup.", true));
      event.target.value = "";
    }
    if (event.target.id === "document-upload" && event.target.files?.[0]) {
      const file = event.target.files[0];
      const extension = file.name.split(".").pop()?.toLowerCase();
      if (!["pdf", "doc", "docx", "xls", "xlsx", "csv"].includes(extension)) {
        notify("Selecione PDF, Word ou planilha Excel (.pdf, .doc, .docx, .xls, .xlsx ou .csv).", true);
        event.target.value = "";
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        pendingDocumentUpload = {
          id: uid(),
          name: file.name,
          size: file.size,
          type: extension,
          dataUrl: String(reader.result || ""),
          addedAt: new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric" }).format(new Date()),
        };
        renderDashboard();
        notify("Arquivo selecionado. Clique em Salvar documento.");
      };
      reader.onerror = () => notify("Não foi possível ler o documento selecionado.", true);
      reader.readAsDataURL(file);
      event.target.value = "";
    }
    if (event.target.name === "schoolId" && event.target.value) {
      const school = state.schools.find((item) => item.id === event.target.value);
      const input = $('[name="schoolName"]', $("#modal-content"));
      if (school && input) input.value = school.name;
    }
    if (event.target.name === "programId") {
      const program = state.programs.find((item) => item.id === event.target.value);
      if (!program) return;
      const previous = state.programs.find((item) => item.id === event.target.dataset.programId);
      const title = $('[name="title"]', $("#modal-content"));
      const mode = $('[name="mode"]', $("#modal-content"));
      const site = $('[name="site"]', $("#modal-content"));
      if (title && previous && title.value === previous.name) title.value = program.name;
      if (mode?.value !== "interleaved" && site) site.value = program.site;
      const summary = $("#selected-program-summary");
      if (summary) {
        summary.innerHTML = `<strong>${escapeHtml(program.name)} · ${escapeHtml(program.age)}</strong><span>${escapeHtml(program.objective)}</span><ul>${program.activities.slice(0, 3).map((activity) => `<li>${escapeHtml(activity)}</li>`).join("")}</ul>`;
      }
      event.target.dataset.programId = program.id;
    }
  });
  $("#app-modal").addEventListener("click", (event) => {
    if (event.target === $("#app-modal")) closeModal();
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      $("#sidebar").classList.remove("open");
      updateMenuToggle();
    }
  });
}

function showFatalError(error) {
  const message = error?.message || "Erro inesperado ao iniciar o painel.";
  $("#page-dashboard").innerHTML = `
    <div class="page-heading"><div><div class="eyebrow">ARMAZENAMENTO LOCAL</div><h1>Não foi possível carregar os dados.</h1><p class="page-subtitle">${escapeHtml(message)}</p></div></div>
    <section class="settings-card"><h2>Se os seus registros já existem</h2><p>Não feche nem limpe os dados do navegador. Use a cópia de segurança anterior ou abra o painel no mesmo navegador e computador em que os dados foram registrados.</p></section>`;
}

async function loadSharedState() {
  let centralized = null;
  let serverAvailable = false;
  try {
    const response = await fetch("/api/data", { cache: "no-store" });
    if (response.ok) {
      centralized = await response.json();
      serverAvailable = true;
    }
    else if (response.status !== 404) throw new Error(`servidor retornou ${response.status}`);
  } catch (error) {
    updateStorageStatus(false);
    console.warn("Usando cópia local porque o servidor não respondeu:", error);
  }

  if (!centralized) {
    try {
      const response = await fetch("./case-data.json", { cache: "no-store" });
      if (!response.ok) throw new Error(`arquivo estático retornou ${response.status}`);
      centralized = await response.json();
    } catch (error) {
      console.warn("Não foi possível carregar o arquivo estático de dados:", error);
    }
  }

  const localRaw = storageAvailable ? localStorage.getItem(STORAGE_KEY) : null;
  if (!serverAvailable && localRaw) {
    const localState = readState(localRaw);
    localState.documents = await loadDocumentFiles(localState.documents ?? []);
    localState.fiscalNotes = await loadDocumentFiles(localState.fiscalNotes ?? []);
    return localState;
  }
  if (centralized) {
    let localDocuments = [];
    let localFiscalNotes = [];
    try {
      const localState = JSON.parse(localRaw);
      localDocuments = localState?.documents ?? [];
      localFiscalNotes = localState?.fiscalNotes ?? [];
    } catch {}
    const centralizedDocuments = Array.isArray(centralized.documents) ? centralized.documents : [];
    const centralizedFiscalNotes = Array.isArray(centralized.fiscalNotes) ? centralized.fiscalNotes : [];
    const knownDocumentIds = new Set(centralizedDocuments.map((document) => document.id));
    const knownFiscalNoteIds = new Set(centralizedFiscalNotes.map((note) => note.id));
    const mergedDocuments = [
      ...centralizedDocuments,
      ...localDocuments.filter((document) => !knownDocumentIds.has(document.id)),
    ];
    const mergedFiscalNotes = [
      ...centralizedFiscalNotes,
      ...localFiscalNotes.filter((note) => !knownFiscalNoteIds.has(note.id)),
    ];
    const merged = { ...centralized, documents: mergedDocuments, fiscalNotes: mergedFiscalNotes };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(merged));
    if (mergedDocuments.length !== centralizedDocuments.length || mergedFiscalNotes.length !== centralizedFiscalNotes.length) {
      fetch("/api/data", {
        method: "POST",
        headers: { "Content-Type": "application/json; charset=utf-8" },
        body: JSON.stringify(merged),
      }).then((response) => updateStorageStatus(response.ok)).catch(() => updateStorageStatus(false));
    }
    const hydratedDocuments = await loadDocumentFiles(merged.documents ?? []);
    const hydratedFiscalNotes = await loadDocumentFiles(merged.fiscalNotes ?? []);
    return readState(JSON.stringify({ ...merged, documents: hydratedDocuments, fiscalNotes: hydratedFiscalNotes }));
  }
  const localState = readState(localRaw);
  localState.documents = await loadDocumentFiles(localState.documents ?? []);
  localState.fiscalNotes = await loadDocumentFiles(localState.fiscalNotes ?? []);
  const loaded = localState;
  await fetch("/api/data", {
    method: "PUT",
    headers: { "Content-Type": "application/json; charset=utf-8" },
    body: JSON.stringify(loaded),
  }).then((response) => updateStorageStatus(response.ok)).catch(() => updateStorageStatus(false));
  return loaded;
}

async function init() {
  if (!storageAvailable) throw new Error("O armazenamento local está indisponível neste navegador. Abra o painel em um navegador padrão e confirme as configurações de privacidade.");
  state = await loadSharedState();
  const refreshedClosures = refreshClosedStaffWeeks(state.closedStaffWeeks || [], state.staffSchedules || []);
  if (JSON.stringify(refreshedClosures) !== JSON.stringify(state.closedStaffWeeks || [])) {
    state.closedStaffWeeks = refreshedClosures;
    persist();
  }
  setupEvents();
  updateHeader();
  renderPage(activePage);
  restoreDraftFields();
  new MutationObserver((mutations) => {
    if (mutations.some((mutation) => mutation.addedNodes.length)) restoreDraftFields();
  }).observe(document.body, { childList: true, subtree: true });
}

function restoreDraftFields() {
  for (const draft of restoredFormDrafts) {
    const form = draft.id ? document.querySelector(`form[id="${CSS.escape(draft.id)}"]`) : null;
    const scope = form || document;
    for (const [name, value] of Object.entries(draft.fields || {})) {
      const fields = scope.querySelectorAll(`[name="${CSS.escape(name)}"]`);
      fields.forEach((field, index) => {
        if (field instanceof HTMLInputElement && field.type === "checkbox") {
          const selected = Array.isArray(value) ? value[index] === field.value : value === field.value;
          field.checked = Boolean(selected);
        } else if (!(field instanceof HTMLInputElement && field.type === "file") && Array.isArray(value)) {
          field.value = value[index] ?? "";
        } else if (!(field instanceof HTMLInputElement && field.type === "file")) {
          field.value = value;
        }
      });
    }
  }
}

init().catch((error) => {
  showFatalError(error);
  console.error("Não foi possível iniciar o Case Viver:", error);
});
