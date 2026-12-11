export const DAIRY_COST_CENTERS = [
  { id: "herd", code: "1.01", name: "Pecuária leiteira e ordenha", group: "Campo" },
  { id: "receiving", code: "2.01", name: "Recepção, qualidade e base", group: "Laticínio" },
  { id: "pasteurized", code: "2.02", name: "Linha: leite pasteurizado", group: "Laticínio" },
  { id: "cheese", code: "2.03", name: "Linha: queijos", group: "Laticínio" },
  { id: "yogurt", code: "2.04", name: "Linha: iogurtes", group: "Laticínio" },
  { id: "butter", code: "2.05", name: "Linha: manteiga", group: "Laticínio" },
  { id: "support", code: "3.01", name: "Câmara fria, expedição e Empório", group: "Apoio" },
];

export const DAIRY_PRODUCTS = [
  { id: "pasteurized", name: "Leite pasteurizado", centerId: "pasteurized" },
  { id: "cheese", name: "Queijos", centerId: "cheese" },
  { id: "yogurt", name: "Iogurtes", centerId: "yogurt" },
  { id: "butter", name: "Manteiga", centerId: "butter" },
];

export const DAIRY_QUALITY_MEASUREMENTS = [
  { id: "acidity", label: "Acidez", unit: "°D", step: "0.1" },
  { id: "density", label: "Densidade", unit: "g/mL", step: "0.001" },
  { id: "fatBeforeSkimming", label: "Gordura antes do desnate", unit: "%", step: "0.01" },
  { id: "fatAfterSkimming", label: "Gordura após o desnate", unit: "%", step: "0.01" },
  { id: "totalSolids", label: "Sólidos totais", unit: "g", step: "0.01" },
  { id: "nonFatSolids", label: "Sólidos não gordurosos", unit: "g", step: "0.01" },
  { id: "protein", label: "Proteína", unit: "%", step: "0.01" },
  { id: "lactose", label: "Lactose", unit: "%", step: "0.01" },
  { id: "cryoscopy", label: "Crioscopia", unit: "°H", step: "0.001" },
];

export const DAIRY_QUALITY_RESULTS = [
  { id: "alizarol", label: "Alizarol 72°", options: [["nao_avaliado", "Não avaliado"], ["estavel", "Estável"], ["instavel", "Instável"]] },
  { id: "phosphatase", label: "Fosfatase", options: [["nao_avaliado", "Não avaliada"], ["negativo", "Negativo"], ["positivo", "Positivo"]] },
  { id: "peroxidase", label: "Peroxidase", options: [["nao_avaliado", "Não avaliada"], ["negativo", "Negativo"], ["positivo", "Positivo"]] },
  { id: "antibiotics", label: "Presença de antibióticos", options: [["nao_avaliado", "Não avaliada"], ["nao_detectado", "Não detectados"], ["detectado", "Detectados"]] },
];

export const DAIRY_PROCESS_PRODUCTS = [
  { id: "leite-pasteurizado", label: "Leite pasteurizado", pasteurizationTemperature: 65, pasteurizationTime: 30, afterPasteurizationTemperature: null },
  { id: "queijo-colonial", label: "Queijo colonial", pasteurizationTemperature: 65, pasteurizationTime: 30, afterPasteurizationTemperature: 35 },
  { id: "queijo-colonial-oregano", label: "Queijo colonial com orégano", pasteurizationTemperature: 65, pasteurizationTime: 30, afterPasteurizationTemperature: 35 },
  { id: "manteiga", label: "Manteiga", pasteurizationTemperature: 65, pasteurizationTime: 30, afterPasteurizationTemperature: 35 },
  { id: "iogurte", label: "Iogurte", pasteurizationTemperature: 85, pasteurizationTime: 30, afterPasteurizationTemperature: 45 },
];

export const DAIRY_PROCESS_MEASUREMENTS = [
  { id: "receivingTemperature", label: "Temperatura ao receber", unit: "°C", step: "0.1" },
  { id: "afterCoolingTemperature", label: "Temperatura após resfriamento", unit: "°C", step: "0.1" },
  { id: "pasteurizationTemperature", label: "Temperatura da pasteurização", unit: "°C", step: "0.1" },
  { id: "pasteurizationTime", label: "Tempo de pasteurização", unit: "min", step: "1" },
  { id: "afterPasteurizationTemperature", label: "Temperatura após pasteurização", unit: "°C", step: "0.1" },
  { id: "coldRoomTemperature", label: "Temperatura final da câmara fria", unit: "°C", step: "0.1" },
];

export const DAIRY_TECHNICAL_REFERENCE = {
  id: "MES-Laticinio-Atualizacao-DEZ2026",
  label: "Memorial econômico-sanitário do CASE AGRO – atualização dez/2026",
  sourceType: "referência interna",
  validationStatus: "validação oficial pendente",
};

export const DAIRY_EXPENSE_CENTERS = DAIRY_COST_CENTERS.filter(
  (center) => ["herd", "receiving", "support"].includes(center.id),
);

const COST_FIELDS = ["ingredientsCost", "packagingCost", "laborCost", "energyCost", "otherCost"];

export function normalizeDairyQuality(value = {}) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("Os resultados de qualidade do leite estão inválidos.");
  }
  const quality = {};
  for (const field of [...DAIRY_QUALITY_MEASUREMENTS, ...DAIRY_PROCESS_MEASUREMENTS]) {
    const raw = value[field.id];
    if (raw === "" || raw === null || raw === undefined) {
      quality[field.id] = "";
      continue;
    }
    const amount = Number(raw);
    if (!Number.isFinite(amount) || (field.id !== "cryoscopy" && amount < 0)
      || (field.id === "density" && amount === 0)) {
      throw new RangeError(`Informe um valor numérico válido para ${field.label}.`);
    }
    quality[field.id] = amount;
  }
  for (const field of DAIRY_QUALITY_RESULTS) {
    const result = value[field.id] || "nao_avaliado";
    if (!field.options.some(([option]) => option === result)) {
      throw new Error(`O resultado de ${field.label} é inválido.`);
    }
    quality[field.id] = result;
  }
  const processProduct = value.processProduct || "leite-pasteurizado";
  if (!DAIRY_PROCESS_PRODUCTS.some((product) => product.id === processProduct)) {
    throw new Error("O produto/processo técnico é inválido.");
  }
  quality.processProduct = processProduct;
  quality.responsible = String(value.responsible || "").trim();
  quality.verifiedBy = String(value.verifiedBy || "").trim();
  return quality;
}

export function diagnoseDairyProcess(value = {}) {
  const quality = value ?? {};
  const product = DAIRY_PROCESS_PRODUCTS.find((item) => item.id === quality.processProduct)
    ?? DAIRY_PROCESS_PRODUCTS[0];
  const checks = [];
  const addCheck = ({ id, label, observed, expected, comparison, observedLabel, expectedLabel }) => {
    let status = "pending";
    if (observed !== "" && observed !== null && observed !== undefined
      && observed !== "nao_avaliado") {
      if (comparison === "max") status = Number(observed) <= expected ? "within" : "outside";
      else if (comparison === "below") status = Number(observed) < expected ? "within" : "outside";
      else if (comparison === "exact") status = Number(observed) === expected ? "within" : "outside";
      else if (comparison === "categorical") status = observed === expected ? "within" : "outside";
    }
    checks.push({
      id,
      label,
      observed,
      expected,
      status,
      observedLabel: observedLabel ?? String(observed || "Não informado"),
      expectedLabel,
      source: DAIRY_TECHNICAL_REFERENCE,
    });
  };

  addCheck({
    id: "receivingTemperature",
    label: "Temperatura ao receber",
    observed: quality.receivingTemperature ?? "",
    expected: 10,
    comparison: "max",
    observedLabel: quality.receivingTemperature === "" || quality.receivingTemperature === undefined
      ? "Não informado"
      : `${quality.receivingTemperature} °C`,
    expectedLabel: "≤ 10 °C",
  });
  addCheck({
    id: "afterCoolingTemperature",
    label: "Temperatura após resfriamento",
    observed: quality.afterCoolingTemperature ?? "",
    expected: 4,
    comparison: "below",
    observedLabel: quality.afterCoolingTemperature === "" || quality.afterCoolingTemperature === undefined
      ? "Não informado"
      : `${quality.afterCoolingTemperature} °C`,
    expectedLabel: "< 4 °C",
  });
  addCheck({
    id: "pasteurizationTemperature",
    label: "Temperatura da pasteurização",
    observed: quality.pasteurizationTemperature ?? "",
    expected: product.pasteurizationTemperature,
    comparison: "exact",
    observedLabel: quality.pasteurizationTemperature === "" || quality.pasteurizationTemperature === undefined
      ? "Não informado"
      : `${quality.pasteurizationTemperature} °C`,
    expectedLabel: `${product.pasteurizationTemperature} °C`,
  });
  addCheck({
    id: "pasteurizationTime",
    label: "Tempo de pasteurização",
    observed: quality.pasteurizationTime ?? "",
    expected: product.pasteurizationTime,
    comparison: "exact",
    observedLabel: quality.pasteurizationTime === "" || quality.pasteurizationTime === undefined
      ? "Não informado"
      : `${quality.pasteurizationTime} min`,
    expectedLabel: `${product.pasteurizationTime} min`,
  });
  if (product.afterPasteurizationTemperature !== null) {
    addCheck({
      id: "afterPasteurizationTemperature",
      label: "Temperatura após pasteurização",
      observed: quality.afterPasteurizationTemperature ?? "",
      expected: product.afterPasteurizationTemperature,
      comparison: "exact",
      observedLabel: quality.afterPasteurizationTemperature === "" || quality.afterPasteurizationTemperature === undefined
        ? "Não informado"
        : `${quality.afterPasteurizationTemperature} °C`,
      expectedLabel: `${product.afterPasteurizationTemperature} °C`,
    });
  }
  addCheck({
    id: "coldRoomTemperature",
    label: "Temperatura final da câmara fria",
    observed: quality.coldRoomTemperature ?? "",
    expected: 5,
    comparison: "max",
    observedLabel: quality.coldRoomTemperature === "" || quality.coldRoomTemperature === undefined
      ? "Não informado"
      : `${quality.coldRoomTemperature} °C`,
    expectedLabel: "≤ 5 °C",
  });
  addCheck({
    id: "phosphatase",
    label: "Fosfatase",
    observed: quality.phosphatase ?? "nao_avaliado",
    expected: "negativo",
    comparison: "categorical",
    observedLabel: quality.phosphatase === "positivo" ? "Positivo" : quality.phosphatase === "negativo" ? "Negativo" : "Não informado",
    expectedLabel: "Negativo",
  });
  addCheck({
    id: "peroxidase",
    label: "Peroxidase",
    observed: quality.peroxidase ?? "nao_avaliado",
    expected: "positivo",
    comparison: "categorical",
    observedLabel: quality.peroxidase === "positivo" ? "Positivo" : quality.peroxidase === "negativo" ? "Negativo" : "Não informado",
    expectedLabel: "Positivo",
  });

  const observedCount = checks.filter((check) =>
    check.observed !== "" && check.observed !== null && check.observed !== undefined
    && check.observed !== "nao_avaliado"
  ).length;
  const hasOutside = checks.some((check) => check.status === "outside");
  const hasPending = checks.some((check) => check.status === "pending");
  const summary = observedCount === 0
    ? "Não preenchido"
    : hasOutside
      ? "Fora da referência interna"
      : hasPending
        ? "Pendente"
        : "Dentro da referência interna";
  return { product, checks, observedCount, summary };
}

export function normalizeDairyData(value = {}) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("Os dados do módulo Laticínio estão inválidos.");
  }
  const keys = ["milkTransfers", "costEntries", "productionBatches", "collaborators"];
  for (const key of keys) {
    if (value[key] !== undefined && !Array.isArray(value[key])) {
      throw new Error(`Os dados do Laticínio para “${key}” estão inválidos.`);
    }
  }
  return Object.fromEntries(keys.map((key) => [key, value[key] ?? []]));
}

export function dairyMonth(date) {
  return /^\d{4}-\d{2}-\d{2}$/.test(String(date ?? "")) ? date.slice(0, 7) : "";
}

export function acceptedMilkLiters(transfer) {
  if (transfer.qualityStatus !== "liberado") return 0;
  return Math.max(0, Number(transfer.litersReceived || 0) - Number(transfer.litersRejected || 0));
}

export function calculateMilkCostPerLiter(month, transfers, costEntries) {
  const liters = transfers
    .filter((transfer) => dairyMonth(transfer.date) === month)
    .reduce((sum, transfer) => sum + acceptedMilkLiters(transfer), 0);
  const farmCosts = costEntries.filter((entry) =>
    entry.centerId === "herd" && dairyMonth(entry.date) === month
  );
  if (!liters || !farmCosts.length) return null;
  const totalCost = farmCosts.reduce((sum, entry) => sum + Number(entry.amount || 0), 0);
  return totalCost / liters;
}

export function milkBalanceThrough(date, transfers, batches, excludeBatchId = "") {
  const events = [
    ...transfers
      .filter((transfer) => transfer.date <= date)
      .map((transfer) => ({ date: transfer.date, type: 0, liters: acceptedMilkLiters(transfer) })),
    ...batches
      .filter((batch) => batch.id !== excludeBatchId && batch.date <= date)
      .map((batch) => ({ date: batch.date, type: 1, liters: Number(batch.milkEquivalentLiters || 0) })),
  ].sort((a, b) => a.date.localeCompare(b.date) || a.type - b.type);
  return events.reduce((balance, event) => balance + (event.type === 0 ? event.liters : -event.liters), 0);
}

export function validateMilkBalance(transfers, batches) {
  const dates = [...new Set(batches.map((batch) => batch.date))].sort();
  for (const date of dates) {
    const balance = milkBalanceThrough(date, transfers, batches);
    if (balance < -0.000001) {
      throw new RangeError(`O lote de ${date} excede em ${Math.abs(balance).toFixed(2)} L o leite liberado disponível.`);
    }
  }
  return true;
}

export function calculateBatchCosts(batch, milkCostPerLiter) {
  const processingCost = COST_FIELDS.reduce((sum, field) => sum + Number(batch[field] || 0), 0);
  if (milkCostPerLiter === null || !Number.isFinite(Number(milkCostPerLiter))) {
    return { milkTransferCost: null, processingCost, totalCost: null, unitCost: null };
  }
  const milkTransferCost = Number(batch.milkEquivalentLiters) * Number(milkCostPerLiter);
  const totalCost = milkTransferCost + processingCost;
  const outputQuantity = Number(batch.outputQuantity);
  return {
    milkTransferCost,
    processingCost,
    totalCost,
    unitCost: outputQuantity > 0 ? totalCost / outputQuantity : null,
  };
}

export function summarizeDairy(month, dairy) {
  const transfers = dairy.milkTransfers.filter((transfer) => dairyMonth(transfer.date) === month);
  const costEntries = dairy.costEntries.filter((entry) => dairyMonth(entry.date) === month);
  const batches = dairy.productionBatches.filter((batch) => dairyMonth(batch.date) === month);
  const centerCosts = DAIRY_COST_CENTERS.map((center) => {
    const expenses = costEntries
      .filter((entry) => entry.centerId === center.id)
      .reduce((sum, entry) => sum + Number(entry.amount || 0), 0);
    const batchCosts = batches
      .filter((batch) => batch.productLine === center.id)
      .reduce((sum, batch) => sum + COST_FIELDS.reduce((total, field) => total + Number(batch[field] || 0), 0), 0);
    return { ...center, expenses, batchCosts };
  });
  return {
    transfers,
    costEntries,
    batches,
    litersReceived: transfers.reduce((sum, transfer) => sum + Number(transfer.litersReceived || 0), 0),
    litersAccepted: transfers.reduce((sum, transfer) => sum + acceptedMilkLiters(transfer), 0),
    litersRejected: transfers.reduce((sum, transfer) => sum + Number(transfer.litersRejected || 0), 0),
    litersConsumed: batches.reduce((sum, batch) => sum + Number(batch.milkEquivalentLiters || 0), 0),
    milkCostPerLiter: calculateMilkCostPerLiter(month, dairy.milkTransfers, dairy.costEntries),
    centerCosts,
  };
}
