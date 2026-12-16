import test from "node:test";
import assert from "node:assert/strict";

import {
  DEFAULT_SCHEDULE,
  DEFAULT_PROGRAMS,
  VISIT_DURATION_MINUTES,
  addMinutes,
  assertUniqueStaffSchedule,
  buildVisitTimeline,
  calculateCostClosure,
  calculateVehicleOperatingCosts,
  directionsUrl,
  estimateVisitCosts,
  formatCsv,
  parseCurrency,
  refreshClosedStaffWeeks,
  staffScheduleTotal,
  staffScheduleTotalsByPerson,
  staffShiftValue,
  summarizeUtilityCosts,
  summarizeExpenses,
  studentSplit,
  validateSchedule,
} from "./core.mjs";

test("converte valores em reais com formatos brasileiro e numérico", () => {
  assert.equal(parseCurrency("1.000,00"), 1000);
  assert.equal(parseCurrency("R$ 1.234,56"), 1234.56);
  assert.equal(parseCurrency("1000"), 1000);
  assert.equal(parseCurrency("1000.50"), 1000.5);
  assert.equal(parseCurrency("1.000"), 1000);
  assert.ok(Number.isNaN(parseCurrency("")));
});

test("confronta custo da unidade com pagantes e valor arrecadado", () => {
  const result = calculateCostClosure(10305.853354346667, 807, 40);
  assert.equal(result.revenue, 32280);
  assert.ok(Math.abs(result.balance - 21974.146645653333) < 0.000001);
  assert.ok(Math.abs(result.coverage - 313.22) < 0.01);
  assert.ok(Math.abs(result.costPerPayer - 12.77) < 0.01);
  assert.equal(calculateCostClosure(-1, 807, 40), null);
  assert.equal(calculateCostClosure(10305, "", 40), null);
});

test("inclui roteiros separados para formandos do 9º ano e ensino médio", () => {
  const ids = DEFAULT_PROGRAMS.map((program) => program.id);
  assert.ok(ids.includes("formandos-9o-ano"));
  assert.ok(ids.includes("formandos-ensino-medio"));

  const names = DEFAULT_PROGRAMS.map((program) => program.name);
  assert.ok(names.includes("Formandos · 9º Ano"));
  assert.ok(names.includes("Formandos · Ensino Médio"));
});

test("divide os alunos em dois grupos equilibrados, inclusive turmas maiores que quarenta", () => {
  assert.deepEqual(studentSplit(40), [20, 20]);
  assert.deepEqual(studentSplit(39), [20, 19]);
  assert.deepEqual(studentSplit(41), [21, 20]);
  assert.deepEqual(studentSplit(1), [1, 0]);
});

test("rejeita quantidades vazias, fracionárias, inválidas ou fora da faixa segura", () => {
  for (const value of [0, -1, 1.5, Number.NaN, Number.MAX_SAFE_INTEGER + 1]) {
    assert.throws(() => studentSplit(value), RangeError);
  }
});

test("calcula o valor do colaborador e do motorista por turno", () => {
  assert.equal(staffShiftValue("Apoio", "integral"), 150);
  assert.equal(staffShiftValue("Recepção", "meio-turno"), 75);
  assert.equal(staffShiftValue("Recepção", "meio-turno-manha"), 75);
  assert.equal(staffShiftValue("Motorista", "integral"), 220);
  assert.equal(staffShiftValue("motorista de apoio", "meio-turno"), 110);
  assert.equal(staffShiftValue("motorista de apoio", "meio-turno-manha"), 110);
  assert.equal(staffShiftValue("Motorista", ""), null);
});

test("rejeita lançamentos duplicados da mesma pessoa, data e turno, mas permite editar o existente", () => {
  const entries = [{
    id: "schedule-1",
    staffId: "person-1",
    staffName: "Ana",
    date: "2030-01-07",
    shift: "meio-turno",
  }];
  const candidate = { ...entries[0], id: "schedule-2" };

  assert.throws(() => assertUniqueStaffSchedule(entries, candidate), /Já existe um lançamento/);
  assert.doesNotThrow(() => assertUniqueStaffSchedule(entries, entries[0], entries[0].id));
  assert.doesNotThrow(() => assertUniqueStaffSchedule(entries, { ...candidate, date: "2030-01-08" }));
});

test("soma apenas os lançamentos dentro da semana selecionada", () => {
  const total = staffScheduleTotal([
    { date: "2030-01-06", value: 150 },
    { date: "2030-01-07", value: 75 },
    { date: "2030-01-13", value: 220 },
  ], "2030-01-06", "2030-01-12");

  assert.equal(total, 225);
});

test("consolida o fechamento semanal por colaborador", () => {
  const totals = staffScheduleTotalsByPerson([
    { staffId: "p1", staffName: "Ana", date: "2030-01-07", value: 150 },
    { staffId: "p1", staffName: "Ana", date: "2030-01-08", value: 75 },
    { staffId: "p2", staffName: "Bruno", date: "2030-01-07", value: 220 },
  ], "2030-01-06", "2030-01-12");

  assert.deepEqual(totals, [
    { staffId: "p1", staffName: "Ana", value: 225, days: 2 },
    { staffId: "p2", staffName: "Bruno", value: 220, days: 1 },
  ]);
});

test("atualiza os fechamentos existentes com os lançamentos semanais atuais", () => {
  const closedWeeks = [{
    from: "2030-01-07",
    to: "2030-01-11",
    closedAt: "2030-01-13",
    total: 225,
    payments: [{ staffId: "p1", staffName: "Ana", days: 2, value: 225 }],
  }];
  const entries = [
    { staffId: "p1", staffName: "Ana", date: "2030-01-07", value: 200 },
    { staffId: "p1", staffName: "Ana", date: "2030-01-08", value: 75 },
    { staffId: "p2", staffName: "Bruno", date: "2030-01-12", value: 300 },
  ];

  assert.deepEqual(refreshClosedStaffWeeks(closedWeeks, entries), [{
    from: "2030-01-07",
    to: "2030-01-11",
    closedAt: "2030-01-13",
    total: 275,
    payments: [{ staffId: "p1", staffName: "Ana", days: 2, value: 275 }],
  }]);
  assert.equal(closedWeeks[0].total, 225);
});

test("consolida o maior valor estimado de energia, água e esgoto por evento", () => {
  const summary = summarizeUtilityCosts({
    students: 1132,
    energy: { consumption: 132.376538666667, unit: "kWh", cost: 124.433946346667 },
    water: { consumption: 13.3456, unit: "m³", cost: 216.19424 },
    sewage: { cost: 151.335968 },
  });

  assert.ok(Math.abs(summary.total - 491.964154346667) < 1e-9);
  assert.ok(Math.abs(summary.perStudent - 0.434597309493522) < 1e-12);
  assert.equal(summary.rows[2].consumption, 0);
});

test("rejeita estimativa de utilidades com valor ou número de alunos inválido", () => {
  assert.throws(() => summarizeUtilityCosts({
    students: 0,
    energy: { consumption: 1, unit: "kWh", cost: 1 },
    water: { consumption: 1, unit: "m³", cost: 1 },
    sewage: { cost: 1 },
  }), RangeError);
  assert.throws(() => summarizeUtilityCosts({
    students: 1,
    energy: { consumption: -1, unit: "kWh", cost: 1 },
    water: { consumption: 1, unit: "m³", cost: 1 },
    sewage: { cost: 1 },
  }), RangeError);
});

test("soma no relatório acumulado todos os fechamentos e lançamentos financeiros, com ou sem data", () => {
  const summary = summarizeExpenses([
    { date: "2030-01-12", quantity: 3, unitCost: 5 },
    { date: "2030-02-01", quantity: 4, unitCost: 8 },
    { quantity: 2, unitCost: 10 },
  ], [
    { from: "2030-01-06", to: "2030-01-10", total: 150, payments: [{ value: 150 }] },
    { from: "2030-01-13", to: "2030-01-17", payments: [{ value: 200 }, { value: 100 }] },
    { from: "2030-02-03", to: "2030-02-07", total: 400 },
  ]);

  assert.equal(summary.paymentTotal, 850);
  assert.equal(summary.financeTotal, 67);
  assert.equal(summary.total, 917);
  assert.equal(summary.closedWeeks.length, 3);
  assert.equal(summary.financeItems.length, 3);
});

test("inclui a estimativa dos veículos no custo total acumulado", () => {
  const summary = summarizeExpenses(
    [{ quantity: 2, unitCost: 10 }],
    [{ from: "2030-01-06", to: "2030-01-10", total: 150 }],
    75.5,
  );

  assert.equal(summary.paymentTotal, 150);
  assert.equal(summary.financeTotal, 20);
  assert.equal(summary.vehicleOperatingTotal, 75.5);
  assert.equal(summary.total, 245.5);
});

test("soma o valor único estimado de energia e água ao custo total acumulado", () => {
  const summary = summarizeExpenses(
    [{ quantity: 2, unitCost: 10 }],
    [{ from: "2030-01-06", to: "2030-01-10", total: 150 }],
    75.5,
    [{
      students: 10,
      energy: { consumption: 2, unit: "kWh", cost: 8 },
      water: { consumption: 2, unit: "m³", cost: 4 },
      sewage: { cost: 3 },
    }],
  );

  assert.deepEqual(summary.utilityCosts, {
    energyMin: 8,
    energyMax: 8,
    waterMin: 4,
    waterMax: 4,
    sewageMin: 3,
    sewageMax: 3,
  });
  assert.equal(summary.utilityEstimateMin, 15);
  assert.equal(summary.utilityEstimateMax, 15);
  assert.equal(summary.waterAndSewageMin, 7);
  assert.equal(summary.waterAndSewageMax, 7);
  assert.equal(summary.totalMin, 260.5);
  assert.equal(summary.totalMax, 260.5);
  assert.equal(summary.total, summary.totalMin);
});

test("calcula custos de ônibus só para visitas concluídas com veículo e distância cadastrada", () => {
  const summary = calculateVehicleOperatingCosts([
    { status: "concluída", schoolId: "s1", schoolName: "Escola A", site: "Case Viver", students: 20, vehicleIds: ["bus"] },
    { status: "concluída", schoolId: "s2", schoolName: "Escola B", site: "Case Ilha Verde", students: 10, vehicleIds: ["van"] },
    { status: "planejada", schoolId: "s1", schoolName: "Escola A", site: "Case Viver", students: 20, vehicleIds: ["bus"] },
    { status: "concluída", schoolId: "s1", schoolName: "Escola A", site: "Case Viver", students: 20, vehicleIds: [] },
  ], [
    { id: "s1", name: "Escola A", distanceViver: 5.6 },
    { id: "s2", name: "Escola B", distanceIlha: "" },
  ], [
    { id: "bus", name: "Ônibus", quantity: 1 },
    { id: "van", name: "Van", quantity: 1 },
  ], {
    dieselPricePerLiter: 7.15,
    kilometersPerLiter: 3.1,
    tireCostPerKm: 0.21,
    oilAndFiltersCostPerKm: 0.09,
    mechanicalMaintenanceCostPerKm: 1,
  }, []);

  assert.equal(summary.trips, 2);
  assert.equal(summary.missingDistance, 1);
  assert.equal(summary.totalKm, 11.2);
  assert.equal(summary.totalStudents, 20);
  assert.equal(summary.bySchool.length, 1);
  assert.ok(Math.abs(summary.totalCost - (11.2 * (7.15 / 3.1 + 1.3))) < 1e-10);
});

test("calcula custo usando apenas as unidades do veículo atribuídas à visita", () => {
  const summary = calculateVehicleOperatingCosts([
    {
      status: "concluída",
      schoolId: "s1",
      schoolName: "Escola A",
      site: "Case Viver",
      students: 31,
      vehicleIds: ["bus"],
      vehicleCounts: { bus: 1 },
    },
  ], [
    { id: "s1", name: "Escola A", distanceViver: 2.8 },
  ], [
    { id: "bus", name: "Ônibus Amarelo", capacity: 50, quantity: 3 },
  ], {
    dieselPricePerLiter: 7.15,
    kilometersPerLiter: 3.1,
    tireCostPerKm: 0.21,
    oilAndFiltersCostPerKm: 0.09,
    mechanicalMaintenanceCostPerKm: 1,
  }, []);

  assert.equal(summary.lines[0].vehicleCount, 1);
  assert.equal(summary.lines[0].vehicleNames, "Ônibus Amarelo");
  assert.equal(summary.totalKm, 5.6);
});

test("inclui os 18 turnos detalhados da planilha de novembro sem inventar o veículo específico", () => {
  const summary = calculateVehicleOperatingCosts([], [], [], {
    dieselPricePerLiter: 7.15,
    kilometersPerLiter: 3.1,
    tireCostPerKm: 0.21,
    oilAndFiltersCostPerKm: 0.09,
    mechanicalMaintenanceCostPerKm: 1,
  });

  assert.equal(summary.trips, 18);
  assert.ok(Math.abs(summary.totalKm - 200.8) < 1e-10);
  assert.equal(summary.totalStudents, 1097);
  assert.equal(summary.lines[0].source, "Planilha · novembro/2026");
  assert.equal(summary.lines[0].vehicleNames, "Ônibus · veículo não especificado");
  assert.ok(Math.abs(summary.totalCost - 724.1754838709677) < 1e-10);
  assert.deepEqual(summary.bySchool.map((school) => school.schoolName), ["Santa Isabel", "Viamópolis"]);
});

test("confirma que a agenda padrão dura exatamente quatro horas", () => {
  assert.equal(validateSchedule(DEFAULT_SCHEDULE), true);
  assert.equal(DEFAULT_SCHEDULE.reduce((sum, block) => sum + block.minutes, 0), VISIT_DURATION_MINUTES);
});

test("mantém sete agendas pedagógicas editáveis de exatamente quatro horas", () => {
  assert.equal(DEFAULT_PROGRAMS.length, 7);
  for (const program of DEFAULT_PROGRAMS) {
    assert.equal(validateSchedule(program.schedule), true, program.name);
    assert.equal(program.schedule.reduce((sum, block) => sum + block.minutes, 0), VISIT_DURATION_MINUTES);
  }
  const longTrail = DEFAULT_PROGRAMS.find((program) => program.id === "fundamental-ii-viver");
  assert.equal(longTrail.schedule.find((block) => block.id === "fund2-trilha").minutes, 40);
  const preProgram = DEFAULT_PROGRAMS.find((program) => program.id === "pre-3-a-4-anos");
  assert.equal(preProgram.age, "3 a 4 anos");
});

test("impede publicar uma agenda com duração diferente de quatro horas", () => {
  assert.throws(() => validateSchedule(DEFAULT_SCHEDULE.slice(1)), /exatamente 4 horas/);
  assert.throws(() => validateSchedule([{ label: "Sem duração", minutes: 0 }]), /entre 1 e 240/);
  assert.throws(() => validateSchedule([{ label: "", minutes: 240 }]), /nome de todas/);
});

test("gera horários em dois ciclos, rotações espelhadas e deslocamento para o grupo", () => {
  const timeline = buildVisitTimeline({
    students: 40,
    startTime: "08:00",
  });

  assert.equal(timeline[0].startsAt, "08:00");
  assert.equal(timeline.at(-1).endsAt, "12:00");
  assert.equal(timeline[1].groupA, "Case Viver");
  assert.equal(timeline[1].groupB, "Case Ilha Verde");
  assert.equal(timeline[1].groupASize, 20);
  assert.equal(timeline[1].groupBSize, 20);
  assert.equal(timeline[4].groupA, "Case Ilha Verde");
  assert.equal(timeline[4].groupB, "Case Viver");
  assert.equal(timeline[3].label, "Transição e deslocamento");
});

test("aceita agendas com nomes e tempos ajustados desde que somem quatro horas", () => {
  const blocks = DEFAULT_SCHEDULE.map((block, index) => ({
    ...block,
    label: index === 3 ? "Deslocamento confirmado" : block.label,
  }));
  assert.equal(validateSchedule(blocks), true);
  const timeline = buildVisitTimeline({ students: 39, startTime: "13:30" }, blocks);
  assert.equal(timeline.at(-1).endsAt, "17:30");
  assert.equal(timeline[1].groupASize, 20);
  assert.equal(timeline[1].groupBSize, 19);
});

test("gera a agenda do roteiro escolhido para uma turma sem divisão fictícia", () => {
  const program = DEFAULT_PROGRAMS.find((entry) => entry.id === "medio-ilha-verde");
  const timeline = buildVisitTimeline({
    students: 32,
    startTime: "08:30",
    site: program.site,
    mode: "program",
  }, program.schedule, program);

  assert.equal(timeline[0].startsAt, "08:30");
  assert.equal(timeline.at(-1).endsAt, "12:30");
  assert.equal(timeline[0].location, "Case Ilha Verde");
  assert.equal(timeline[0].groupA, "Case Ilha Verde");
  assert.equal(timeline[0].groupASize, 32);
  assert.equal(timeline[0].groupBSize, 0);
});

test("gera agenda integrada para turmas maiores que quarenta alunos", () => {
  const timeline = buildVisitTimeline({
    students: 41,
    startTime: "08:00",
    mode: "interleaved",
  });

  assert.equal(timeline[1].groupASize, 21);
  assert.equal(timeline[1].groupBSize, 20);
});

test("gera endereços válidos de rota no Google Maps", () => {
  const route = new URL(directionsUrl("Escola A, Viamão", "Case Viver"));
  assert.equal(route.hostname, "www.google.com");
  assert.equal(route.searchParams.get("origin"), "Escola A, Viamão");
  assert.equal(route.searchParams.get("destination"), "Case Viver");
  assert.throws(() => directionsUrl("", "Case Viver"), /origem e o destino/);
});

test("estima insumos para visitas futuras e ignora visitas canceladas e passadas", () => {
  const result = estimateVisitCosts([
    { date: "2030-01-15", status: "confirmada", students: 20 },
    { date: "2030-01-16", status: "planejada", students: 40 },
    { date: "2030-01-17", status: "cancelada", students: 10 },
    { date: "2020-01-17", status: "concluída", students: 30 },
  ], [
    { name: "Suco", perStudent: 1, unitCost: 2.5 },
    { name: "Copo", perStudent: 2, unitCost: 0 },
  ], "2030-01-01");

  assert.equal(result.children, 60);
  assert.equal(result.visits, 2);
  assert.equal(result.lines[0].quantity, 60);
  assert.equal(result.lines[0].subtotal, 150);
  assert.equal(result.lines[1].quantity, 120);
  assert.equal(result.lines[1].subtotal, 0);
  assert.equal(result.total, 150);
  assert.equal(result.filledLines, 1);
});

test("calcula itens do cardápio somente para as unidades correspondentes", () => {
  const result = estimateVisitCosts([
    { date: "2030-01-15", status: "confirmada", students: 10, site: "Case Viver" },
    { date: "2030-01-16", status: "planejada", students: 30, site: "Case Agro" },
  ], [
    { name: "Lanche", site: "Case Viver", perStudent: 1, unitCost: 2 },
    { name: "Suco", site: "Case Agro", perStudent: 2, unitCost: 1.5 },
    { name: "Copo", site: "Complexo (geral)", perStudent: 1, unitCost: 0.1 },
  ], "2030-01-01");

  assert.equal(result.children, 40);
  assert.equal(result.lines[0].quantity, 10);
  assert.equal(result.lines[0].subtotal, 20);
  assert.equal(result.lines[1].quantity, 60);
  assert.equal(result.lines[1].subtotal, 90);
  assert.equal(result.lines[2].quantity, 40);
  assert.equal(result.total, 114);
});

test("calcula lançamentos simplificados pela quantidade real e pelo valor unitário", () => {
  const result = estimateVisitCosts([], [
    { name: "Arroz", description: "Arroz para atividade", quantity: 5, unit: "kg", unitCost: 8.5, site: "Case Viver" },
    { name: "Copos", description: "Copos descartáveis", quantity: 40, unit: "unidade", unitCost: 0.2, site: "Case Viver" },
  ], "2030-01-01");

  assert.equal(result.lines[0].quantity, 5);
  assert.equal(result.lines[0].subtotal, 42.5);
  assert.equal(result.lines[1].quantity, 40);
  assert.equal(result.lines[1].subtotal, 8);
  assert.equal(result.total, 50.5);
});

test("não inclui itens de limpeza e higiene na estimativa de custo da produção", () => {
  const result = estimateVisitCosts([], [
    { name: "Farinha", quantity: 2, unitCost: 4, category: "Produção" },
    { name: "Detergente", quantity: 3, unitCost: 2, category: "Limpeza e higiene" },
  ]);

  assert.deepEqual(result.lines.map((line) => line.name), ["Farinha"]);
  assert.equal(result.total, 8);
});

test("mantém itens de limpeza e higiene no custo total acumulado de despesas", () => {
  const summary = summarizeExpenses([
    { quantity: 2, unitCost: 5, category: "Limpeza e higiene" },
  ], []);

  assert.equal(summary.financeTotal, 10);
  assert.equal(summary.total, 10);
});

test("formata CSV escapando aspas e mantendo colunas separadas", () => {
  assert.equal(formatCsv([["Escola", "Detalhe"], ["Colégio \"Verde\"", "uma;coluna"]]), '"Escola";"Detalhe"\r\n"Colégio ""Verde""";"uma;coluna"');
});
