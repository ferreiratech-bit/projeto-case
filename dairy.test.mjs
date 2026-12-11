import test from "node:test";
import assert from "node:assert/strict";

import {
  DAIRY_QUALITY_MEASUREMENTS,
  acceptedMilkLiters,
  calculateBatchCosts,
  calculateMilkCostPerLiter,
  diagnoseDairyProcess,
  milkBalanceThrough,
  normalizeDairyData,
  normalizeDairyQuality,
  summarizeDairy,
  validateMilkBalance,
} from "./dairy.mjs";

test("uses grams for total solids and non-fat solids", () => {
  const measurements = Object.fromEntries(
    DAIRY_QUALITY_MEASUREMENTS.map((field) => [field.id, field.unit]),
  );

  assert.equal(measurements.totalSolids, "g");
  assert.equal(measurements.nonFatSolids, "g");
});

test("uses only released milk to determine transferable liters and monthly cost", () => {
  const transfers = [
    { date: "2030-04-02", litersReceived: 100, litersRejected: 10, qualityStatus: "liberado" },
    { date: "2030-04-03", litersReceived: 50, litersRejected: 0, qualityStatus: "aguardando" },
    { date: "2030-04-04", litersReceived: 20, litersRejected: 0, qualityStatus: "rejeitado" },
  ];
  const expenses = [
    { date: "2030-04-30", centerId: "herd", amount: 360 },
    { date: "2030-04-30", centerId: "receiving", amount: 80 },
  ];

  assert.equal(acceptedMilkLiters(transfers[0]), 90);
  assert.equal(acceptedMilkLiters(transfers[1]), 0);
  assert.equal(calculateMilkCostPerLiter("2030-04", transfers, expenses), 4);
  assert.equal(calculateMilkCostPerLiter("2030-05", transfers, expenses), null);
});

test("does not allow production to consume unreceived, pending, or rejected milk", () => {
  const transfers = [
    { date: "2030-05-01", litersReceived: 100, litersRejected: 0, qualityStatus: "liberado" },
    { date: "2030-05-02", litersReceived: 40, litersRejected: 0, qualityStatus: "aguardando" },
  ];
  const batches = [
    { id: "a", date: "2030-05-01", milkEquivalentLiters: 60 },
    { id: "b", date: "2030-05-03", milkEquivalentLiters: 40 },
  ];

  assert.equal(milkBalanceThrough("2030-05-03", transfers, batches), 0);
  assert.equal(validateMilkBalance(transfers, batches), true);
  assert.throws(
    () => validateMilkBalance(transfers, [...batches, { id: "c", date: "2030-05-03", milkEquivalentLiters: 1 }]),
    /excede em 1\.00 L/,
  );
});

test("calculates batch transfer and processing costs without hiding missing transfer costs", () => {
  const batch = {
    milkEquivalentLiters: 50,
    outputQuantity: 40,
    ingredientsCost: 25,
    packagingCost: 12,
    laborCost: 20,
    energyCost: 8,
    otherCost: 5,
  };

  assert.deepEqual(calculateBatchCosts(batch, 3), {
    milkTransferCost: 150,
    processingCost: 70,
    totalCost: 220,
    unitCost: 5.5,
  });
  assert.deepEqual(calculateBatchCosts(batch, null), {
    milkTransferCost: null,
    processingCost: 70,
    totalCost: null,
    unitCost: null,
  });
});

test("normalizes empty module data and rejects malformed backup collections", () => {
  assert.deepEqual(normalizeDairyData(), {
    milkTransfers: [],
    costEntries: [],
    productionBatches: [],
    collaborators: [],
  });
  assert.throws(() => normalizeDairyData({ productionBatches: {} }), /productionBatches/);
  assert.throws(() => normalizeDairyData({ collaborators: {} }), /collaborators/);
});

test("stores the milk quality sheet results as manual measurements without enforcing its reference ranges", () => {
  const quality = normalizeDairyQuality({
    acidity: "13",
    density: "1.029",
    fatBeforeSkimming: "4.3",
    fatAfterSkimming: "1.2",
    totalSolids: "13.4",
    nonFatSolids: "8.7",
    protein: "3.2",
    lactose: "4.8",
    cryoscopy: "-0.541",
    processProduct: "leite-pasteurizado",
    receivingTemperature: "9",
    afterCoolingTemperature: "3.8",
    pasteurizationTemperature: "65",
    pasteurizationTime: "30",
    coldRoomTemperature: "5",
    alizarol: "estavel",
    phosphatase: "negativo",
    peroxidase: "positivo",
    antibiotics: "nao_detectado",
    responsible: "Ana",
    verifiedBy: "João",
  });

  assert.equal(quality.acidity, 13);
  assert.equal(quality.density, 1.029);
  assert.equal(quality.cryoscopy, -0.541);
  assert.equal(quality.receivingTemperature, 9);
  assert.equal(quality.pasteurizationTemperature, 65);
  assert.equal(quality.alizarol, "estavel");
  assert.equal(quality.antibiotics, "nao_detectado");
  assert.equal(quality.responsible, "Ana");
  assert.equal(quality.verifiedBy, "João");
  assert.throws(() => normalizeDairyQuality({ acidity: "-1" }), /Acidez/);
  assert.throws(() => normalizeDairyQuality({ density: "0" }), /Densidade/);
});

test("diagnoses process measurements against the internal CASE AGRO reference", () => {
  const withinReference = diagnoseDairyProcess({
    processProduct: "leite-pasteurizado",
    receivingTemperature: 9,
    afterCoolingTemperature: 3.8,
    pasteurizationTemperature: 65,
    pasteurizationTime: 30,
    coldRoomTemperature: 5,
    phosphatase: "negativo",
    peroxidase: "positivo",
  });

  assert.equal(withinReference.summary, "Dentro da referência interna");
  assert.equal(withinReference.checks.every((check) => check.status === "within"), true);

  const outsideReference = diagnoseDairyProcess({
    processProduct: "leite-pasteurizado",
    receivingTemperature: 10.1,
    afterCoolingTemperature: 4,
    pasteurizationTemperature: 64.9,
    pasteurizationTime: 29,
    coldRoomTemperature: 5.1,
    phosphatase: "positivo",
    peroxidase: "negativo",
  });

  assert.equal(outsideReference.summary, "Fora da referência interna");
  assert.equal(outsideReference.checks.every((check) => check.status === "outside"), true);
});

test("summarizes records by month and keeps product line batch costs separate from transfer costs", () => {
  const summary = summarizeDairy("2030-06", {
    milkTransfers: [
      { id: "m1", date: "2030-06-02", litersReceived: 100, litersRejected: 0, qualityStatus: "liberado" },
    ],
    costEntries: [
      { id: "c1", date: "2030-06-05", centerId: "herd", amount: 200 },
    ],
    productionBatches: [
      { id: "b1", date: "2030-06-06", productLine: "cheese", milkEquivalentLiters: 40, outputQuantity: 5, ingredientsCost: 10 },
    ],
  });

  assert.equal(summary.litersReceived, 100);
  assert.equal(summary.litersAccepted, 100);
  assert.equal(summary.litersConsumed, 40);
  assert.equal(summary.milkCostPerLiter, 2);
  assert.equal(summary.centerCosts.find((center) => center.id === "herd").expenses, 200);
  assert.equal(summary.centerCosts.find((center) => center.id === "cheese").batchCosts, 10);
});
