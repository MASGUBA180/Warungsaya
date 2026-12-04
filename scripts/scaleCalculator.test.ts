import assert from 'node:assert/strict';
import {
  applyPriceRounding,
  calculateGramsFromNominal,
  calculatePriceFromGrams,
  convertGramsToAllUnits,
  convertInputToGrams,
  DEFAULT_SCALE_SETTINGS,
  formatGramsSummary,
  formatWeighedItemDescription,
  PRD_FRACTION_ROWS,
  PRD_REFERENCE_ROWS,
  sumMixedWeightParts,
} from '../src/lib/scaleCalculator.ts';
import {
  CATALOG_SEED_VERSION,
  DEFAULT_STORE_SETTINGS,
  DEPRECATED_BUNDLED_PRODUCT_IDS,
  getVariantStockGrams,
  INITIAL_PUBLIC_PRODUCTS,
  migrateCatalogProductsToSeed,
  setVariantStockGrams,
} from '../src/lib/storeData.ts';

function runAllTests() {
  // PRD §11 Case 1: 1 ons beras @ Rp14.000/kg -> Rp1.400
  {
    const grams = convertInputToGrams('1', 'ons');
    assert.equal(grams, 100);
    const res = calculatePriceFromGrams({grossGrams: grams!, pricePerKg: 14000});
    assert.equal(res.ok, true);
    assert.equal(res.netGrams, 100);
    assert.equal(res.finalSubtotal, 1400);
  }

  // PRD §11 Case 2: 2,5 ons beras (koma) dan 2.5 ons (titik) @ Rp14.000/kg -> Rp3.500
  {
    const gramsComma = convertInputToGrams('2,5', 'ons');
    const gramsDot = convertInputToGrams('2.5', 'ons');
    assert.equal(gramsComma, 250);
    assert.equal(gramsDot, 250);
    const res = calculatePriceFromGrams({grossGrams: gramsComma!, pricePerKg: 14000});
    assert.equal(res.ok, true);
    assert.equal(res.finalSubtotal, 3500);
  }

  // PRD §11 Case 3: Campuran 3 kg + 2 ons @ Rp14.000/kg -> Rp44.800
  {
    const mixed = sumMixedWeightParts([
      {amountInput: '3', unit: 'kg'},
      {amountInput: '2', unit: 'ons'},
    ]);
    assert.equal(mixed.ok, true);
    assert.equal(mixed.grams, 3200);
    const res = calculatePriceFromGrams({grossGrams: mixed.grams, pricePerKg: 14000});
    assert.equal(res.ok, true);
    assert.equal(res.finalSubtotal, 44800);
    const summary = formatGramsSummary(mixed.grams);
    assert.ok(summary.readableMixedLabel.includes('3 kg 2 ons'));
  }

  // PRD §11 Case 4: 1 kuintal @ Rp14.000/kg -> Rp1.400.000
  {
    const grams = convertInputToGrams('1', 'kuintal');
    assert.equal(grams, 100_000);
    const res = calculatePriceFromGrams({grossGrams: grams!, pricePerKg: 14000});
    assert.equal(res.ok, true);
    assert.equal(res.finalSubtotal, 1_400_000);
  }

  // PRD §11 Case 5: 1 ton @ Rp14.000/kg -> Rp14.000.000
  {
    const grams = convertInputToGrams('1', 'ton');
    assert.equal(grams, 1_000_000);
    const res = calculatePriceFromGrams({grossGrams: grams!, pricePerKg: 14000});
    assert.equal(res.ok, true);
    assert.equal(res.finalSubtotal, 14_000_000);
  }

  // PRD §11 Case 6: 1 pon (default 500 g) @ Rp20.000/kg -> Rp10.000
  {
    const grams = convertInputToGrams('1', 'pon', 500);
    assert.equal(grams, 500);
    const res = calculatePriceFromGrams({grossGrams: grams!, pricePerKg: 20000});
    assert.equal(res.ok, true);
    assert.equal(res.finalSubtotal, 10000);
  }

  // Pon international mode 453.6 g
  {
    const grams = convertInputToGrams('1', 'pon', 453.6);
    assert.equal(grams, 454); // half-up 453.6 -> 454g
    const grams10 = convertInputToGrams('10', 'pon', 453.6);
    assert.equal(grams10, 4536);
  }

  // PRD §11 Case 7: 750 gram (3/4 kg) @ Rp32.000/kg -> Rp24.000
  {
    const grams = convertInputToGrams('750', 'gram');
    assert.equal(grams, 750);
    const res = calculatePriceFromGrams({grossGrams: grams!, pricePerKg: 32000});
    assert.equal(res.ok, true);
    assert.equal(res.finalSubtotal, 24000);
  }

  // PRD §11 Case 8: Nominal Rp10.000, harga Rp14.000/kg -> 714 gram, raw Rp9.996 (or Rp10.000 rounded 100)
  {
    const noRound = calculateGramsFromNominal({
      nominalRupiah: 10000,
      pricePerKg: 14000,
      settings: {...DEFAULT_SCALE_SETTINGS, roundingStep: 'NONE', reverseGramStep: 1},
    });
    assert.equal(noRound.ok, true);
    assert.equal(noRound.netGrams, 714);
    assert.equal(noRound.rawSubtotal, 9996);
    assert.equal(noRound.finalSubtotal, 9996);
    assert.equal(noRound.changeRupiah, 4);
    assert.ok(noRound.readableHint.includes('714 gram'));

    const withRound = calculateGramsFromNominal({
      nominalRupiah: 10000,
      pricePerKg: 14000,
      settings: {...DEFAULT_SCALE_SETTINGS, roundingStep: '100', roundingDirection: 'NEAREST', reverseGramStep: 1},
    });
    assert.equal(withRound.ok, true);
    assert.equal(withRound.netGrams, 714);
    assert.equal(withRound.finalSubtotal, 10000);
    assert.equal(withRound.changeRupiah, 0);

    // Reverse step 5g / 10g
    const step10 = calculateGramsFromNominal({
      nominalRupiah: 10000,
      pricePerKg: 14000,
      settings: {...DEFAULT_SCALE_SETTINGS, reverseGramStep: 10},
    });
    assert.equal(step10.ok, true);
    assert.equal(step10.netGrams, 710);
    assert.ok(step10.finalSubtotal <= 10000);

    // Too small amount -> clear error
    const tooSmall = calculateGramsFromNominal({
      nominalRupiah: 5,
      pricePerKg: 14000,
    });
    assert.equal(tooSmall.ok, false);
    assert.equal(tooSmall.error, 'Uang terlalu kecil untuk barang ini.');
  }

  // PRD §11 Case 9: Tara 1.200 g - 200 g = 1.000 g bersih @ Rp10.000/kg -> Rp10.000
  {
    const res = calculatePriceFromGrams({
      grossGrams: 1200,
      tareGrams: 200,
      pricePerKg: 10000,
    });
    assert.equal(res.ok, true);
    assert.equal(res.netGrams, 1000);
    assert.equal(res.finalSubtotal, 10000);

    // Tare >= gross rejected cleanly
    const badTare = calculatePriceFromGrams({
      grossGrams: 500,
      tareGrams: 500,
      pricePerKg: 10000,
    });
    assert.equal(badTare.ok, false);
    assert.ok(badTare.error?.includes('tara'));
  }

  // PRD §11 Case 10: 0 gram / empty input rejected cleanly
  {
    assert.equal(convertInputToGrams('0', 'gram'), null);
    assert.equal(convertInputToGrams('', 'ons'), null);
    assert.equal(convertInputToGrams('-5', 'kg'), null);
    const res = calculatePriceFromGrams({grossGrams: 0, pricePerKg: 14000});
    assert.equal(res.ok, false);
  }

  // PRD FR-1 Max limit check (default 1 ton = 1.000.000 g)
  {
    const overMax = calculatePriceFromGrams({grossGrams: 1_000_001, pricePerKg: 14000});
    assert.equal(overMax.ok, false);
    assert.ok(overMax.error?.includes('maksimal'));

    const customMax = calculatePriceFromGrams({
      grossGrams: 2_000_000,
      pricePerKg: 14000,
      settings: {...DEFAULT_SCALE_SETTINGS, maxGrams: 5_000_000},
    });
    assert.equal(customMax.ok, true);
    assert.equal(customMax.finalSubtotal, 28_000_000);
  }

  // PRD FR-7 Rounding modes
  {
    assert.equal(applyPriceRounding(1449, 'NONE', 'NEAREST'), 1449);
    assert.equal(applyPriceRounding(1449, '100', 'NEAREST'), 1400);
    assert.equal(applyPriceRounding(1450, '100', 'NEAREST'), 1500);
    assert.equal(applyPriceRounding(1410, '100', 'UP'), 1500);
    assert.equal(applyPriceRounding(1490, '100', 'DOWN'), 1400);
    assert.equal(applyPriceRounding(1750, '500', 'NEAREST'), 2000);
    assert.equal(applyPriceRounding(1749, '500', 'NEAREST'), 1500);
    assert.equal(applyPriceRounding(1501, '500', 'UP'), 2000);
    assert.equal(applyPriceRounding(1999, '500', 'DOWN'), 1500);
  }

  // PRD §6.1 full reference table parity (1 ons s.d. 1 ton @ Rp14.000/kg)
  for (const row of PRD_REFERENCE_ROWS) {
    const gFromOns = convertInputToGrams(row.ons.replace(/\./g, ''), 'ons');
    assert.equal(gFromOns, row.gram, `Mismatch on ons=${row.ons}`);
    const gFromKg = convertInputToGrams(row.kg.replace(/\./g, ''), 'kg');
    assert.equal(gFromKg, row.gram, `Mismatch on kg=${row.kg}`);
    const calc = calculatePriceFromGrams({
      grossGrams: row.gram,
      pricePerKg: 14000,
      settings: {...DEFAULT_SCALE_SETTINGS, roundingStep: 'NONE'},
    });
    assert.equal(calc.ok, true);
    assert.equal(calc.finalSubtotal, Math.round((row.gram * 14000) / 1000));
  }

  // PRD §6.2 Fractions
  assert.equal(PRD_FRACTION_ROWS.length, 5);
  for (const frac of PRD_FRACTION_ROWS) {
    assert.equal(convertInputToGrams(frac.ons, 'ons'), frac.gram);
  }

  // FR-9 & FR-10 Formatting
  const conv = convertGramsToAllUnits(1000, 500);
  assert.equal(conv.gram, '1.000');
  assert.equal(conv.ons, '10');
  assert.equal(conv.pon, '2');
  assert.equal(conv.kg, '1');
  assert.equal(conv.kuintal, '0,01');
  assert.equal(conv.ton, '0,001');

  const desc = formatWeighedItemDescription({
    productName: 'Beras',
    variantLabel: '2,5 ons (250 g)',
    weightDisplay: '2,5 ons (250 g)',
    pricePerKg: 14000,
  });
  assert.equal(desc, 'Beras  2,5 ons (250 g)  @ Rp14.000/kg');

  // Standalone non-bundled catalog & weighable product invariants
  {
    assert.ok(CATALOG_SEED_VERSION >= 5);
    assert.ok(!/paket/i.test(DEFAULT_STORE_SETTINGS.promoBanner?.title || ''));
    for (const p of INITIAL_PUBLIC_PRODUCTS) {
      assert.equal(/paket/i.test(p.name), false, `Found bundled name: ${p.name}`);
      assert.equal(p.name.includes(' & '), false, `Found combined product name: ${p.name}`);
      assert.equal(
        DEPRECATED_BUNDLED_PRODUCT_IDS.includes(p.id),
        false,
        `Deprecated bundled ID still in seed: ${p.id}`
      );
      if (p.sellByWeight) {
        assert.ok((p.pricePerKg || 0) >= 500, `Missing pricePerKg on weighable product ${p.id}`);
        const oneOns = calculatePriceFromGrams({grossGrams: 100, pricePerKg: p.pricePerKg!});
        assert.equal(oneOns.ok, true);
        assert.ok(oneOns.finalSubtotal > 0);
      }
    }

    const requiredWeighableIds = [
      'kangkung-segar',
      'bayam-hijau-segar',
      'cabai-merah-segar',
      'beras-pandan-wangi',
      'telur-ayam-negeri',
    ];
    for (const id of requiredWeighableIds) {
      const found = INITIAL_PUBLIC_PRODUCTS.find((p) => p.id === id);
      assert.ok(found, `Missing standalone weighable product ${id}`);
      assert.equal(found.sellByWeight, true);
    }

    const requiredCounterIds = [
      'rokok-kretek-filter-12',
      'rokok-filter-bold-16',
      'rokok-mild-slim-16',
      'korek-api-gas-roda',
      'korek-api-kayu-pak',
      'obat-nyamuk-bakar-jumbo',
      'tisu-wajah-lembut-200',
      'baterai-alkaline-aa-4pcs',
    ];
    for (const id of requiredCounterIds) {
      const found = INITIAL_PUBLIC_PRODUCTS.find((p) => p.id === id);
      assert.ok(found, `Missing counter product ${id}`);
      assert.ok(
        found.image.startsWith('/src/assets/images/') && found.image.endsWith('.jpg'),
        `Invalid local image path on ${id}: ${found.image}`
      );
    }
    assert.equal(
      INITIAL_PUBLIC_PRODUCTS.filter((p) => p.category === 'Rokok & Korek').length,
      5
    );

    // Verify 1 g - 1.000 g (1 kg) and 1 kg - 1.000 kg (1 ton) calculation accuracy
    for (const g of [1, 100, 200, 250, 300, 500, 750, 1000, 2000, 5000, 100000, 1000000]) {
      const res = calculatePriceFromGrams({
        grossGrams: g,
        pricePerKg: 14000,
        settings: {...DEFAULT_SCALE_SETTINGS, roundingStep: 'NONE'},
      });
      assert.equal(res.ok, true);
      assert.equal(res.netGrams, g);
    }

    const fakeOldCatalog = [
      {
        ...INITIAL_PUBLIC_PRODUCTS[0],
        id: 'sayur-hijau-harian',
        name: 'Sayur Hijau Segar Harian',
      },
      {
        ...INITIAL_PUBLIC_PRODUCTS[0],
        id: 'air-galon-minuman',
        name: 'Air Mineral Galon & Teh Botol',
      },
      {
        ...INITIAL_PUBLIC_PRODUCTS[0],
        id: 'sabun-mandi-shampo',
        name: 'Sabun Mandi & Shampo Keluarga',
      },
      {
        ...INITIAL_PUBLIC_PRODUCTS[0],
        id: 'produk-custom-toko',
        name: 'Kerupuk Udang Asli',
        sellByWeight: false,
      },
    ];
    const migrated = migrateCatalogProductsToSeed(fakeOldCatalog, INITIAL_PUBLIC_PRODUCTS);
    assert.equal(migrated.some((p) => p.id === 'sayur-hijau-harian'), false);
    assert.equal(migrated.some((p) => p.id === 'air-galon-minuman'), false);
    assert.equal(migrated.some((p) => p.id === 'sabun-mandi-shampo'), false);
    assert.equal(migrated.some((p) => p.id === 'produk-custom-toko'), true);
    assert.equal(migrated.some((p) => p.id === 'air-mineral-galon'), true);
    assert.equal(migrated.some((p) => p.id === 'sabun-mandi-cair'), true);

    // Gram-level stock preservation & fractional deduction invariants
    const testVariant = {stock: 5, stockGrams: 5000};
    assert.equal(getVariantStockGrams(testVariant), 5000);
    // Deduct 250 g (2.5 ons) -> 4750 g remaining, integer kg floor is 4 kg
    setVariantStockGrams(testVariant, getVariantStockGrams(testVariant) - 250);
    assert.equal(testVariant.stockGrams, 4750);
    assert.equal(testVariant.stock, 4);
    // Warehouse stock entry (+10 kg) must preserve the 750 g remainder -> 14750 g (14 kg bulat)
    setVariantStockGrams(testVariant, getVariantStockGrams(testVariant) + 10 * 1000);
    assert.equal(testVariant.stockGrams, 14750);
    assert.equal(testVariant.stock, 14);
    // Low sub-1kg remainder (e.g. 250 g) still exposes stock >= 1 so item stays purchasable for 1 ons / 2.5 ons
    setVariantStockGrams(testVariant, 250);
    assert.equal(testVariant.stockGrams, 250);
    assert.equal(testVariant.stock, 1);
    // Zero grams resets stock cleanly to 0
    setVariantStockGrams(testVariant, 0);
    assert.equal(testVariant.stockGrams, 0);
    assert.equal(testVariant.stock, 0);
  }

  console.log('ALL SCALE CALCULATOR & STANDALONE CATALOG TESTS PASSED');
}

runAllTests();


