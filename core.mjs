export const VISIT_DURATION_MINUTES = 240;

export function parseCurrency(value) {
  const normalized = String(value ?? "")
    .trim()
    .replace(/\s|R\$/gi, "");
  if (!normalized) return Number.NaN;

  if (normalized.includes(",")) {
    const integerAndDecimal = normalized.replace(/\./g, "").replace(",", ".");
    return Number(integerAndDecimal);
  }

  if (/^\d{1,3}(?:\.\d{3})+$/.test(normalized)) {
    return Number(normalized.replace(/\./g, ""));
  }

  return Number(normalized);
}

export function calculateCostClosure(unitCost, payers, ticketValue) {
  const cost = Number(unitCost);
  const payerCount = Number(payers);
  const value = Number(ticketValue);
  if (
    String(payers ?? "").trim() === ""
    || String(ticketValue ?? "").trim() === ""
    || !Number.isFinite(cost)
    || cost < 0
    || !Number.isFinite(payerCount)
    || !Number.isInteger(payerCount)
    || payerCount < 0
    || !Number.isFinite(value)
    || value < 0
  ) return null;

  const revenue = payerCount * value;
  return {
    revenue,
    balance: revenue - cost,
    coverage: cost > 0 ? (revenue / cost) * 100 : null,
    costPerPayer: payerCount > 0 ? cost / payerCount : null,
  };
}

export function staffShiftValue(role, shift) {
  if (shift !== "integral" && shift !== "meio-turno" && shift !== "meio-turno-manha") return null;
  const isDriver = String(role || "").toLocaleLowerCase("pt-BR").includes("motorista");
  if (isDriver) return shift === "integral" ? 220 : 110;
  return shift === "integral" ? 150 : 75;
}

export function assertUniqueStaffSchedule(entries, candidate, excludeId = "") {
  const duplicate = entries.find((entry) =>
    entry.id !== excludeId
    && entry.staffId === candidate.staffId
    && entry.date === candidate.date
    && entry.shift === candidate.shift
  );
  if (duplicate) {
    throw new Error(`Já existe um lançamento para ${candidate.staffName} em ${candidate.date} neste turno.`);
  }
}

export function staffScheduleTotal(entries, fromDate, toDate) {
  return entries
    .filter((entry) => entry.date >= fromDate && entry.date <= toDate)
    .reduce((sum, entry) => sum + Number(entry.value || 0), 0);
}

export function staffScheduleTotalsByPerson(entries, fromDate, toDate) {
  const totals = new Map();
  for (const entry of entries) {
    if (entry.date < fromDate || entry.date > toDate) continue;
    const key = entry.staffId || entry.staffName;
    if (!totals.has(key)) {
      totals.set(key, {
        staffId: entry.staffId,
        staffName: entry.staffName,
        value: 0,
        days: 0,
      });
    }
    const total = totals.get(key);
    total.value += Number(entry.value || 0);
    total.days += 1;
  }
  return [...totals.values()].sort((a, b) => a.staffName.localeCompare(b.staffName, "pt-BR"));
}

export function refreshClosedStaffWeeks(closedWeeks, entries) {
  return closedWeeks.map((week) => ({
    ...week,
    total: staffScheduleTotal(entries, week.from, week.to),
    payments: staffScheduleTotalsByPerson(entries, week.from, week.to).map((person) => ({
      staffId: person.staffId,
      staffName: person.staffName,
      days: person.days,
      value: person.value,
    })),
  }));
}

export function summarizeUtilityCosts(estimate) {
  const students = Number(estimate.students);
  if (!Number.isFinite(students) || students <= 0) {
    throw new RangeError("Informe uma quantidade válida de alunos maior que zero.");
  }
  const rows = [
    {
      label: "Energia elétrica",
      ...estimate.energy,
      consumption: estimate.energy?.consumption ?? estimate.energy?.consumptionMax ?? estimate.energy?.consumptionMin ?? 0,
      cost: estimate.energy?.cost ?? estimate.energy?.costMax ?? estimate.energy?.costMin ?? 0,
    },
    {
      label: "Água potável",
      ...estimate.water,
      consumption: estimate.water?.consumption ?? estimate.water?.consumptionMax ?? estimate.water?.consumptionMin ?? 0,
      cost: estimate.water?.cost ?? estimate.water?.costMax ?? estimate.water?.costMin ?? 0,
    },
    {
      label: "Taxa de esgoto",
      consumption: 0,
      consumptionMin: 0,
      consumptionMax: 0,
      unit: "m³",
      ...estimate.sewage,
      cost: estimate.sewage?.cost ?? estimate.sewage?.costMax ?? estimate.sewage?.costMin ?? 0,
    },
  ];
  for (const row of rows) {
    const values = [row.consumption, row.cost].map(Number);
    if (values.some((value) => !Number.isFinite(value) || value < 0)) {
      throw new RangeError(`Informe um valor válido para ${row.label.toLocaleLowerCase("pt-BR")}.`);
    }
    [row.consumption, row.cost] = values;
    row.consumptionMin = row.consumption;
    row.consumptionMax = row.consumption;
    row.costMin = row.cost;
    row.costMax = row.cost;
  }
  const total = rows.reduce((sum, row) => sum + row.cost, 0);
  return {
    rows,
    total,
    totalMin: total,
    totalMax: total,
    perStudent: total / students,
    perStudentMin: total / students,
    perStudentMax: total / students,
  };
}

export function summarizeExpenses(financeItems, closedStaffWeeks, vehicleOperatingTotal = 0, utilityEstimates = []) {
  const closedWeeks = closedStaffWeeks
    .filter((week) => week.from && week.to)
    .sort((a, b) => a.from.localeCompare(b.from));
  const paymentTotal = closedWeeks.reduce((sum, week) => {
    const paymentsTotal = (week.payments || []).reduce((paymentSum, payment) => paymentSum + Number(payment.value || 0), 0);
    return sum + Number(week.total ?? paymentsTotal);
  }, 0);
  const financeTotal = financeItems.reduce(
    (sum, item) => sum + Number(item.quantity ?? item.perStudent ?? 0) * Number(item.unitCost || 0),
    0,
  );
  const summarizedUtilityEstimates = utilityEstimates.map((estimate) => ({
    ...estimate,
    summary: summarizeUtilityCosts(estimate),
  }));
  const utilityCosts = summarizedUtilityEstimates.reduce((totals, estimate) => {
    totals.energyMin += estimate.summary.rows[0].costMin;
    totals.energyMax += estimate.summary.rows[0].costMax;
    totals.waterMin += estimate.summary.rows[1].costMin;
    totals.waterMax += estimate.summary.rows[1].costMax;
    totals.sewageMin += estimate.summary.rows[2].costMin;
    totals.sewageMax += estimate.summary.rows[2].costMax;
    return totals;
  }, { energyMin: 0, energyMax: 0, waterMin: 0, waterMax: 0, sewageMin: 0, sewageMax: 0 });
  const waterAndSewageMin = utilityCosts.waterMin + utilityCosts.sewageMin;
  const waterAndSewageMax = utilityCosts.waterMax + utilityCosts.sewageMax;
  const utilityEstimateMin = utilityCosts.energyMin + utilityCosts.waterMin + utilityCosts.sewageMin;
  const utilityEstimateMax = utilityCosts.energyMax + utilityCosts.waterMax + utilityCosts.sewageMax;
  const totalMin = paymentTotal + financeTotal + Number(vehicleOperatingTotal || 0) + utilityEstimateMin;
  const totalMax = paymentTotal + financeTotal + Number(vehicleOperatingTotal || 0) + utilityEstimateMax;
  return {
    closedWeeks,
    financeItems,
    utilityEstimates: summarizedUtilityEstimates,
    paymentTotal,
    financeTotal,
    vehicleOperatingTotal: Number(vehicleOperatingTotal || 0),
    utilityCosts,
    waterAndSewageMin,
    waterAndSewageMax,
    utilityEstimateMin,
    utilityEstimateMax,
    totalMin,
    totalMax,
    total: totalMin,
  };
}

export function calculateVehicleOperatingCosts(visits, schools, vehicles, parameters, spreadsheetTrips = SPREADSHEET_VEHICLE_TRIPS) {
  const dieselPricePerLiter = Number(parameters.dieselPricePerLiter);
  const kilometersPerLiter = Number(parameters.kilometersPerLiter);
  const tireCostPerKm = Number(parameters.tireCostPerKm);
  const oilAndFiltersCostPerKm = Number(parameters.oilAndFiltersCostPerKm);
  const mechanicalMaintenanceCostPerKm = Number(parameters.mechanicalMaintenanceCostPerKm);
  const nonFuelCostPerKm = tireCostPerKm + oilAndFiltersCostPerKm + mechanicalMaintenanceCostPerKm;

  if (!Number.isFinite(dieselPricePerLiter) || dieselPricePerLiter < 0
    || !Number.isFinite(kilometersPerLiter) || kilometersPerLiter <= 0
    || ![tireCostPerKm, oilAndFiltersCostPerKm, mechanicalMaintenanceCostPerKm].every((cost) => Number.isFinite(cost) && cost >= 0)) {
    throw new RangeError("Informe parâmetros válidos para calcular o custo dos veículos.");
  }

  const lines = visits
    .filter((visit) => visit.status === "concluída" && Array.isArray(visit.vehicleIds) && visit.vehicleIds.length)
    .map((visit) => {
      const selectedVehicleIds = new Set(visit.vehicleIds);
      const assignedVehicles = vehicles.filter((vehicle) => selectedVehicleIds.has(vehicle.id));
      const assignedCounts = new Map(assignedVehicles.map((vehicle) => {
        const available = Number(vehicle.quantity || 1);
        const count = Number(visit.vehicleCounts?.[vehicle.id] ?? available);
        if (!Number.isInteger(count) || count < 1 || count > available) {
          throw new RangeError(`A quantidade de ${vehicle.name} na visita precisa estar entre 1 e ${available}.`);
        }
        return [vehicle.id, count];
      }));
      const vehicleCount = [...assignedCounts.values()].reduce((sum, count) => sum + count, 0);
      const school = schools.find((item) => item.id === visit.schoolId)
        || schools.find((item) => item.name === visit.schoolName);
      const distance = visit.site === "Case Ilha Verde"
        ? Number(school?.distanceIlha || 0)
        : visit.site === "Case Viver" || !visit.site
          ? Number(school?.distanceViver || 0)
          : 0;
      const hasDistance = Number.isFinite(distance) && distance > 0;
      const kilometers = hasDistance ? distance * 2 * vehicleCount : 0;
      const fuelLiters = kilometersPerLiter ? kilometers / kilometersPerLiter : 0;
      const fuelCost = fuelLiters * dieselPricePerLiter;
      const maintenanceCost = kilometers * nonFuelCostPerKm;
      const totalCost = fuelCost + maintenanceCost;

      return {
        date: visit.date,
        schoolName: visit.schoolName || school?.name || "Escola não identificada",
        groupName: visit.title || "Turma não informada",
        source: "Visita cadastrada",
        students: Number(visit.students || 0),
        vehicleNames: assignedVehicles.map((vehicle) => {
          const count = assignedCounts.get(vehicle.id);
          return `${vehicle.name}${count > 1 ? ` × ${count}` : ""}`;
        }).join(", "),
        vehicleCount,
        oneWayDistance: hasDistance ? distance : null,
        kilometers,
        fuelLiters,
        fuelCost,
        maintenanceCost,
        totalCost,
        costPerStudent: visit.students ? totalCost / Number(visit.students) : 0,
        hasDistance,
      };
    })
    .filter((line) => line.vehicleCount > 0);
  const spreadsheetLines = spreadsheetTrips.map((trip) => {
    const distance = Number(trip.oneWayDistance);
    const movements = Number(trip.movements);
    const students = Number(trip.students);
    const kilometers = distance * movements;
    const fuelLiters = kilometers / kilometersPerLiter;
    const fuelCost = fuelLiters * dieselPricePerLiter;
    const maintenanceCost = kilometers * nonFuelCostPerKm;
    const totalCost = fuelCost + maintenanceCost;

    return {
      date: trip.date,
      schoolName: trip.schoolName,
      groupName: trip.category,
      source: "Planilha · novembro/2026",
      students,
      vehicleNames: "Ônibus · veículo não especificado",
      vehicleCount: 1,
      oneWayDistance: distance,
      kilometers,
      fuelLiters,
      fuelCost,
      maintenanceCost,
      totalCost,
      costPerStudent: students ? totalCost / students : 0,
      hasDistance: true,
    };
  });
  const allLines = [...spreadsheetLines, ...lines].sort((a, b) => String(a.date).localeCompare(String(b.date)));
  const pricedLines = allLines.filter((line) => line.hasDistance);
  const totalKm = pricedLines.reduce((sum, line) => sum + line.kilometers, 0);
  const totalStudents = pricedLines.reduce((sum, line) => sum + line.students, 0);
  const fuelLiters = pricedLines.reduce((sum, line) => sum + line.fuelLiters, 0);
  const fuelCost = pricedLines.reduce((sum, line) => sum + line.fuelCost, 0);
  const maintenanceCost = pricedLines.reduce((sum, line) => sum + line.maintenanceCost, 0);
  const totalCost = fuelCost + maintenanceCost;
  const schoolsByName = new Map();

  for (const line of pricedLines) {
    if (!schoolsByName.has(line.schoolName)) {
      schoolsByName.set(line.schoolName, { schoolName: line.schoolName, trips: 0, students: 0, kilometers: 0, totalCost: 0 });
    }
    const schoolSummary = schoolsByName.get(line.schoolName);
    schoolSummary.trips += 1;
    schoolSummary.students += line.students;
    schoolSummary.kilometers += line.kilometers;
    schoolSummary.totalCost += line.totalCost;
  }

  const bySchool = [...schoolsByName.values()]
    .map((school) => ({ ...school, costPerStudent: school.students ? school.totalCost / school.students : 0 }))
    .sort((a, b) => a.schoolName.localeCompare(b.schoolName, "pt-BR"));

  return {
    lines: allLines,
    bySchool,
    trips: allLines.length,
    missingDistance: allLines.filter((line) => !line.hasDistance).length,
    totalKm,
    totalStudents,
    fuelLiters,
    fuelCost,
    maintenanceCost,
    totalCost,
    costPerStudent: totalStudents ? totalCost / totalStudents : 0,
    costPerKm: dieselPricePerLiter / kilometersPerLiter + nonFuelCostPerKm,
  };
}

export const SPREADSHEET_VEHICLE_TRIPS = [
  { date: "2026-11-10", schoolName: "Viamópolis", category: "Regular", students: 61, oneWayDistance: 2.8, movements: 2 },
  { date: "2026-11-11", schoolName: "Viamópolis", category: "Regular", students: 59, oneWayDistance: 2.8, movements: 2 },
  { date: "2026-11-12", schoolName: "Santa Isabel", category: "Formandos 9º Ano", students: 72, oneWayDistance: 7.8, movements: 2 },
  { date: "2026-11-12", schoolName: "Viamópolis", category: "Regular", students: 55, oneWayDistance: 2.8, movements: 2 },
  { date: "2026-11-13", schoolName: "Santa Isabel", category: "Formandos Ens. Médio", students: 55, oneWayDistance: 7.8, movements: 2 },
  { date: "2026-11-13", schoolName: "Viamópolis", category: "Regular", students: 59, oneWayDistance: 2.8, movements: 2 },
  { date: "2026-11-16", schoolName: "Viamópolis", category: "Regular", students: 55, oneWayDistance: 2.8, movements: 2 },
  { date: "2026-11-16", schoolName: "Santa Isabel", category: "Formandos 9º Ano", students: 24, oneWayDistance: 7.8, movements: 2 },
  { date: "2026-11-17", schoolName: "Viamópolis", category: "Regular", students: 53, oneWayDistance: 2.8, movements: 2 },
  { date: "2026-11-17", schoolName: "Santa Isabel", category: "Regular", students: 67, oneWayDistance: 7.8, movements: 2 },
  { date: "2026-11-18", schoolName: "Santa Isabel", category: "Regular (Manhã/Sup.)", students: 59, oneWayDistance: 7.8, movements: 2 },
  { date: "2026-11-18", schoolName: "Santa Isabel", category: "Regular (Tarde/Inf.)", students: 74, oneWayDistance: 7.8, movements: 2 },
  { date: "2026-11-19", schoolName: "Santa Isabel", category: "Regular (Manhã/Sup.)", students: 75, oneWayDistance: 7.8, movements: 2 },
  { date: "2026-11-19", schoolName: "Santa Isabel", category: "Regular (Tarde/Inf.)", students: 100, oneWayDistance: 7.8, movements: 2 },
  { date: "2026-11-24", schoolName: "Viamópolis", category: "Formandos 9º Ano", students: 45, oneWayDistance: 2.8, movements: 2 },
  { date: "2026-11-24", schoolName: "Santa Isabel", category: "Regular", students: 88, oneWayDistance: 7.8, movements: 2 },
  { date: "2026-11-25", schoolName: "Viamópolis", category: "Formandos Ens. Médio", students: 39, oneWayDistance: 2.8, movements: 2 },
  { date: "2026-11-25", schoolName: "Santa Isabel", category: "Regular", students: 57, oneWayDistance: 7.8, movements: 2 },
].map((trip) => Object.freeze(trip));

export const DEFAULT_SCHEDULE = [
  { id: "acolhida", label: "Acolhida e orientações", minutes: 15, kind: "shared" },
  { id: "primeiro-ciclo", label: "Primeira vivência nos dois espaços", minutes: 80, kind: "rotation" },
  { id: "lanche", label: "Lanche e hidratação", minutes: 20, kind: "shared" },
  { id: "transicao", label: "Transição e deslocamento", minutes: 20, kind: "shared" },
  { id: "segundo-ciclo", label: "Troca de espaço e segunda vivência", minutes: 80, kind: "rotation" },
  { id: "encerramento", label: "Partilha, recreação e encerramento", minutes: 25, kind: "shared" },
];

export const DEFAULT_PROGRAMS = [
  {
    id: "educacao-infantil",
    name: "Educação Infantil · trilha curta",
    stage: "Educação Infantil",
    age: "5 a 7 anos",
    site: "Case Viver",
    durationMinutes: VISIT_DURATION_MINUTES,
    objective: "Cuidar, brincar e educar.",
    introduction: "Experiências de educação infantil relacionadas aos campos de experiência da BNCC.",
    activities: [
      "Acolhida, organização de pertences, banheiro e água.",
      "Orientações para a visita e segurança da turma.",
      "Trilha curta: observação de árvores e arbustos; observação de insetos com lupas e escuta das aves.",
      "Descida em direção ao lago e observação de borboletas; volta ao lago com paradas para conversar sobre plantas e insetos.",
      "Registro das percepções em forma de desenho, na área da figueira.",
      "Lanche e brincadeiras nos espaços disponíveis: brinquedos, quadra de areia e petecas.",
    ],
    schedule: [
      { id: "infantil-chegada", label: "Chegada, pertences, banheiro e água", minutes: 10, kind: "shared" },
      { id: "infantil-orientacao", label: "Acolhida e orientações de segurança", minutes: 10, kind: "shared" },
      { id: "infantil-trilha", label: "Trilha curta: árvores, arbustos, insetos e aves", minutes: 50, kind: "program" },
      { id: "infantil-lago", label: "Lago: observação de plantas, insetos e borboletas", minutes: 50, kind: "program" },
      { id: "infantil-desenho", label: "Registro em desenho na área da figueira", minutes: 35, kind: "program" },
      { id: "infantil-lanche", label: "Lanche e hidratação", minutes: 20, kind: "shared" },
      { id: "infantil-recreacao", label: "Brincadeiras e espaços disponíveis", minutes: 55, kind: "program" },
      { id: "infantil-encerramento", label: "Organização e encerramento", minutes: 10, kind: "shared" },
    ],
  },
  {
    id: "fundamental-i",
    name: "Ensino Fundamental I · trilha média",
    stage: "Ensino Fundamental I",
    age: "8 a 10 anos",
    site: "Case Viver",
    durationMinutes: VISIT_DURATION_MINUTES,
    objective: "Cuidar, brincar e educar.",
    introduction: "Observação da natureza, registro por fotografia e desenho com tinta guache.",
    activities: [
      "Acolhida, organização de pertences, banheiro e água.",
      "Trilha média acompanhada por instrutores e professores: árvores, arbustos, insetos com lupas e sons das aves.",
      "Observação de borboletas durante o percurso; a proposta menciona coleta e posterior soltura.",
      "Volta ao lago com paradas de observação e informações sobre plantas e insetos.",
      "Passagem pelo mirante da sanga com auxílio de corda e retorno pelo meio da mata até a figueira.",
      "Relato das percepções, fotografia de insetos e desenhos com tinta guache.",
      "Lanche e atividades recreativas nos espaços indicados.",
    ],
    schedule: [
      { id: "fund1-chegada", label: "Chegada, pertences, banheiro e água", minutes: 10, kind: "shared" },
      { id: "fund1-orientacao", label: "Acolhida e orientações da trilha", minutes: 10, kind: "shared" },
      { id: "fund1-trilha", label: "Trilha média: observação de plantas, insetos e aves", minutes: 65, kind: "program" },
      { id: "fund1-lago", label: "Lago, mirante da sanga e percurso pela mata", minutes: 40, kind: "program" },
      { id: "fund1-registro", label: "Fotografia e desenho com tinta guache", minutes: 30, kind: "program" },
      { id: "fund1-lanche", label: "Lanche e hidratação", minutes: 20, kind: "shared" },
      { id: "fund1-recreacao", label: "Brincadeiras e espaços disponíveis", minutes: 55, kind: "program" },
      { id: "fund1-encerramento", label: "Organização e encerramento", minutes: 10, kind: "shared" },
    ],
  },
  {
    id: "fundamental-ii-viver",
    name: "Ensino Fundamental II · trilha longa",
    stage: "Ensino Fundamental II",
    age: "10 a 12 anos",
    site: "Case Viver",
    durationMinutes: VISIT_DURATION_MINUTES,
    objective: "Cuidar e educar; trabalhar o cuidado com o solo e a água e a necessidade da redução de lixo.",
    introduction: "Trilha longa de aproximadamente 40 minutos, conforme a proposta.",
    activities: [
      "Acolhida, organização de pertences, banheiro e água.",
      "Trilha longa (cerca de 40 minutos): observação de plantas, insetos, aves e mamíferos, quando possível.",
      "Paradas junto ao lago, mirante da sanga, passagem com auxílio de corda e ponte de madeira.",
      "Retorno pela mata, observação do campo e de figueiras estranguladoras características do Pampa.",
      "Conversa sobre ecossistema, diferenças de clima e umidade, cuidado com o solo e a água e redução de resíduos.",
      "Fotografia de insetos e aves; breve relato das percepções na área da figueira.",
      "Lanche e recreação nos espaços previstos.",
    ],
    schedule: [
      { id: "fund2-chegada", label: "Chegada, pertences, banheiro e água", minutes: 10, kind: "shared" },
      { id: "fund2-orientacao", label: "Acolhida e orientações de segurança", minutes: 10, kind: "shared" },
      { id: "fund2-trilha", label: "Trilha longa (40 min) e observação ambiental", minutes: 40, kind: "program" },
      { id: "fund2-conversa", label: "Água, solo, clima, ecossistema e resíduos", minutes: 40, kind: "program" },
      { id: "fund2-registro", label: "Fotografias e relato das percepções", minutes: 25, kind: "program" },
      { id: "fund2-lanche", label: "Lanche e hidratação", minutes: 20, kind: "shared" },
      { id: "fund2-recreacao", label: "Brincadeiras e espaços disponíveis", minutes: 75, kind: "program" },
      { id: "fund2-encerramento", label: "Organização e encerramento", minutes: 20, kind: "shared" },
    ],
    materials: ["Cola", "Folhas coletadas na trilha", "Giz de cera", "Papelão", "Pincel", "Tesoura", "Tinta guache"],
  },
  {
    id: "medio-ilha-verde",
    name: "Fundamental II / Ensino Médio · Ilha Verde",
    stage: "Ensino Fundamental II e Ensino Médio",
    age: "12 a 17 anos",
    site: "Case Ilha Verde",
    durationMinutes: VISIT_DURATION_MINUTES,
    objective: "Cuidar e educar.",
    introduction: "Visita aos espaços ambientais e produtivos descritos na proposta.",
    activities: [
      "Recepção, organização de pertences, banheiro e água.",
      "Introdução à produção de oliveiras e à ciclagem de nutrientes no solo.",
      "Deslocamento em trator até o Case Agro e visita aos animais, ao biodigestor e às leiras de adubo.",
      "Passagem pela usina fotovoltaica e visita à fábrica de água, conforme roteiro e liberação da equipe.",
      "Retorno ao Case Ilha Verde, lanche e atividades recreativas nos espaços disponíveis.",
      "Atividade sugerida na proposta: poema e discussão sobre preservação ambiental em matriz urbana; meditação coletiva.",
    ],
    schedule: [
      { id: "medio-chegada", label: "Recepção, pertences, banheiro e água", minutes: 10, kind: "shared" },
      { id: "medio-oliveiras", label: "Oliveiras e ciclagem de nutrientes", minutes: 25, kind: "program" },
      { id: "medio-agro", label: "Case Agro: animais, biodigestor e adubo", minutes: 45, kind: "program" },
      { id: "medio-energia-agua", label: "Usina fotovoltaica e fábrica de água", minutes: 45, kind: "program" },
      { id: "medio-atividade", label: "Poema e discussão sobre preservação ambiental", minutes: 30, kind: "program" },
      { id: "medio-lanche", label: "Lanche e hidratação", minutes: 20, kind: "shared" },
      { id: "medio-recreacao", label: "Atividades recreativas disponíveis", minutes: 55, kind: "program" },
      { id: "medio-encerramento", label: "Organização e encerramento", minutes: 10, kind: "shared" },
    ],
  },
  {
    id: "formandos-9o-ano",
    name: "Formandos · 9º Ano",
    stage: "Formandos",
    age: "9º Ano",
    site: "Case Viver",
    durationMinutes: VISIT_DURATION_MINUTES,
    objective: "Cuidar e educar; reforçar o cuidado com o solo, a água e o ambiente.",
    introduction: "Roteiro de formatura do 9º Ano com trilha, atividades ambientais e recreação.",
    activities: [
      "Acolhida, organização de pertences, banheiro e água.",
      "Trilha longa acompanhada pela equipe com observação de plantas, insetos, aves e mamíferos quando possível.",
      "Paradas no lago, no mirante da sanga e na ponte de madeira.",
      "Conversa sobre ecossistema, solo, água, clima e redução de resíduos.",
      "Registro das percepções e atividades educativas na área da figueira.",
      "Lanche e recreação nos espaços previstos.",
    ],
    schedule: [
      { id: "form9-chegada", label: "Chegada, pertences, banheiro e água", minutes: 10, kind: "shared" },
      { id: "form9-orientacao", label: "Acolhida e orientações de segurança", minutes: 10, kind: "shared" },
      { id: "form9-trilha", label: "Trilha longa e observação ambiental", minutes: 40, kind: "program" },
      { id: "form9-conversa", label: "Água, solo, clima, ecossistema e resíduos", minutes: 40, kind: "program" },
      { id: "form9-registro", label: "Registro e atividade educativa", minutes: 25, kind: "program" },
      { id: "form9-lanche", label: "Lanche e hidratação", minutes: 20, kind: "shared" },
      { id: "form9-recreacao", label: "Brincadeiras e espaços disponíveis", minutes: 75, kind: "program" },
      { id: "form9-encerramento", label: "Organização e encerramento", minutes: 20, kind: "shared" },
    ],
  },
  {
    id: "formandos-ensino-medio",
    name: "Formandos · Ensino Médio",
    stage: "Formandos",
    age: "Ensino Médio",
    site: "Case Ilha Verde",
    durationMinutes: VISIT_DURATION_MINUTES,
    objective: "Cuidar, educar e celebrar a formação com experiências ambientais e produtivas.",
    introduction: "Roteiro de formatura do Ensino Médio pelos espaços ambientais e produtivos do complexo.",
    activities: [
      "Recepção, organização de pertences, banheiro e água.",
      "Introdução à produção de oliveiras e à ciclagem de nutrientes no solo.",
      "Visita ao Case Agro, ao biodigestor e às leiras de adubo.",
      "Passagem pela usina fotovoltaica e pela fábrica de água, conforme liberação da equipe.",
      "Atividade de reflexão sobre preservação ambiental e encerramento coletivo.",
      "Lanche e atividades recreativas nos espaços disponíveis.",
    ],
    schedule: [
      { id: "formmedio-chegada", label: "Recepção, pertences, banheiro e água", minutes: 10, kind: "shared" },
      { id: "formmedio-oliveiras", label: "Oliveiras e ciclagem de nutrientes", minutes: 25, kind: "program" },
      { id: "formmedio-agro", label: "Case Agro: animais, biodigestor e adubo", minutes: 45, kind: "program" },
      { id: "formmedio-energia-agua", label: "Usina fotovoltaica e fábrica de água", minutes: 45, kind: "program" },
      { id: "formmedio-reflexao", label: "Reflexão e encerramento coletivo", minutes: 30, kind: "program" },
      { id: "formmedio-lanche", label: "Lanche e hidratação", minutes: 20, kind: "shared" },
      { id: "formmedio-recreacao", label: "Atividades recreativas disponíveis", minutes: 55, kind: "program" },
      { id: "formmedio-encerramento", label: "Organização e encerramento", minutes: 10, kind: "shared" },
    ],
  },
];

DEFAULT_PROGRAMS.splice(1, 0, {
  ...DEFAULT_PROGRAMS[0],
  id: "pre-3-a-4-anos",
  name: "Pré · trilha curta",
  stage: "Pré",
  age: "3 a 4 anos",
});

export function parseDate(date) {
  const [year, month, day] = String(date || "").split("-").map(Number);
  return year && month && day ? new Date(year, month - 1, day) : null;
}

export function dateKey(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function todayKey(now = new Date()) {
  return dateKey(now);
}

export function monthKey(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

export function formatDate(dateString, options = { day: "numeric", month: "short", year: "numeric" }) {
  const date = parseDate(dateString);
  if (!date) return "Data não informada";
  return new Intl.DateTimeFormat("pt-BR", options).format(date);
}

export function addMinutes(timeString, minutes) {
  const [hours, mins] = String(timeString || "08:00").split(":").map(Number);
  const total = (hours * 60 + mins + minutes) % (24 * 60);
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}

export function formatCurrency(amount) {
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(Number(amount) || 0);
}

export function studentSplit(total) {
  const count = Number(total);
  if (!Number.isSafeInteger(count) || count < 1) {
    throw new RangeError("A visitação deve ter um número inteiro positivo de alunos.");
  }
  return [Math.ceil(count / 2), Math.floor(count / 2)];
}

export function validateSchedule(blocks) {
  if (!Array.isArray(blocks) || blocks.length === 0) {
    throw new Error("Inclua ao menos uma etapa na agenda.");
  }
  for (const block of blocks) {
    if (!Number.isInteger(Number(block.minutes)) || Number(block.minutes) < 1 || Number(block.minutes) > VISIT_DURATION_MINUTES) {
      throw new RangeError("Cada etapa precisa ter uma duração entre 1 e 240 minutos.");
    }
    if (!String(block.label || "").trim()) {
      throw new Error("Preencha o nome de todas as etapas.");
    }
  }
  const total = blocks.reduce((sum, block) => sum + Number(block.minutes), 0);
  if (total !== VISIT_DURATION_MINUTES) {
    throw new RangeError(`A soma das etapas precisa ser exatamente 4 horas (240 minutos). Agora: ${total} min.`);
  }
  return true;
}

export function buildVisitTimeline(visit, blocks = DEFAULT_SCHEDULE, program = null) {
  validateSchedule(blocks);
  const [firstGroup, secondGroup] = studentSplit(Number(visit.students));
  const isInterleaved = visit.mode !== "program";
  let elapsed = 0;
  return blocks.map((block, index) => {
    const startsAt = addMinutes(visit.startTime, elapsed);
    elapsed += Number(block.minutes);
    const endsAt = addMinutes(visit.startTime, elapsed);
    const rotation = isInterleaved && block.kind === "rotation"
      ? index === blocks.findIndex((entry) => entry.kind === "rotation") ? 1 : 2
      : 0;
    return {
      ...block,
      minutes: Number(block.minutes),
      startsAt,
      endsAt,
      rotation,
      location: program?.site ?? visit.site,
      programName: program?.name ?? "",
      groupA: rotation ? rotation === 2 ? "Case Ilha Verde" : "Case Viver" : program?.site ?? visit.site,
      groupB: rotation ? rotation === 2 ? "Case Viver" : "Case Ilha Verde" : program?.site ?? visit.site,
      groupASize: isInterleaved ? rotation ? firstGroup : 0 : Number(visit.students),
      groupBSize: isInterleaved && rotation ? secondGroup : 0,
    };
  });
}

export function directionsUrl(origin, destination) {
  const from = String(origin || "").trim();
  const to = String(destination || "").trim();
  if (!from || !to) throw new Error("Informe a origem e o destino do trajeto.");
  const url = new URL("https://www.google.com/maps/dir/");
  url.searchParams.set("api", "1");
  url.searchParams.set("origin", from);
  url.searchParams.set("destination", to);
  url.searchParams.set("travelmode", "driving");
  return url.href;
}

export function estimateVisitCosts(visits, items, fromDate = todayKey()) {
  const upcoming = visits
    .filter((visit) => visit.status !== "cancelada" && visit.date >= fromDate);
  const children = upcoming
    .reduce((sum, visit) => sum + Number(visit.students || 0), 0);
  const lines = items.filter((item) => item.category !== "Limpeza e higiene").map((item) => {
    if (item.quantity !== undefined && item.quantity !== null && item.quantity !== "") {
      const quantity = Number(item.quantity || 0);
      const subtotal = quantity * Number(item.unitCost || 0);
      return { ...item, quantity, subtotal };
    }
    const applicableVisits = !item.site || item.site === "Complexo (geral)"
      ? upcoming
      : upcoming.filter((visit) => visit.site === item.site);
    const applicableChildren = applicableVisits.reduce((sum, visit) => sum + Number(visit.students || 0), 0);
    const quantity = Number(item.perStudent || 0) * applicableChildren;
    const subtotal = quantity * Number(item.unitCost || 0);
    return { ...item, quantity, subtotal };
  });
  return {
    children,
    visits: upcoming.length,
    lines,
    total: lines.reduce((sum, line) => sum + line.subtotal, 0),
    filledLines: lines.filter((line) => Number(line.unitCost) > 0).length,
  };
}

export function formatCsv(rows) {
  return rows.map((row) => row.map((value) => {
    const text = String(value ?? "");
    return `"${text.replaceAll('"', '""')}"`;
  }).join(";")).join("\r\n");
}
