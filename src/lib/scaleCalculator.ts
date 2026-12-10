export type ScaleUnit = 'gram' | 'ons' | 'pon' | 'kg' | 'kuintal' | 'ton';

export type RoundingStep = 'NONE' | '100' | '500';
export type RoundingDirection = 'NEAREST' | 'UP' | 'DOWN';

export interface ScaleSettings {
  ponGrams: 500 | 453.6;
  maxGrams: number;
  roundingStep: RoundingStep;
  roundingDirection: RoundingDirection;
  reverseGramStep: 1 | 5 | 10;
}

export const RETAIL_SCALE_MAX_GRAMS = 50_000; // 50 kg batas eceran online wajar

export const DEFAULT_SCALE_SETTINGS: ScaleSettings = {
  ponGrams: 500,
  maxGrams: 1_000_000, // 1 ton (FR-1)
  roundingStep: '100',
  roundingDirection: 'NEAREST',
  reverseGramStep: 1,
};

export const RETAIL_SCALE_SETTINGS: ScaleSettings = {
  ...DEFAULT_SCALE_SETTINGS,
  maxGrams: RETAIL_SCALE_MAX_GRAMS,
};

export interface WeightPart {
  id: string;
  amountInput: string;
  unit: ScaleUnit;
}

export interface ScalePresetOption {
  id: string;
  label: string;
  grams: number;
  shortNote?: string;
}

export const DEFAULT_SCALE_PRESETS: ScalePresetOption[] = [
  {id: 'p-1ons', label: '1 ons', grams: 100},
  {id: 'p-2.5ons', label: '2,5 ons', grams: 250, shortNote: '1/4 kg'},
  {id: 'p-5ons', label: '5 ons', grams: 500, shortNote: '1/2 kg'},
  {id: 'p-7.5ons', label: '7,5 ons', grams: 750, shortNote: '3/4 kg'},
  {id: 'p-1kg', label: '1 kg', grams: 1000},
  {id: 'p-2kg', label: '2 kg', grams: 2000},
  {id: 'p-5kg', label: '5 kg', grams: 5000},
];

export const FRACTION_PRESETS: ScalePresetOption[] = [
  {id: 'f-1/4', label: '1/4 kg', grams: 250, shortNote: '2,5 ons'},
  {id: 'f-1/2', label: '1/2 kg', grams: 500, shortNote: '5 ons'},
  {id: 'f-3/4', label: '3/4 kg', grams: 750, shortNote: '7,5 ons'},
];

export const SCALE_UNIT_LABELS: Record<ScaleUnit, string> = {
  gram: 'gram (g)',
  ons: 'ons (100 g)',
  pon: 'pon',
  kg: 'kilogram (kg)',
  kuintal: 'kuintal (100 kg)',
  ton: 'ton (1.000 kg)',
};

export const SCALE_UNIT_SHORT: Record<ScaleUnit, string> = {
  gram: 'g',
  ons: 'ons',
  pon: 'pon',
  kg: 'kg',
  kuintal: 'kuintal',
  ton: 'ton',
};

export interface PrdReferenceRow {
  label: string;
  ons: string;
  gram: number;
  kg: string;
}

export const PRD_REFERENCE_ROWS: PrdReferenceRow[] = [
  {label: '1 ons', ons: '1', gram: 100, kg: '0,1'},
  {label: '2 ons', ons: '2', gram: 200, kg: '0,2'},
  {label: '2,5 ons (seperempat)', ons: '2,5', gram: 250, kg: '0,25'},
  {label: '3 ons', ons: '3', gram: 300, kg: '0,3'},
  {label: '4 ons', ons: '4', gram: 400, kg: '0,4'},
  {label: '5 ons (setengah)', ons: '5', gram: 500, kg: '0,5'},
  {label: '6 ons', ons: '6', gram: 600, kg: '0,6'},
  {label: '7 ons', ons: '7', gram: 700, kg: '0,7'},
  {label: '7,5 ons (tiga perempat)', ons: '7,5', gram: 750, kg: '0,75'},
  {label: '8 ons', ons: '8', gram: 800, kg: '0,8'},
  {label: '9 ons', ons: '9', gram: 900, kg: '0,9'},
  {label: '10 ons (1 kg)', ons: '10', gram: 1000, kg: '1'},
  {label: '15 ons (1,5 kg)', ons: '15', gram: 1500, kg: '1,5'},
  {label: '20 ons (2 kg)', ons: '20', gram: 2000, kg: '2'},
  {label: '25 ons (2,5 kg)', ons: '25', gram: 2500, kg: '2,5'},
  {label: '50 ons (5 kg)', ons: '50', gram: 5000, kg: '5'},
  {label: '100 ons (10 kg)', ons: '100', gram: 10000, kg: '10'},
  {label: '250 ons (25 kg)', ons: '250', gram: 25000, kg: '25'},
  {label: '500 ons (50 kg)', ons: '500', gram: 50000, kg: '50'},
  {label: '1.000 ons (1 kuintal)', ons: '1.000', gram: 100000, kg: '100'},
  {label: '5.000 ons (5 kuintal)', ons: '5.000', gram: 500000, kg: '500'},
  {label: '10.000 ons (1 ton)', ons: '10.000', gram: 1000000, kg: '1.000'},
];

export const PRD_FRACTION_ROWS: {label: string; gram: number; ons: string}[] = [
  {label: 'Seperempat (1/4 kg)', gram: 250, ons: '2,5'},
  {label: 'Setengah (1/2 kg)', gram: 500, ons: '5'},
  {label: 'Tiga perempat (3/4 kg)', gram: 750, ons: '7,5'},
  {label: '1 kg setengah', gram: 1500, ons: '15'},
  {label: '2 kg seperempat', gram: 2250, ons: '22,5'},
];

interface ScaledFraction {
  valid: boolean;
  numerator: bigint;
  denominator: bigint;
}

/**
 * Parses a decimal number string supporting both Indonesian comma (2,5) and dot (2.5)
 * identically without IEEE-754 float inaccuracy.
 */
export function parseLocaleDecimalScaled(raw: string): ScaledFraction {
  const cleaned = String(raw ?? '')
    .trim()
    .replace(/\s+/g, '')
    .replace(',', '.');

  if (!cleaned) {
    return {valid: false, numerator: 0n, denominator: 1n};
  }

  const normalized = cleaned.startsWith('.') ? `0${cleaned}` : cleaned;
  if (!/^\d+(?:\.\d+)?$/.test(normalized)) {
    return {valid: false, numerator: 0n, denominator: 1n};
  }

  const dotIdx = normalized.indexOf('.');
  if (dotIdx === -1) {
    return {
      valid: true,
      numerator: BigInt(normalized),
      denominator: 1n,
    };
  }

  const intPart = normalized.slice(0, dotIdx);
  const fracPart = normalized.slice(dotIdx + 1);
  if (fracPart.length > 9) {
    return {valid: false, numerator: 0n, denominator: 1n};
  }
  const denominator = 10n ** BigInt(fracPart.length);
  const numerator = BigInt(`${intPart}${fracPart}`);
  return {valid: true, numerator, denominator};
}

function getUnitGramFactor(
  unit: ScaleUnit,
  ponGrams: number
): {num: bigint; den: bigint} {
  switch (unit) {
    case 'gram':
      return {num: 1n, den: 1n};
    case 'ons':
      return {num: 100n, den: 1n};
    case 'pon':
      return ponGrams === 453.6 ? {num: 4536n, den: 10n} : {num: 500n, den: 1n};
    case 'kg':
      return {num: 1000n, den: 1n};
    case 'kuintal':
      return {num: 100000n, den: 1n};
    case 'ton':
      return {num: 1000000n, den: 1n};
  }
}

function roundHalfUpBigInt(numerator: bigint, denominator: bigint): number {
  const rounded = (numerator + denominator / 2n) / denominator;
  return Number(rounded);
}

/**
 * Converts a raw decimal input + unit into integer grams using exact BigInt scaling.
 * Returns null if invalid syntax or non-positive. Returns 0 if positive but < 0.5 gram.
 */
export function convertInputToGrams(
  raw: string,
  unit: ScaleUnit,
  ponGrams: 500 | 453.6 = 500
): number | null {
  const parsed = parseLocaleDecimalScaled(raw);
  if (!parsed.valid || parsed.numerator <= 0n) return null;

  const factor = getUnitGramFactor(unit, ponGrams);
  const totalNum = parsed.numerator * factor.num;
  const totalDen = parsed.denominator * factor.den;
  return roundHalfUpBigInt(totalNum, totalDen);
}

export function sumMixedWeightParts(
  parts: Pick<WeightPart, 'amountInput' | 'unit'>[],
  ponGrams: 500 | 453.6 = 500
): {ok: boolean; grams: number; error?: string} {
  let accNum = 0n;
  let accDen = 1n;
  let hasAnyPart = false;

  for (const part of parts) {
    const raw = String(part.amountInput ?? '').trim();
    if (!raw) continue;
    const parsed = parseLocaleDecimalScaled(raw);
    if (!parsed.valid) {
      return {ok: false, grams: 0, error: `Angka berat "${raw}" tidak valid.`};
    }
    if (parsed.numerator === 0n) continue;
    hasAnyPart = true;
    const factor = getUnitGramFactor(part.unit, ponGrams);
    const termNum = parsed.numerator * factor.num;
    const termDen = parsed.denominator * factor.den;
    accNum = accNum * termDen + termNum * accDen;
    accDen = accDen * termDen;
  }

  if (!hasAnyPart) {
    return {ok: false, grams: 0, error: 'Masukkan berat barang minimal 1 gram.'};
  }

  const grams = roundHalfUpBigInt(accNum, accDen);
  if (grams < 1) {
    return {ok: false, grams: 0, error: 'Berat minimal 1 gram.'};
  }
  return {ok: true, grams};
}

export function formatIndonesianInteger(value: number): string {
  const intVal = Math.round(value);
  return new Intl.NumberFormat('id-ID').format(intVal);
}

export function formatIndonesianNumber(value: number, maxDecimals = 2): string {
  return new Intl.NumberFormat('id-ID', {
    minimumFractionDigits: 0,
    maximumFractionDigits: maxDecimals,
  }).format(value);
}

export function formatRupiahInt(amount: number): string {
  return `Rp${formatIndonesianInteger(amount)}`;
}

/**
 * Formats an exact scaled integer numerator/denominator in Indonesian decimal format
 * without float inaccuracy.
 */
function formatScaledRatio(num: bigint, den: bigint, maxDecimals: number): string {
  const scale = 10n ** BigInt(maxDecimals);
  const rounded = (num * scale + den / 2n) / den;
  const intPart = rounded / scale;
  const fracPart = rounded % scale;

  const intFormatted = new Intl.NumberFormat('id-ID').format(Number(intPart));
  if (maxDecimals === 0 || fracPart === 0n) {
    return intFormatted;
  }
  const fracStr = String(fracPart).padStart(maxDecimals, '0').replace(/0+$/, '');
  return fracStr ? `${intFormatted},${fracStr}` : intFormatted;
}

export function formatGramsSummary(
  grams: number,
  ponGrams: 500 | 453.6 = 500
): {
  gramText: string;
  onsText: string;
  ponText: string;
  kgText: string;
  kuintalText: string;
  tonText: string;
  compactWeightLabel: string;
  readableMixedLabel: string;
} {
  const g = Math.max(0, Math.round(grams));
  const gBig = BigInt(g);
  const gramText = formatIndonesianInteger(g);
  const onsText = formatScaledRatio(gBig, 100n, 2);
  const ponFactor = ponGrams === 453.6 ? {num: 10n, den: 4536n} : {num: 1n, den: 500n};
  const ponText = formatScaledRatio(gBig * ponFactor.num, ponFactor.den, 3);
  const kgText = formatScaledRatio(gBig, 1000n, 3);
  const kuintalText = formatScaledRatio(gBig, 100000n, 4);
  const tonText = formatScaledRatio(gBig, 1000000n, 5);

  let compactWeightLabel: string;
  if (g >= 1_000_000) {
    compactWeightLabel = `${tonText} ton (${gramText} g)`;
  } else if (g >= 100_000) {
    compactWeightLabel = `${kuintalText} kuintal (${gramText} g)`;
  } else if (g >= 1000) {
    compactWeightLabel = `${kgText} kg (${gramText} g)`;
  } else if (g >= 100) {
    compactWeightLabel = `${onsText} ons (${gramText} g)`;
  } else {
    compactWeightLabel = `${gramText} g`;
  }

  let readableMixedLabel: string;
  if (g >= 1000) {
    const wholeKg = Math.floor(g / 1000);
    const remGrams = g % 1000;
    if (remGrams === 0) {
      readableMixedLabel = `${formatIndonesianInteger(wholeKg)} kg (${gramText} g)`;
    } else if (remGrams % 100 === 0) {
      const remOns = remGrams / 100;
      readableMixedLabel = `${formatIndonesianInteger(wholeKg)} kg ${remOns} ons = ${kgText} kg (${gramText} g)`;
    } else {
      readableMixedLabel = `${formatIndonesianInteger(wholeKg)} kg ${remGrams} g = ${kgText} kg (${gramText} g)`;
    }
  } else if (g >= 100) {
    readableMixedLabel = `${onsText} ons (${gramText} g)`;
  } else {
    readableMixedLabel = `${gramText} gram`;
  }

  return {
    gramText,
    onsText,
    ponText,
    kgText,
    kuintalText,
    tonText,
    compactWeightLabel,
    readableMixedLabel,
  };
}

export function applyPriceRounding(
  rawRupiah: number,
  step: RoundingStep,
  direction: RoundingDirection
): number {
  const amount = Math.max(0, Math.round(rawRupiah));
  if (step === 'NONE') return amount;

  const stepVal = step === '500' ? 500 : 100;
  const remainder = amount % stepVal;
  if (remainder === 0) return amount;

  if (direction === 'UP') {
    return amount + (stepVal - remainder);
  }
  if (direction === 'DOWN') {
    return amount - remainder;
  }
  // NEAREST (half-up)
  return remainder * 2 >= stepVal ? amount + (stepVal - remainder) : amount - remainder;
}

export interface CalculatePriceResult {
  ok: boolean;
  error?: string;
  grossGrams: number;
  tareGrams: number;
  netGrams: number;
  pricePerKg: number;
  pricePerOns: number;
  pricePerQuarterKg: number;
  rawSubtotal: number;
  finalSubtotal: number;
  roundingDiff: number;
  weightDisplay: string;
}

/**
 * FR-5 & FR-7 & FR-8: Multiply-first BigInt price calculation from integer grams.
 */
export function calculatePriceFromGrams(params: {
  grossGrams: number;
  tareGrams?: number;
  pricePerKg: number;
  settings?: ScaleSettings;
  customWeightDisplay?: string;
}): CalculatePriceResult {
  const settings = params.settings ?? DEFAULT_SCALE_SETTINGS;
  const grossGrams = Math.round(Number(params.grossGrams || 0));
  const tareGrams = Math.max(0, Math.round(Number(params.tareGrams || 0)));
  const pricePerKg = Math.round(Number(params.pricePerKg || 0));

  const pricePerOns = Math.round(pricePerKg / 10);
  const pricePerQuarterKg = Math.round(pricePerKg / 4);

  const invalidBase: CalculatePriceResult = {
    ok: false,
    grossGrams,
    tareGrams,
    netGrams: 0,
    pricePerKg,
    pricePerOns,
    pricePerQuarterKg,
    rawSubtotal: 0,
    finalSubtotal: 0,
    roundingDiff: 0,
    weightDisplay: '',
  };

  if (!Number.isFinite(pricePerKg) || pricePerKg <= 0) {
    return {...invalidBase, error: 'Masukkan harga per kilogram yang valid (> Rp 0).'};
  }
  if (!Number.isFinite(grossGrams) || grossGrams < 1) {
    return {...invalidBase, error: 'Berat barang minimal 1 gram.'};
  }
  if (tareGrams >= grossGrams) {
    return {
      ...invalidBase,
      error: 'Berat wadah (tara) harus lebih kecil dari berat kotor.',
    };
  }

  const netGrams = grossGrams - tareGrams;
  if (netGrams < 1) {
    return {...invalidBase, error: 'Berat bersih minimal 1 gram.'};
  }
  if (netGrams > settings.maxGrams) {
    const maxSummary = formatGramsSummary(settings.maxGrams, settings.ponGrams);
    return {
      ...invalidBase,
      netGrams,
      error: `Berat bersih melebihi batas maksimal ${maxSummary.compactWeightLabel} per item.`,
    };
  }

  // Multiply-first BigInt arithmetic (PRD FR-5): (berat_gram * harga_per_kg) / 1000
  const scaledTotal = BigInt(netGrams) * BigInt(pricePerKg);
  const rawSubtotal = Number((scaledTotal + 500n) / 1000n);
  const finalSubtotal = applyPriceRounding(
    rawSubtotal,
    settings.roundingStep,
    settings.roundingDirection
  );
  if (finalSubtotal <= 0) {
    return {
      ...invalidBase,
      netGrams,
      error: 'Berat terlalu kecil (hasil perhitungan Rp 0). Naikkan berat timbangan.',
    };
  }
  const summary = formatGramsSummary(netGrams, settings.ponGrams);

  return {
    ok: true,
    grossGrams,
    tareGrams,
    netGrams,
    pricePerKg,
    pricePerOns,
    pricePerQuarterKg,
    rawSubtotal,
    finalSubtotal,
    roundingDiff: finalSubtotal - rawSubtotal,
    weightDisplay: params.customWeightDisplay || summary.compactWeightLabel,
  };
}

export interface CalculateReverseResult {
  ok: boolean;
  error?: string;
  nominalRupiah: number;
  netGrams: number;
  readableHint: string;
  rawSubtotal: number;
  finalSubtotal: number;
  changeRupiah: number;
  weightDisplay: string;
}

/**
 * FR-6: Reverse calculation from customer Rupiah nominal to maximum weight
 * floored to scale precision so customer bill never exceeds requested nominal.
 */
export function calculateGramsFromNominal(params: {
  nominalRupiah: number;
  pricePerKg: number;
  settings?: ScaleSettings;
}): CalculateReverseResult {
  const settings = params.settings ?? DEFAULT_SCALE_SETTINGS;
  const nominalRupiah = Math.round(Number(params.nominalRupiah || 0));
  const pricePerKg = Math.round(Number(params.pricePerKg || 0));

  const invalidBase: CalculateReverseResult = {
    ok: false,
    nominalRupiah,
    netGrams: 0,
    readableHint: '',
    rawSubtotal: 0,
    finalSubtotal: 0,
    changeRupiah: 0,
    weightDisplay: '',
  };

  if (!Number.isFinite(pricePerKg) || pricePerKg <= 0) {
    return {...invalidBase, error: 'Masukkan harga per kilogram terlebih dahulu.'};
  }
  if (!Number.isFinite(nominalRupiah) || nominalRupiah <= 0) {
    return {...invalidBase, error: 'Masukkan nominal uang pelanggan (> Rp 0).'};
  }

  const maxExactGrams = Number((BigInt(nominalRupiah) * 1000n) / BigInt(pricePerKg));
  const step = settings.reverseGramStep;
  const netGrams = maxExactGrams - (maxExactGrams % step);

  if (netGrams < 1) {
    return {
      ...invalidBase,
      error: 'Uang terlalu kecil untuk barang ini.',
    };
  }
  if (netGrams > settings.maxGrams) {
    const maxSummary = formatGramsSummary(settings.maxGrams, settings.ponGrams);
    return {
      ...invalidBase,
      error: `Berat hasil (${formatIndonesianInteger(netGrams)} g) melebihi batas maksimal ${maxSummary.compactWeightLabel}.`,
    };
  }

  const scaledTotal = BigInt(netGrams) * BigInt(pricePerKg);
  const rawSubtotal = Number((scaledTotal + 500n) / 1000n);
  let finalSubtotal = applyPriceRounding(
    rawSubtotal,
    settings.roundingStep,
    settings.roundingDirection
  );

  // FR-6 invariant: total must never exceed customer's requested nominal and must stay > 0
  if (finalSubtotal > nominalRupiah) {
    finalSubtotal = applyPriceRounding(rawSubtotal, settings.roundingStep, 'DOWN');
    if (finalSubtotal > nominalRupiah) {
      finalSubtotal = rawSubtotal;
    }
  }
  if (finalSubtotal <= 0) {
    finalSubtotal = rawSubtotal;
  }
  if (finalSubtotal <= 0) {
    return {
      ...invalidBase,
      error: 'Uang terlalu kecil untuk barang ini.',
    };
  }

  const summary = formatGramsSummary(netGrams, settings.ponGrams);
  const approxOns = formatScaledRatio(BigInt(netGrams), 100n, 1);
  const readableHint =
    netGrams >= 1000
      ? `${summary.gramText} gram (${summary.kgText} kg)`
      : netGrams >= 100
        ? `${summary.gramText} gram (sekitar ${approxOns} ons)`
        : `${summary.gramText} gram`;

  return {
    ok: true,
    nominalRupiah,
    netGrams,
    readableHint,
    rawSubtotal,
    finalSubtotal,
    changeRupiah: Math.max(0, nominalRupiah - finalSubtotal),
    weightDisplay: summary.compactWeightLabel,
  };
}

/**
 * FR-9: Simultaneous conversion of a gram quantity into all 6 units.
 */
export function convertGramsToAllUnits(
  grams: number,
  ponGrams: 500 | 453.6 = 500
): {
  gram: string;
  ons: string;
  pon: string;
  kg: string;
  kuintal: string;
  ton: string;
} {
  const s = formatGramsSummary(grams, ponGrams);
  return {
    gram: s.gramText,
    ons: s.onsText,
    pon: s.ponText,
    kg: s.kgText,
    kuintal: s.kuintalText,
    ton: s.tonText,
  };
}

/**
 * FR-10: Standardized item line formatting for receipts & WA.
 */
export function formatWeighedItemDescription(item: {
  productName: string;
  variantLabel: string;
  weightDisplay?: string;
  pricePerKg?: number;
}): string {
  const wLabel = item.weightDisplay || item.variantLabel;
  if (item.pricePerKg && item.pricePerKg > 0) {
    return `${item.productName}  ${wLabel}  @ ${formatRupiahInt(item.pricePerKg)}/kg`;
  }
  return `${item.productName} (${wLabel})`;
}
