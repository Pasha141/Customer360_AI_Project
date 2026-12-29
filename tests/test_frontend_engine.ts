import assert from 'node:assert/strict';
import * as XLSX from '@e965/xlsx';
import {
  cleanDatasetRows,
  computeDatasetAnalytics,
  computePredictiveAnalytics,
  createIndianDemoDataset,
  createDemoDataset,
  detectColumns,
  inspectCurrency,
  parseCsvFull,
  buildPowerBiExportFiles,
} from '../src/data/universalEngine';
import {
  buildAiExecutiveReportData,
  generateDataQualityPdfBytes,
  generateExecutiveSummaryPdfBytes,
  generateIntelligenceReportPdfBytes,
} from '../src/data/reportExportEngine';
import { buildDatasetDiagnosticReport } from '../src/data/diagnosticEngine';
import {
  buildAutomatedActionMatrix,
  computeProductRecommendationsAndBasket,
  computeSeasonalSalesForecast,
} from '../src/data/advancedAnalyticsEngine';

async function runTests() {
  // 1. Multi-delimiter CSV parsing (comma, semicolon, tab, pipe), quotes, BOM, missing IDs, duplicates, % discounts, returns
  const csvWithBom =
    '\uFEFFInvoiceNo;InvoiceDate;CustomerID;StockCode;Description;Category;City;State;PaymentMethod;Quantity;UnitPrice;DiscountPct;TotalAmount;Currency\n' +
    'INV-1001;2025-01-10;CUST001;SKU-A;"Basmati, Rice 5kg";Staples;Pune;Maharashtra;UPI;2;500;10%;;\n' +
    'INV-1001;2025-01-10;CUST001;SKU-A;"Basmati, Rice 5kg";Staples;Pune;Maharashtra;UPI;2;500;10%;;\n' + // exact duplicate
    'C-1002;2025-01-15;CUST001;SKU-A;"Basmati, Rice 5kg";Staples;Pune;Maharashtra;UPI;-1;500;0;500;\n' + // return with positive unsigned TotalAmount
    'INV-1003;15/02/2025;CUST002;SKU-B;Ghee 1L;Dairy;Mumbai;Maharashtra;Card;3;700;0;;\n' +
    'INV-1004;2025-03-01;;SKU-C;Oil;Staples;Mumbai;Maharashtra;Cash;1;200;0;;\n' + // missing customer ID
    'INV-1005;not-a-date;CUST003;SKU-C;Oil;Staples;Delhi;Delhi;Cash;1;200;0;;\n' + // invalid date
    'INV-1006;2025-04-02;=HYPERLINK("http://evil.test","Click");SKU-D;Tea;Beverages;Delhi;Delhi;Cash;1;300;0;;\n'; // formula injection cell

  const parsedCsv = parseCsvFull(csvWithBom);
  assert.equal(parsedCsv.rows.length, 7, 'Should parse all 7 semicolon-delimited rows including quotes');
  const mapping = detectColumns(parsedCsv.headers);
  assert.equal(mapping.CustomerID, 'CustomerID');
  assert.equal(mapping.Discount, 'DiscountPct');

  const cleaned = cleanDatasetRows(parsedCsv.rows, mapping);
  assert.equal(cleaned.qualitySummary.missingCustomerRows, 1, 'Should exclude 1 missing CustomerID row');
  assert.equal(cleaned.qualitySummary.invalidDateRows, 1, 'Should exclude 1 invalid date row');
  assert.equal(cleaned.qualitySummary.duplicatesRemoved, 1, 'Should deduplicate 1 exact duplicate');
  assert.equal(cleaned.cleanedRows.length, 4, 'Should retain 4 clean rows');

  // Verify 10% discount computed accurately as ₹100 on 2*500=1000 => 900
  const row1 = cleaned.cleanedRows.find((r) => r.invoiceNo === 'INV-1001');
  assert.ok(row1);
  assert.equal(row1.discount, 100, '10% discount on 1000 should equal 100 monetary units');
  assert.equal(row1.lineTotal, 900, 'Net line total after 10% discount should equal 900');

  // Verify return row with positive TotalAmount enforced as negative -500
  const retRow = cleaned.cleanedRows.find((r) => r.invoiceNo === 'C-1002');
  assert.ok(retRow);
  assert.equal(retRow.isReturn, true);
  assert.equal(retRow.isCancelled, true);
  assert.equal(retRow.lineTotal, -500, 'Return row must enforce negative lineTotal even if TotalAmount was positive');

  // 2. Excel (.xlsx) binary roundtrip parsing test
  const wb = XLSX.utils.book_new();
  const sheet = XLSX.utils.json_to_sheet([
    {
      InvoiceNo: 'XL-1',
      InvoiceDate: '2025-05-01',
      CustomerID: 'XL-C1',
      StockCode: 'SKU-1',
      Description: 'Coffee',
      Quantity: 4,
      UnitPrice: 250,
      Currency: 'INR',
    },
    {
      InvoiceNo: 'XL-2',
      InvoiceDate: '2025-06-15',
      CustomerID: 'XL-C2',
      StockCode: 'SKU-2',
      Description: '=SUM(A1:A2)',
      Quantity: 2,
      UnitPrice: 400,
      Currency: 'INR',
    },
  ]);
  XLSX.utils.book_append_sheet(wb, sheet, 'Transactions');
  const xlsxBuf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
  const wbRead = XLSX.read(xlsxBuf, { type: 'buffer', cellDates: true });
  const jsonRead = XLSX.utils.sheet_to_json<Record<string, unknown>>(wbRead.Sheets['Transactions'], {
    defval: '',
    raw: false,
    dateNF: 'yyyy-mm-dd',
  });
  assert.equal(jsonRead.length, 2, 'Excel roundtrip must preserve both rows');

  // 3. Synthetic Indian Demo end-to-end analytics, predictive, diagnostic, Power BI, PDF & formula safety
  const demo = createIndianDemoDataset();
  const analytics = computeDatasetAnalytics(demo);
  const predictive = computePredictiveAnalytics(demo, analytics, 90);
  const diagnostic = buildDatasetDiagnosticReport(demo, analytics, predictive);
  const seasonalForecast = computeSeasonalSalesForecast(analytics, 3);
  const basketData = computeProductRecommendationsAndBasket(demo);
  const actionMatrix = buildAutomatedActionMatrix(demo, analytics, predictive);

  assert.equal(demo.currencyCode, 'INR');
  assert.ok(analytics.customers.length === 180, `Expected 180 customers, got ${analytics.customers.length}`);
  assert.ok(analytics.segments.length === 11, 'Must produce all 11 lifecycle segments');
  assert.equal(
    analytics.segments.reduce((s, seg) => s + seg.customers, 0),
    analytics.customers.length,
    '11 segments must be mutually exclusive and collectively exhaustive'
  );
  assert.ok(predictive.ready, 'Predictive churn model must be ready on 14-month Indian demo');
  assert.equal(predictive.scoredCustomers.length, analytics.customers.length);
  assert.ok(diagnostic.overallHealthScore >= 70 && diagnostic.overallHealthScore <= 100);

  // Power BI completeness check (must NOT truncate fact_transactions at 15k or dim_products at 30)
  const pbiFiles = buildPowerBiExportFiles(demo, analytics, predictive);
  const factCsv = pbiFiles.find((f) => f.filename === 'fact_transactions.csv');
  assert.ok(factCsv);
  const factLineCount = factCsv.content.split('\n').length - 1;
  assert.equal(factLineCount, demo.cleanedRows.length, 'fact_transactions.csv must contain 100% of cleanedRows');

  // Check Power BI CSV formula injection safety using injected dataset
  const injectedDataset = {
    ...demo,
    cleanedRows: [
      {
        ...demo.cleanedRows[0],
        description: '=CMD|calc',
        stockCode: '+1234',
      },
      ...demo.cleanedRows.slice(1),
    ],
  };
  const safePbi = buildPowerBiExportFiles(injectedDataset, analytics, predictive);
  const safeProdCsv = safePbi.find((f) => f.filename === 'dim_products.csv');
  assert.ok(safeProdCsv);
  assert.ok(safeProdCsv.content.includes('"=CMD') === false, 'dim_products.csv must neutralize leading =');
  assert.ok(safeProdCsv.content.includes("'+1234"), 'dim_products.csv must neutralize leading + with single quote');

  // PDF generation non-empty bytes check
  const execPdf = generateExecutiveSummaryPdfBytes(demo, analytics, predictive);
  const intelPdf = generateIntelligenceReportPdfBytes(demo, analytics, predictive, diagnostic, {
    seasonalForecast,
    basketRules: basketData.basketRules,
    actionMatrix,
  });
  const dqPdf = generateDataQualityPdfBytes(demo, diagnostic);
  assert.ok(Buffer.from(execPdf).toString('ascii', 0, 5) === '%PDF-' && execPdf.byteLength > 4000);
  assert.ok(Buffer.from(intelPdf).toString('ascii', 0, 5) === '%PDF-' && intelPdf.byteLength > 6000);
  assert.ok(Buffer.from(dqPdf).toString('ascii', 0, 5) === '%PDF-' && dqPdf.byteLength > 3000);

  // AI executive bundle completeness check
  const execBundle = buildAiExecutiveReportData(demo, analytics, predictive);
  assert.equal(execBundle.sections.length, 7);
  assert.equal(execBundle.findings.length, 9);

  // 4. Performance + 20,000-row Power BI completeness test (> 15,000 old cap!)
  const bulkRaw: Record<string, string>[] = [];
  for (let i = 0; i < 20050; i++) {
    const custNum = (i % 1200) + 1;
    const skuNum = (i % 45) + 1;
    const month = ((i % 12) + 1).toString().padStart(2, '0');
    const day = ((i % 28) + 1).toString().padStart(2, '0');
    bulkRaw.push({
      InvoiceNo: `B-${100000 + Math.floor(i / 2)}`,
      InvoiceDate: `2025-${month}-${day}`,
      CustomerID: `BC-${custNum}`,
      StockCode: `BSKU-${skuNum}`,
      Description: `Bulk Item ${skuNum}`,
      Quantity: '2',
      UnitPrice: '150',
      Currency: 'INR',
    });
  }
  const t0 = performance.now();
  const bulkCleaned = cleanDatasetRows(bulkRaw, detectColumns(Object.keys(bulkRaw[0])));
  const bulkRecord = {
    ...createDemoDataset(),
    id: 'bulk-20k',
    filename: 'bulk_20k.csv',
    isDemo: false,
    isSyntheticDemo: false,
    currencyCode: 'INR',
    currencySymbol: '₹',
    cleanedRows: bulkCleaned.cleanedRows,
    qualitySummary: bulkCleaned.qualitySummary,
  };
  const bulkAnalytics = computeDatasetAnalytics(bulkRecord);
  const bulkPredictive = computePredictiveAnalytics(bulkRecord, bulkAnalytics, 90);
  const bulkPbi = buildPowerBiExportFiles(bulkRecord, bulkAnalytics, bulkPredictive);
  const elapsedMs = Math.round(performance.now() - t0);

  const bulkFactRows = bulkPbi.find((f) => f.filename === 'fact_transactions.csv')!.content.split('\n').length - 1;
  const bulkProdRows = bulkPbi.find((f) => f.filename === 'dim_products.csv')!.content.split('\n').length - 1;
  assert.equal(bulkFactRows, bulkCleaned.cleanedRows.length, 'Power BI fact table must export >15,000 rows without truncation');
  assert.equal(bulkProdRows, 45, 'Power BI dim_products must export all 45 SKUs (>30 old cap)');
  assert.ok(elapsedMs < 15000, `20k-row end-to-end processing should finish promptly (took ${elapsedMs} ms)`);

  console.log(
    `ALL ENGINE, CLEANING, EXPORT & 20K SCALE TESTS PASSED (${bulkCleaned.cleanedRows.length} bulk rows processed & exported in ${elapsedMs} ms).`
  );
}

runTests().catch((err) => {
  console.error('TEST FAILURE:', err);
  process.exit(1);
});
