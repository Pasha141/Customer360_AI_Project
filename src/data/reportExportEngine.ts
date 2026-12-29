import { jsPDF } from 'jspdf';
import {
  AiAnalystFinding,
  buildNineAreaAnalystFindings,
} from './aiAnalystEngine';
import { PredictiveAnalyticsResult } from './sampleData';
import { DatasetDiagnosticReport } from './diagnosticEngine';
import {
  ActionMatrixItem,
  MarketBasketRule,
  SeasonalForecastResult,
} from './advancedAnalyticsEngine';
import {
  ComputedDatasetAnalytics,
  DatasetRecord,
  formatMoney,
} from './universalEngine';

export interface ReportSheet {
  name: string;
  headers: string[];
  rows: (string | number)[][];
}

export interface ExecutiveReportSection {
  sectionNumber: number;
  title: string;
  summary: string;
  bullets: string[];
}

export interface AiExecutiveReportBundle {
  sections: ExecutiveReportSection[];
  findings: AiAnalystFinding[];
  sheets: ReportSheet[];
  previewHeaders: string[];
  previewRows: (string | number)[][];
}

const FORMULA_PREFIXES = ['=', '+', '-', '@', '\t', '\r'];

function sanitizeSheetCell(val: string | number): string | number {
  if (typeof val === 'string' && val.length > 0 && FORMULA_PREFIXES.includes(val[0])) {
    return `'${val}`;
  }
  return val;
}

function pdfSafeText(input: string | number): string {
  return String(input)
    .replace(/₹/g, 'INR ')
    .replace(/£/g, 'GBP ')
    .replace(/€/g, 'EUR ')
    .replace(/¥/g, 'JPY ')
    .replace(/[—–]/g, '-')
    .replace(/°/g, ' deg')
    .replace(/[^\x20-\x7E]/g, ' ');
}

export async function downloadWorkbookXlsx(filename: string, sheets: ReportSheet[]): Promise<void> {
  const XLSX = await import('@e965/xlsx');
  const wb = XLSX.utils.book_new();
  for (const sheet of sheets) {
    const safeTitle = sheet.name.replace(/[:\\/?*[\]]/g, '').slice(0, 31) || 'Sheet';
    const aoa: (string | number)[][] = [
      sheet.headers.map((h) => sanitizeSheetCell(h)),
      ...sheet.rows.map((r) => r.map((cell) => sanitizeSheetCell(cell))),
    ];
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    ws['!cols'] = sheet.headers.map((h, idx) => {
      const maxLen = Math.max(
        h.length,
        ...sheet.rows.slice(0, 100).map((r) => String(r[idx] ?? '').length)
      );
      return { wch: Math.min(Math.max(maxLen + 3, 12), 42) };
    });
    XLSX.utils.book_append_sheet(wb, ws, safeTitle);
  }
  XLSX.writeFile(wb, filename.endsWith('.xlsx') ? filename : `${filename}.xlsx`);
}

export function downloadReportPdf(params: {
  filename: string;
  title: string;
  subtitle: string;
  sections?: ExecutiveReportSection[];
  tableHeaders: string[];
  tableRows: (string | number)[][];
}): void {
  const { filename, title, subtitle, sections = [], tableHeaders, tableRows } = params;
  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 38;
  const maxWidth = pageWidth - margin * 2;
  let y = 0;

  // Olive Vintage header band
  doc.setFillColor(52, 59, 39);
  doc.rect(0, 0, pageWidth, 68, 'F');
  doc.setTextColor(248, 244, 233);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.text(pdfSafeText(title), margin, 30);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  const subLines = doc.splitTextToSize(pdfSafeText(subtitle), maxWidth) as string[];
  doc.text(subLines.slice(0, 2), margin, 47);

  y = 90;
  const ensureSpace = (needed: number) => {
    if (y + needed > pageHeight - 40) {
      doc.addPage();
      y = 44;
    }
  };

  for (const sec of sections) {
    ensureSpace(64);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(52, 59, 39);
    doc.text(pdfSafeText(`${sec.sectionNumber}. ${sec.title}`), margin, y);
    y += 15;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.setTextColor(52, 49, 38);
    const sumLines = doc.splitTextToSize(pdfSafeText(sec.summary), maxWidth) as string[];
    for (const line of sumLines) {
      ensureSpace(14);
      doc.text(line, margin, y);
      y += 13;
    }

    for (const bullet of sec.bullets) {
      const bLines = doc.splitTextToSize(pdfSafeText(`- ${bullet}`), maxWidth - 10) as string[];
      for (const bl of bLines) {
        ensureSpace(14);
        doc.text(bl, margin + 8, y);
        y += 12.5;
      }
    }
    y += 8;
  }

  if (tableHeaders.length > 0 && tableRows.length > 0) {
    ensureSpace(54);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(118, 84, 59);
    doc.text('Data Summary Table', margin, y);
    y += 14;

    const colWidth = maxWidth / Math.min(tableHeaders.length, 6);
    const visibleCols = tableHeaders.slice(0, 6);
    doc.setFillColor(233, 223, 201);
    doc.rect(margin, y - 10, maxWidth, 16, 'F');
    doc.setFontSize(8);
    doc.setTextColor(52, 49, 38);
    visibleCols.forEach((h, i) => {
      doc.text(pdfSafeText(h).slice(0, 20), margin + 4 + i * colWidth, y);
    });
    y += 14;

    doc.setFont('helvetica', 'normal');
    const pdfRows = tableRows.slice(0, 45);
    for (const row of pdfRows) {
      ensureSpace(15);
      visibleCols.forEach((_, i) => {
        const cellVal = pdfSafeText(row[i] ?? '').slice(0, 30);
        doc.text(cellVal, margin + 4 + i * colWidth, y);
      });
      y += 13;
    }
    if (tableRows.length > pdfRows.length) {
      ensureSpace(18);
      y += 4;
      doc.setFontSize(8);
      doc.setTextColor(118, 84, 59);
      doc.text(
        pdfSafeText(
          `Note: PDF summary table shows top ${pdfRows.length} of ${tableRows.length.toLocaleString()} rows. Download CSV or Excel (.xlsx) for all ${tableRows.length.toLocaleString()} rows.`
        ),
        margin,
        y
      );
      y += 14;
    }
  }

  const pageCount = doc.getNumberOfPages();
  for (let p = 1; p <= pageCount; p += 1) {
    doc.setPage(p);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(130, 121, 104);
    doc.text(
      `Customer360 AI  |  Page ${p} of ${pageCount}`,
      margin,
      pageHeight - 20
    );
  }

  doc.save(filename.endsWith('.pdf') ? filename : `${filename}.pdf`);
}

export interface ExecutivePdfOptions {
  filename?: string;
  locationFilter?: string;
  startDate?: string;
  endDate?: string;
}

export function buildExecutiveSummaryPdfDoc(
  dataset: DatasetRecord,
  analytics: ComputedDatasetAnalytics,
  predictive: PredictiveAnalyticsResult,
  options: ExecutivePdfOptions = {}
): { doc: jsPDF; filename: string } {
  const sym = dataset.currencySymbol;
  const code = dataset.currencyCode;
  const bundle = buildAiExecutiveReportData(dataset, analytics, predictive);
  const baseSlug = dataset.filename.replace(/\.[^.]+$/, '').replace(/[^a-zA-Z0-9_-]+/g, '_');
  const rawName = options.filename || `${baseSlug}_executive_summary.pdf`;
  const filename = rawName.endsWith('.pdf') ? rawName : `${rawName}.pdf`;

  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 36;
  const maxWidth = pageWidth - margin * 2;
  let y = 0;

  const ensureSpace = (needed: number) => {
    if (y + needed > pageHeight - 44) {
      doc.addPage();
      y = 42;
    }
  };

  // Olive Vintage Header Banner (#343B27) + Antique Gold Rule (#A58A5A)
  doc.setFillColor(52, 59, 39);
  doc.rect(0, 0, pageWidth, 74, 'F');
  doc.setFillColor(165, 138, 90);
  doc.rect(0, 74, pageWidth, 3, 'F');

  doc.setTextColor(248, 244, 233);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.text('Customer360 AI - Executive Summary Report', margin, 30);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  const startLbl = options.startDate || analytics.minDate || 'Start';
  const endLbl = options.endDate || analytics.maxDate || 'End';
  const scopeLbl = options.locationFilter && options.locationFilter !== 'All Locations'
    ? `Scope: ${options.locationFilter}`
    : 'Scope: All Locations';
  const metaLine = pdfSafeText(
    `${dataset.filename} | ${dataset.isSyntheticDemo ? 'Synthetic Demo' : dataset.isDemo ? 'Demo' : 'User Dataset'} | Currency: ${code ?? 'Unset'} | Period: ${startLbl} to ${endLbl} | ${scopeLbl}`
  );
  const metaWrapped = doc.splitTextToSize(metaLine, maxWidth) as string[];
  doc.text(metaWrapped.slice(0, 2), margin, 48);

  y = 96;

  // 2x3 Executive KPI Cards Grid
  const highRiskCount = predictive.scoredCustomers.filter((c) => c.riskBand === 'High').length;
  const kpiCards = [
    {
      label: 'Total Net Revenue',
      value: pdfSafeText(formatMoney(analytics.kpis.totalNetRevenue, sym, 0, code)),
      sub: pdfSafeText(`Gross: ${formatMoney(analytics.kpis.grossSalesRevenue, sym, 0, code)}`),
    },
    {
      label: 'Completed Orders & AOV',
      value: `${analytics.kpis.totalCompletedOrders.toLocaleString()} orders`,
      sub: pdfSafeText(`AOV: ${formatMoney(analytics.kpis.aov, sym, 2, code)}`),
    },
    {
      label: 'Active Buyers & Repeat',
      value: `${analytics.kpis.completedOrderCustomers.toLocaleString()} buyers`,
      sub: `Repeat Rate: ${analytics.kpis.repeatRatePct.toFixed(1)}%`,
    },
    {
      label: 'Returns & Refunds',
      value: pdfSafeText(formatMoney(analytics.kpis.refundAmount, sym, 0, code)),
      sub: `Avg Spend: ${pdfSafeText(formatMoney(analytics.kpis.avgCustomerSpend, sym, 0, code))}`,
    },
    {
      label: 'Pareto Top 20% Share',
      value: `${analytics.paretoTop20Pct.toFixed(1)}%`,
      sub: `Top 20% revenue concentration`,
    },
    {
      label: 'Predictive Churn Risk',
      value: predictive.ready ? `${highRiskCount.toLocaleString()} High Risk` : 'Baseline',
      sub: predictive.ready
        ? `${predictive.primaryModelName.slice(0, 24)} (${predictive.windowDays}d)`
        : 'Needs >= 120d history',
    },
  ];

  const cardGap = 10;
  const cardWidth = (maxWidth - cardGap * 2) / 3;
  const cardHeight = 46;
  for (let rowIdx = 0; rowIdx < 2; rowIdx += 1) {
    ensureSpace(cardHeight + 12);
    for (let colIdx = 0; colIdx < 3; colIdx += 1) {
      const card = kpiCards[rowIdx * 3 + colIdx];
      const cx = margin + colIdx * (cardWidth + cardGap);
      doc.setFillColor(248, 244, 233);
      doc.setDrawColor(213, 200, 175);
      doc.roundedRect(cx, y, cardWidth, cardHeight, 4, 4, 'FD');

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
      doc.setTextColor(130, 121, 104);
      doc.text(card.label, cx + 8, y + 13);

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10.5);
      doc.setTextColor(52, 49, 38);
      doc.text(card.value.slice(0, 26), cx + 8, y + 27);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7);
      doc.setTextColor(118, 84, 59);
      doc.text(card.sub.slice(0, 32), cx + 8, y + 39);
    }
    y += cardHeight + 10;
  }

  y += 6;

  // 7 Narrative Executive Sections
  for (const sec of bundle.sections) {
    ensureSpace(58);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(52, 59, 39);
    doc.text(pdfSafeText(`${sec.sectionNumber}. ${sec.title}`), margin, y);
    y += 14;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(52, 49, 38);
    const sumLines = doc.splitTextToSize(pdfSafeText(sec.summary), maxWidth) as string[];
    for (const line of sumLines) {
      ensureSpace(13);
      doc.text(line, margin, y);
      y += 12.5;
    }

    for (const bullet of sec.bullets) {
      const bLines = doc.splitTextToSize(pdfSafeText(`- ${bullet}`), maxWidth - 10) as string[];
      doc.setTextColor(92, 84, 70);
      for (const bl of bLines) {
        ensureSpace(12.5);
        doc.text(bl, margin + 8, y);
        y += 11.5;
      }
    }
    y += 8;
  }

  // Top RFM Segments Summary Table
  const activeSegments = analytics.segments.filter((s) => s.customers > 0);
  if (activeSegments.length > 0) {
    ensureSpace(64);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(118, 84, 59);
    doc.text('11-Segment RFM Revenue Contribution', margin, y);
    y += 14;

    const colWidths = [145, 70, 65, 115, 128];
    const headers = ['Segment', 'Customers', 'Share %', `Revenue (${code ?? ''})`, 'Avg Recency'];
    doc.setFillColor(233, 223, 201);
    doc.rect(margin, y - 10, maxWidth, 16, 'F');
    doc.setFontSize(8);
    doc.setTextColor(52, 49, 38);
    let xCursor = margin + 4;
    headers.forEach((h, idx) => {
      doc.text(pdfSafeText(h), xCursor, y);
      xCursor += colWidths[idx];
    });
    y += 14;

    doc.setFont('helvetica', 'normal');
    for (const seg of activeSegments) {
      ensureSpace(14);
      const vals = [
        pdfSafeText(seg.name).slice(0, 26),
        seg.customers.toLocaleString(),
        `${seg.sharePct.toFixed(1)}%`,
        pdfSafeText(formatMoney(seg.totalRevenue, sym, 0, code)).slice(0, 20),
        `${Math.round(seg.avgRecency)} days`,
      ];
      xCursor = margin + 4;
      vals.forEach((v, idx) => {
        doc.text(v, xCursor, y);
        xCursor += colWidths[idx];
      });
      y += 13;
    }
  }

  // Olive Vintage Page Footers
  const pageCount = doc.getNumberOfPages();
  for (let p = 1; p <= pageCount; p += 1) {
    doc.setPage(p);
    doc.setDrawColor(213, 200, 175);
    doc.line(margin, pageHeight - 32, pageWidth - margin, pageHeight - 32);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(130, 121, 104);
    doc.text(
      pdfSafeText(`Customer360 AI - Executive Summary (${dataset.filename})`),
      margin,
      pageHeight - 20
    );
    doc.text(`Page ${p} of ${pageCount}`, pageWidth - margin - 55, pageHeight - 20);
  }

  return { doc, filename };
}

export function generateExecutiveSummaryPdfBytes(
  dataset: DatasetRecord,
  analytics: ComputedDatasetAnalytics,
  predictive: PredictiveAnalyticsResult,
  options: ExecutivePdfOptions = {}
): Uint8Array {
  const { doc } = buildExecutiveSummaryPdfDoc(dataset, analytics, predictive, options);
  return new Uint8Array(doc.output('arraybuffer'));
}

export function exportExecutiveSummaryPdf(
  dataset: DatasetRecord,
  analytics: ComputedDatasetAnalytics,
  predictive: PredictiveAnalyticsResult,
  options: ExecutivePdfOptions = {}
): { filename: string; byteLength: number } {
  const { doc, filename } = buildExecutiveSummaryPdfDoc(dataset, analytics, predictive, options);
  const bytes = new Uint8Array(doc.output('arraybuffer'));
  doc.save(filename);
  return { filename, byteLength: bytes.byteLength };
}

export function buildAiExecutiveReportData(
  dataset: DatasetRecord,
  analytics: ComputedDatasetAnalytics,
  predictive: PredictiveAnalyticsResult
): AiExecutiveReportBundle {
  const sym = dataset.currencySymbol;
  const code = dataset.currencyCode;
  const findings = buildNineAreaAnalystFindings(dataset, analytics, predictive);
  const topSeg = [...analytics.segments]
    .filter((s) => s.customers > 0)
    .sort((a, b) => b.totalRevenue - a.totalRevenue)[0];
  const highRiskCount = predictive.scoredCustomers.filter((c) => c.riskBand === 'High').length;
  const overdueCount = predictive.nextPurchaseRows.filter((r) => r.status === 'Overdue').length;

  const sections: ExecutiveReportSection[] = [
    {
      sectionNumber: 1,
      title: 'Executive Summary & Currency Provenance',
      summary: `${dataset.filename} (${analytics.minDate} to ${analytics.maxDate}) generated ${formatMoney(analytics.kpis.totalNetRevenue, sym, 0, code)} net revenue across ${analytics.kpis.completedOrderCustomers.toLocaleString()} active buyers and ${analytics.kpis.totalCompletedOrders.toLocaleString()} completed orders.`,
      bullets: [
        `Original Currency: ${analytics.currencyProvenance.originalSummary} | Display Currency: ${analytics.currencyProvenance.displayCode ?? 'Unset'}`,
        analytics.currencyProvenance.conversionNote,
        `Pareto concentration: Top 20% of buyers account for ${analytics.paretoTop20Pct.toFixed(1)}% of net revenue.`,
      ],
    },
    {
      sectionNumber: 2,
      title: 'Revenue & Customer Performance',
      summary: `Gross sales of ${formatMoney(analytics.kpis.grossSalesRevenue, sym, 0, code)} less returns/refunds of ${formatMoney(analytics.kpis.refundAmount, sym, 0, code)} yielded AOV ${formatMoney(analytics.kpis.aov, sym, 2, code)}.`,
      bullets: [
        `Repeat purchase rate: ${analytics.kpis.repeatRatePct.toFixed(1)}% (${analytics.repeatStats.repeatBuyers.toLocaleString()} repeat vs ${analytics.repeatStats.oneTimeBuyers.toLocaleString()} one-time buyers).`,
        `Average customer net spend: ${formatMoney(analytics.kpis.avgCustomerSpend, sym, 0, code)}.`,
        analytics.periodComparison.available
          ? analytics.periodComparison.note
          : 'Single-period comparison baseline.',
      ],
    },
    {
      sectionNumber: 3,
      title: 'Key AI Business Analyst Findings (9 Strategic Areas)',
      summary: 'Structured synthesis separating Verified Data Facts from AI Interpretation across all 9 analytical domains.',
      bullets: findings.map((f) => `${f.areaTitle}: ${f.whatHappened}`),
    },
    {
      sectionNumber: 4,
      title: '11-Segment RFM Analysis',
      summary: topSeg
        ? `${topSeg.name} anchors segment revenue at ${formatMoney(topSeg.totalRevenue, sym, 0, code)} (${topSeg.revenueSharePct.toFixed(1)}% share).`
        : '11 priority-ordered RFM segments computed.',
      bullets: analytics.segments
        .filter((s) => s.customers > 0)
        .slice(0, 6)
        .map(
          (s) =>
            `${s.name}: ${s.customers.toLocaleString()} buyers (${s.sharePct.toFixed(1)}%) · ${formatMoney(s.totalRevenue, sym, 0, code)} (${s.revenueSharePct.toFixed(1)}% revenue)`
        ),
    },
    {
      sectionNumber: 5,
      title: 'Churn, Retention Risks & Product Demand Outlook',
      summary: predictive.ready
        ? `${predictive.primaryModelName} (cutoff ${predictive.cutoffDate}) scored ${highRiskCount.toLocaleString()} High-probability churn accounts and ${overdueCount.toLocaleString()} overdue repeat buyers.`
        : `Predictive churn ML status: ${predictive.reason ?? 'Unavailable for active timeline'}.`,
      bullets: [
        predictive.productDemandForecast?.ready
          ? `Product Demand Forecast (Top ${predictive.productDemandForecast.rows.length} SKUs): #1 "${predictive.productDemandForecast.rows[0].description}" projects ${predictive.productDemandForecast.rows[0].projected3MUnits.toLocaleString()} units (${formatMoney(predictive.productDemandForecast.rows[0].projected3MRevenue, sym, 0, code)}) over 3 months.`
          : `Product Demand Forecast: ${predictive.productDemandForecast?.reason ?? 'Requires >= 4 monthly periods + SKU mapping.'}`,
        ...analytics.inactivityBuckets
          .filter((b) => b.bucket.startsWith('91') || b.bucket.startsWith('181'))
          .map(
            (b) =>
              `${b.bucket}: ${b.customers.toLocaleString()} buyers (${formatMoney(b.revenueAtRisk, sym, 0, code)} historical spend)`
          ),
      ],
    },
    {
      sectionNumber: 6,
      title: 'Product & Regional Opportunities',
      summary: 'Top revenue-driving SKUs, categories, and geographic hubs computed from cleaned transactions.',
      bullets: [
        ...(analytics.products[0]
          ? [
              `Top Product: ${analytics.products[0].description} (${formatMoney(analytics.products[0].netRevenue, sym, 0, code)}, ${analytics.products[0].returnRatePct.toFixed(2)}% return rate).`,
            ]
          : ['SKU columns unmapped.']),
        ...(analytics.locations[0]
          ? [
              `Leading Market: ${analytics.locations[0].location} (${formatMoney(analytics.locations[0].netRevenue, sym, 0, code)}, ${analytics.locations[0].sharePct}% share).`,
            ]
          : ['Location column unmapped.']),
        ...(analytics.categories[0]
          ? [
              `Leading Category: ${analytics.categories[0].category} (${formatMoney(analytics.categories[0].netRevenue, sym, 0, code)}, ${analytics.categories[0].sharePct}% share).`,
            ]
          : []),
      ],
    },
    {
      sectionNumber: 7,
      title: 'Recommended Actions',
      summary: 'Prioritized commercial and retention steps grounded in active dataset behavior.',
      bullets: [
        'Deploy targeted win-back offers to Cannot Lose Them and At Risk buyers without eroding Champion margins.',
        `Schedule second-order nudges around ${analytics.repeatStats.medianGapDays ? `${Math.round(analytics.repeatStats.medianGapDays)} days` : '30 days'} post purchase for one-time buyers.`,
        'Increase replenishment buffer on Growing SKUs and verify packaging/fit on elevated return-rate items.',
      ],
    },
  ];

  const sheets: ReportSheet[] = [
    {
      name: '1_Executive_Summary',
      headers: ['Section #', 'Section Title', 'Executive Summary', 'Key Evidence'],
      rows: sections.map((s) => [s.sectionNumber, s.title, s.summary, s.bullets.join(' | ')]),
    },
    {
      name: '2_AI_Analyst_9_Areas',
      headers: ['Area #', 'Strategic Area', 'What Happened', 'Verified Data Facts', 'AI Interpretation', 'Recommended Actions'],
      rows: findings.map((f) => [
        f.areaNumber,
        f.areaTitle,
        f.whatHappened,
        f.verifiedDataFacts.join(' | '),
        f.aiInterpretation,
        f.recommendedActions.join(' | '),
      ]),
    },
    {
      name: '3_11_Segment_Analysis',
      headers: ['Priority', 'Segment', 'Customers', 'Share %', `Revenue (${code ?? ''})`, 'Rev Share %', 'Avg Recency (d)', 'Recommended Action'],
      rows: analytics.segments.map((s) => [
        s.priority,
        s.name,
        s.customers,
        s.sharePct,
        s.totalRevenue,
        s.revenueSharePct,
        s.avgRecency,
        s.recommendedAction,
      ]),
    },
    {
      name: '4_Products_Regions',
      headers: ['SKU', 'Product', `Net Revenue (${code ?? ''})`, 'Net Units', 'Return %', 'Market'],
      rows: analytics.products.map((p) => [
        p.code,
        p.description,
        p.netRevenue,
        p.netUnits,
        p.returnRatePct,
        p.country,
      ]),
    },
  ];

  if (predictive.productDemandForecast?.ready && predictive.productDemandForecast.rows.length > 0) {
    sheets.push({
      name: '5_Product_Demand_Forecast',
      headers: ['SKU', 'Product', 'Recent Mo Units', 'Next Mo Units', '3M Units', `3M Proj Rev (${code ?? ''})`, 'Trend'],
      rows: predictive.productDemandForecast.rows.map((r) => [
        r.code,
        r.description,
        r.recentMonthlyUnits,
        r.projectedNextMonthUnits,
        r.projected3MUnits,
        r.projected3MRevenue,
        r.trendDirection,
      ]),
    });
  }

  return {
    sections,
    findings,
    sheets,
    previewHeaders: ['Section #', 'Executive Report Section', 'Headline Summary'],
    previewRows: sections.map((s) => [s.sectionNumber, s.title, s.summary]),
  };
}

export interface IntelligenceReportExtras {
  filename?: string;
  seasonalForecast?: SeasonalForecastResult;
  basketRules?: MarketBasketRule[];
  actionMatrix?: ActionMatrixItem[];
}

function addOliveFooterAllPages(doc: jsPDF, label: string, margin = 36): void {
  const pageCount = doc.getNumberOfPages();
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  for (let p = 1; p <= pageCount; p += 1) {
    doc.setPage(p);
    doc.setDrawColor(213, 200, 175);
    doc.line(margin, pageHeight - 32, pageWidth - margin, pageHeight - 32);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(130, 121, 104);
    doc.text(pdfSafeText(label), margin, pageHeight - 20);
    doc.text(`Page ${p} of ${pageCount}`, pageWidth - margin - 55, pageHeight - 20);
  }
}

export function buildIntelligenceReportPdfDoc(
  dataset: DatasetRecord,
  analytics: ComputedDatasetAnalytics,
  predictive: PredictiveAnalyticsResult,
  diagnostic: DatasetDiagnosticReport,
  extras: IntelligenceReportExtras = {}
): { doc: jsPDF; filename: string } {
  const sym = dataset.currencySymbol;
  const code = dataset.currencyCode;
  const baseSlug = dataset.filename.replace(/\.[^.]+$/, '').replace(/[^a-zA-Z0-9_-]+/g, '_');
  const rawName = extras.filename || `${baseSlug}_ai_intelligence_report.pdf`;
  const filename = rawName.endsWith('.pdf') ? rawName : `${rawName}.pdf`;

  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 36;
  const maxWidth = pageWidth - margin * 2;
  let y = 0;

  const ensureSpace = (needed: number) => {
    if (y + needed > pageHeight - 46) {
      doc.addPage();
      y = 44;
    }
  };

  const drawSectionHeading = (num: number, title: string) => {
    ensureSpace(44);
    doc.setFillColor(233, 223, 201);
    doc.rect(margin, y - 12, maxWidth, 20, 'F');
    doc.setFillColor(52, 59, 39);
    doc.rect(margin, y - 12, 4, 20, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(52, 59, 39);
    doc.text(pdfSafeText(`${num}. ${title}`), margin + 10, y + 2);
    y += 20;
  };

  const writeParagraph = (text: string, color: [number, number, number] = [52, 49, 38], fontSize = 9) => {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(fontSize);
    doc.setTextColor(color[0], color[1], color[2]);
    const lines = doc.splitTextToSize(pdfSafeText(text), maxWidth) as string[];
    for (const line of lines) {
      ensureSpace(13);
      doc.text(line, margin, y);
      y += 12.5;
    }
  };

  const writeBulletList = (bullets: string[], indent = 10) => {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.8);
    doc.setTextColor(72, 66, 54);
    for (const b of bullets) {
      const bLines = doc.splitTextToSize(pdfSafeText(`- ${b}`), maxWidth - indent) as string[];
      for (const line of bLines) {
        ensureSpace(12.5);
        doc.text(line, margin + indent, y);
        y += 11.8;
      }
    }
    y += 4;
  };

  // SECTION 1: COVER PAGE
  doc.setFillColor(52, 59, 39);
  doc.rect(0, 0, pageWidth, 210, 'F');
  doc.setFillColor(165, 138, 90);
  doc.rect(0, 210, pageWidth, 4, 'F');

  doc.setTextColor(248, 244, 233);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(22);
  doc.text('Customer360 AI', margin, 74);
  doc.setFontSize(15);
  doc.text('12-Section Business & Dataset Intelligence Report', margin, 102);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(213, 200, 175);
  doc.text(pdfSafeText(`Active Dataset: ${dataset.filename}`), margin, 136);
  doc.text(
    pdfSafeText(
      `Timeline: ${diagnostic.sectionAHealth.dateMin} to ${diagnostic.sectionAHealth.dateMax} (${diagnostic.sectionAHealth.spanDays} days)`
    ),
    margin,
    154
  );
  doc.text(
    pdfSafeText(
      `Origin: ${dataset.isSyntheticDemo ? 'Synthetic Indian Demo' : dataset.isDemo ? 'Demo' : 'User-Uploaded'} | Currency: ${code ?? 'Unset'} | Generated: ${diagnostic.generatedAt}`
    ),
    margin,
    172
  );

  y = 246;
  // Cover Executive Scorecard
  doc.setFillColor(248, 244, 233);
  doc.setDrawColor(213, 200, 175);
  doc.roundedRect(margin, y, maxWidth, 88, 6, 6, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(52, 59, 39);
  doc.text('Executive Snapshot & Data Health', margin + 14, y + 22);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(52, 49, 38);
  doc.text(
    pdfSafeText(
      `Dataset Health Score: ${diagnostic.overallHealthScore}/100 (${diagnostic.healthGrade})   |   Net Revenue: ${diagnostic.sectionBPerformance.netRevenueFormatted}`
    ),
    margin + 14,
    y + 44
  );
  doc.text(
    pdfSafeText(
      `Active Buyers: ${diagnostic.sectionBPerformance.activeBuyers.toLocaleString()}   |   Orders: ${diagnostic.sectionBPerformance.completedOrders.toLocaleString()}   |   Repeat Rate: ${diagnostic.sectionBPerformance.repeatRatePct.toFixed(1)}%`
    ),
    margin + 14,
    y + 62
  );

  y += 116;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(52, 59, 39);
  doc.text('Report Contents (12 Sections)', margin, y);
  y += 16;
  const toc = [
    '1. Cover Page & Executive Snapshot',
    '2. Dataset Information & Schema Provenance',
    '3. Executive Summary',
    '4. Data Quality & Outlier Assessment',
    '5. Business Performance Analysis',
    '6. Identified Commercial & Data Problems',
    '7. Root Cause Analysis (Verified Evidence vs. AI Hypotheses)',
    '8. AI Solutions & Value Levers',
    '9. Predictive Analytics, Uncertainty & Demand Outlook',
    '10. Visual Analytics Charts & Summary Tables',
    '11. Recommended 0 / 30 / 60 / 90-Day Action Plan',
    '12. Model Methodology & Limitations',
  ];
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(72, 66, 54);
  for (const item of toc) {
    doc.text(item, margin + 8, y);
    y += 16;
  }

  // Page 2 onwards
  doc.addPage();
  y = 44;

  // SECTION 2: DATASET INFORMATION
  drawSectionHeading(2, 'Dataset Information & Schema Provenance');
  writeBulletList([
    `Filename: ${dataset.filename} (Dataset ID: ${dataset.id})`,
    `Source Rows: ${diagnostic.sectionAHealth.sourceRows.toLocaleString()} | Clean Retained Rows: ${diagnostic.sectionAHealth.cleanRows.toLocaleString()} (${diagnostic.sectionAHealth.retentionPct}%)`,
    `Date Coverage: ${diagnostic.sectionAHealth.dateMin} to ${diagnostic.sectionAHealth.dateMax} (${diagnostic.sectionAHealth.spanDays} days)`,
    `Original Currency: ${analytics.currencyProvenance.originalSummary} | Display Currency: ${analytics.currencyProvenance.displayCode ?? 'Unset'}`,
    `Mapped Required Fields: ${diagnostic.sectionAHealth.mappedRequiredFields.join(', ') || 'None'}`,
    `Mapped Optional Fields: ${diagnostic.sectionAHealth.mappedOptionalFields.join(', ') || 'None'}`,
  ]);

  // SECTION 3: EXECUTIVE SUMMARY
  drawSectionHeading(3, 'Executive Summary');
  writeParagraph(
    `${dataset.filename} generated ${diagnostic.sectionBPerformance.netRevenueFormatted} in net revenue across ${diagnostic.sectionBPerformance.completedOrders.toLocaleString()} completed orders and ${diagnostic.sectionBPerformance.activeBuyers.toLocaleString()} active customers (AOV ${diagnostic.sectionBPerformance.aovFormatted}).`
  );
  y += 4;
  writeBulletList([
    `Repeat purchase rate stands at ${diagnostic.sectionBPerformance.repeatRatePct.toFixed(1)}%, with Top 20% Pareto revenue concentration at ${diagnostic.sectionBPerformance.paretoTop20Pct.toFixed(1)}%.`,
    `Leading SKU: ${diagnostic.sectionBPerformance.topProductSummary}.`,
    `Leading Geographic Market: ${diagnostic.sectionBPerformance.topRegionSummary}.`,
  ]);

  // SECTION 4: DATA QUALITY ASSESSMENT
  drawSectionHeading(4, 'Data Quality & Outlier Assessment');
  writeBulletList([
    `Data Health Score: ${diagnostic.overallHealthScore}/100 (${diagnostic.healthGrade})`,
    `Missing CustomerID rows dropped: ${diagnostic.sectionAHealth.missingCustomerRows.toLocaleString()} | Exact duplicates stripped: ${diagnostic.sectionAHealth.duplicatesRemoved.toLocaleString()}`,
    `Invalid dates: ${diagnostic.sectionAHealth.invalidDateRows.toLocaleString()} | Return credit lines: ${diagnostic.sectionAHealth.returnRows.toLocaleString()} | Cancelled invoices: ${diagnostic.sectionAHealth.cancelledInvoiceRows.toLocaleString()}`,
    ...diagnostic.sectionAHealth.outliers.map(
      (o) => `${o.metric} (${o.method}): Upper fence ${o.upperFence.toLocaleString('en-IN')}, ${o.outlierCount.toLocaleString()} high-value outliers (max ${o.maxObserved.toLocaleString('en-IN')}).`
    ),
  ]);

  // SECTION 5: BUSINESS PERFORMANCE ANALYSIS
  drawSectionHeading(5, 'Business Performance Analysis');
  writeBulletList([
    `Gross Completed Sales: ${diagnostic.sectionBPerformance.grossSalesFormatted} | Returns/Refunds: ${diagnostic.sectionBPerformance.refundAmountFormatted} | Discounts: ${diagnostic.sectionBPerformance.discountsFormatted}`,
    `Net Revenue: ${diagnostic.sectionBPerformance.netRevenueFormatted} | Average Spend per Customer: ${diagnostic.sectionBPerformance.avgCustomerSpendFormatted}`,
    `Category Leader: ${diagnostic.sectionBPerformance.topCategorySummary}`,
    analytics.periodComparison.available
      ? `Period Comparison: ${analytics.periodComparison.note}`
      : 'Single-period view.',
  ]);

  // SECTION 6: IDENTIFIED PROBLEMS
  drawSectionHeading(6, 'Identified Problems');
  writeBulletList(
    diagnostic.sectionCProblems.map(
      (p) => `[${p.severity}] ${p.title} - Evidence: ${p.evidenceMetric}. ${p.impactSummary}`
    )
  );

  // SECTION 7: ROOT CAUSE ANALYSIS
  drawSectionHeading(7, 'Root Cause Analysis (Facts vs. AI Hypotheses)');
  writeParagraph('Verified Data Evidence:', [52, 59, 39], 9.2);
  writeBulletList(diagnostic.sectionDRootCause.verifiedFacts);
  writeParagraph('AI Operational Hypotheses (For Team Verification):', [118, 84, 59], 9.2);
  writeBulletList(diagnostic.sectionDRootCause.aiHypotheses);

  // SECTION 8: AI SOLUTIONS
  drawSectionHeading(8, 'AI Solutions & Strategic Recommendations');
  writeBulletList(
    diagnostic.sectionESolutions.map(
      (s) => `${s.title} (${s.targetProblem}): ${s.recommendation} Expected Impact: ${s.expectedImpact}`
    )
  );

  // SECTION 9: PREDICTIVE ANALYTICS & UNCERTAINTY
  drawSectionHeading(9, 'Predictive Analytics & Confidence Outlook');
  writeBulletList([
    `Churn Modeling: ${diagnostic.sectionFPredictive.churnStatus}`,
    `Revenue Projection: ${diagnostic.sectionFPredictive.revenueForecastStatus}`,
    `SKU Demand Outlook: ${diagnostic.sectionFPredictive.skuDemandStatus}`,
    `Repeat Cadence Timing: ${diagnostic.sectionFPredictive.repeatCadenceSummary}`,
    `CLV Benchmark: ${diagnostic.sectionFPredictive.estimated12mClvLeader}`,
    ...(extras.seasonalForecast?.ready
      ? [`Seasonal Decomposition: ${extras.seasonalForecast.method} (${extras.seasonalForecast.note})`]
      : []),
  ]);

  // SECTION 10: CHARTS & SUMMARY TABLES (Native Vector Charts in jsPDF)
  doc.addPage();
  y = 44;
  drawSectionHeading(10, 'Charts & Summary Tables');

  // Chart 1: Monthly Revenue Bar Chart (native Olive Vintage vector bars)
  const monthlyPoints = analytics.monthlyRevenue.slice(-12);
  if (monthlyPoints.length > 0) {
    ensureSpace(165);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(52, 49, 38);
    doc.text('Monthly Net Revenue Trajectory', margin, y);
    y += 10;

    const chartW = maxWidth;
    const chartH = 110;
    doc.setFillColor(248, 244, 233);
    doc.setDrawColor(213, 200, 175);
    doc.rect(margin, y, chartW, chartH, 'FD');

    const maxRev = Math.max(...monthlyPoints.map((m) => Math.max(0, m.netRevenue)), 1);
    const slotW = (chartW - 24) / monthlyPoints.length;
    const barW = Math.max(8, Math.min(26, slotW * 0.58));

    monthlyPoints.forEach((m, idx) => {
      const ratio = Math.max(0, m.netRevenue) / maxRev;
      const bH = Math.max(2, ratio * (chartH - 34));
      const bx = margin + 12 + idx * slotW + (slotW - barW) / 2;
      const by = y + chartH - 20 - bH;
      doc.setFillColor(idx === monthlyPoints.length - 1 ? 118 : 52, idx === monthlyPoints.length - 1 ? 84 : 59, idx === monthlyPoints.length - 1 ? 59 : 39);
      doc.rect(bx, by, barW, bH, 'F');
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.5);
      doc.setTextColor(82, 75, 62);
      doc.text(m.month.slice(2), bx, y + chartH - 7);
    });
    y += chartH + 18;
  }

  // Chart 2: Top Segments Horizontal Bar Chart
  const topSegs = [...analytics.segments]
    .filter((s) => s.customers > 0)
    .sort((a, b) => b.totalRevenue - a.totalRevenue)
    .slice(0, 7);
  if (topSegs.length > 0) {
    ensureSpace(155);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(52, 49, 38);
    doc.text('Top 7 Customer Segments by Net Revenue Share', margin, y);
    y += 12;

    const maxSegRev = Math.max(...topSegs.map((s) => s.totalRevenue), 1);
    const barMaxW = maxWidth - 220;
    for (const seg of topSegs) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(52, 49, 38);
      doc.text(pdfSafeText(seg.name).slice(0, 24), margin, y + 8);

      doc.setFillColor(233, 223, 201);
      doc.rect(margin + 135, y, barMaxW, 10, 'F');
      const fillW = Math.max(2, (seg.totalRevenue / maxSegRev) * barMaxW);
      doc.setFillColor(165, 138, 90);
      doc.rect(margin + 135, y, fillW, 10, 'F');

      doc.text(
        pdfSafeText(`${formatMoney(seg.totalRevenue, sym, 0, code)} (${seg.revenueSharePct.toFixed(1)}%)`),
        margin + 142 + barMaxW,
        y + 8
      );
      y += 16;
    }
    y += 8;
  }

  // Market Basket Top Pairs Table if available
  if (extras.basketRules && extras.basketRules.length > 0) {
    ensureSpace(80);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(118, 84, 59);
    doc.text('Market Basket Cross-Sell Association Rules (Top Lift)', margin, y);
    y += 14;

    const widths = [165, 165, 55, 65, 65];
    const hdrs = ['Bought Item (A)', 'Recommended (B)', 'Orders', 'Conf %', 'Lift'];
    doc.setFillColor(233, 223, 201);
    doc.rect(margin, y - 10, maxWidth, 15, 'F');
    doc.setFontSize(7.8);
    doc.setTextColor(52, 49, 38);
    let xc = margin + 4;
    hdrs.forEach((h, i) => {
      doc.text(h, xc, y);
      xc += widths[i];
    });
    y += 13;

    doc.setFont('helvetica', 'normal');
    for (const rule of extras.basketRules.slice(0, 8)) {
      ensureSpace(14);
      let rx = margin + 4;
      const cells = [
        pdfSafeText(rule.antecedent).slice(0, 28),
        pdfSafeText(rule.consequent).slice(0, 28),
        String(rule.pairOrders),
        `${rule.confidencePct.toFixed(1)}%`,
        `${rule.lift.toFixed(2)}x`,
      ];
      cells.forEach((c, i) => {
        doc.text(c, rx, y);
        rx += widths[i];
      });
      y += 12.5;
    }
    y += 10;
  }

  // SECTION 11: RECOMMENDED ACTION PLAN (0 / 30 / 60 / 90 DAYS)
  drawSectionHeading(11, 'Recommended Action Plan (0 / 30 / 60 / 90 Days)');
  for (const bucket of diagnostic.sectionGActionPlan) {
    ensureSpace(36);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.2);
    doc.setTextColor(118, 84, 59);
    doc.text(pdfSafeText(bucket.horizon), margin, y);
    y += 13;
    writeBulletList(bucket.actions);
  }
  if (extras.actionMatrix && extras.actionMatrix.length > 0) {
    writeParagraph('Prioritized Impact x Urgency Owner Matrix:', [52, 59, 39], 9);
    writeBulletList(
      extras.actionMatrix.slice(0, 4).map(
        (m) => `[Score ${m.priorityScore}] ${m.title} (Owner: ${m.owner}) - ${m.recommendedStep}`
      )
    );
  }

  // SECTION 12: MODEL METHODOLOGY & LIMITATIONS
  drawSectionHeading(12, 'Model Methodology & Limitations');
  writeBulletList([
    'RFM Segmentation: Computes Recency, Frequency, and Net Monetary scores strictly on non-cancelled, net completed customer orders across 11 mutually exclusive lifecycle tiers.',
    'Chronological Holdout Churn ML: Uses observation-window-only RFM/inter-order features to prevent target leakage; reports ROC-AUC, precision, recall, and confusion counts.',
    'Outliers & Anomalies: Uses non-parametric Tukey IQR (1.5x) fences and Median Absolute Deviation (MAD) Modified Z-scores (|z| >= 2.2) so heavy-tailed VIP spend does not skew baselines.',
    'Forecasting & Uncertainty: Seasonal index decomposition + damped trend for >= 8 months (linear damped fallback < 8 months); bands represent historical variance rather than guaranteed future revenue.',
    'Market Basket & Cosine Similarity: Computed strictly from co-occurring completed invoice baskets; unavailable on single-item order datasets.',
  ]);

  addOliveFooterAllPages(doc, `Customer360 AI - 12-Section Intelligence Report (${dataset.filename})`, margin);
  return { doc, filename };
}

export function generateIntelligenceReportPdfBytes(
  dataset: DatasetRecord,
  analytics: ComputedDatasetAnalytics,
  predictive: PredictiveAnalyticsResult,
  diagnostic: DatasetDiagnosticReport,
  extras: IntelligenceReportExtras = {}
): Uint8Array {
  const { doc } = buildIntelligenceReportPdfDoc(dataset, analytics, predictive, diagnostic, extras);
  return new Uint8Array(doc.output('arraybuffer'));
}

export function exportIntelligenceReportPdf(
  dataset: DatasetRecord,
  analytics: ComputedDatasetAnalytics,
  predictive: PredictiveAnalyticsResult,
  diagnostic: DatasetDiagnosticReport,
  extras: IntelligenceReportExtras = {}
): { filename: string; byteLength: number } {
  const { doc, filename } = buildIntelligenceReportPdfDoc(
    dataset,
    analytics,
    predictive,
    diagnostic,
    extras
  );
  const bytes = new Uint8Array(doc.output('arraybuffer'));
  doc.save(filename);
  return { filename, byteLength: bytes.byteLength };
}

export function buildDataQualityPdfDoc(
  dataset: DatasetRecord,
  diagnostic: DatasetDiagnosticReport,
  customFilename?: string
): { doc: jsPDF; filename: string } {
  const baseSlug = dataset.filename.replace(/\.[^.]+$/, '').replace(/[^a-zA-Z0-9_-]+/g, '_');
  const rawName = customFilename || `${baseSlug}_data_quality_report.pdf`;
  const filename = rawName.endsWith('.pdf') ? rawName : `${rawName}.pdf`;

  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 36;
  const maxWidth = pageWidth - margin * 2;
  let y = 0;

  doc.setFillColor(52, 59, 39);
  doc.rect(0, 0, pageWidth, 74, 'F');
  doc.setFillColor(165, 138, 90);
  doc.rect(0, 74, pageWidth, 3, 'F');
  doc.setTextColor(248, 244, 233);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.text('Customer360 AI - Dataset Quality Audit Report', margin, 32);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.8);
  doc.text(
    pdfSafeText(
      `${dataset.filename} | Health Score: ${diagnostic.overallHealthScore}/100 (${diagnostic.healthGrade}) | Generated: ${diagnostic.generatedAt}`
    ),
    margin,
    52
  );

  y = 100;
  const ensureSpace = (needed: number) => {
    if (y + needed > pageHeight - 44) {
      doc.addPage();
      y = 44;
    }
  };

  const addBlock = (title: string, items: string[]) => {
    ensureSpace(44);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(52, 59, 39);
    doc.text(pdfSafeText(title), margin, y);
    y += 14;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(52, 49, 38);
    for (const item of items) {
      const lines = doc.splitTextToSize(pdfSafeText(`- ${item}`), maxWidth - 8) as string[];
      for (const l of lines) {
        ensureSpace(13);
        doc.text(l, margin + 6, y);
        y += 12.5;
      }
    }
    y += 10;
  };

  const h = diagnostic.sectionAHealth;
  addBlock('1. Row Cleaning & Integrity Summary', [
    `Total Source Rows: ${h.sourceRows.toLocaleString()}`,
    `Cleaned Retained Rows: ${h.cleanRows.toLocaleString()} (${h.retentionPct}%)`,
    `Missing CustomerID Rows Dropped: ${h.missingCustomerRows.toLocaleString()}`,
    `Missing InvoiceNo Rows Dropped: ${h.missingInvoiceRows.toLocaleString()}`,
    `Invalid Date Rows Dropped: ${h.invalidDateRows.toLocaleString()}`,
    `Invalid Numeric / Zero Qty / Negative Price Lines Dropped: ${(h.invalidNumericRows + h.zeroQtyOrBadPriceRows).toLocaleString()}`,
    `Exact Duplicate Lines Removed: ${h.duplicatesRemoved.toLocaleString()}`,
    `Returns / Cancelled Invoices Handled Safely: ${h.returnRows.toLocaleString()} returns, ${h.cancelledInvoiceRows.toLocaleString()} C-invoices`,
  ]);

  addBlock('2. Column Mapping & Currency Provenance', [
    `Date Span: ${h.dateMin} to ${h.dateMax} (${h.spanDays} days across ${h.columnCount} source columns)`,
    `Mapped Required Fields (${h.mappedRequiredFields.length}): ${h.mappedRequiredFields.join(', ') || 'None'}`,
    `Missing Required Fields (${h.missingRequiredFields.length}): ${h.missingRequiredFields.join(', ') || 'None'}`,
    `Mapped Optional Fields (${h.mappedOptionalFields.length}): ${h.mappedOptionalFields.join(', ') || 'None'}`,
    `Unmapped Optional Fields (${h.unmappedOptionalFields.length}): ${h.unmappedOptionalFields.join(', ') || 'None'}`,
    `Active Currency: ${dataset.currencyCode ?? 'Unset'} (${dataset.currencyStatus})`,
  ]);

  addBlock(
    '3. Tukey IQR (1.5x) Statistical Outlier Audit',
    h.outliers.map(
      (o) =>
        `${o.metric}: Lower Fence ${o.lowerFence.toLocaleString('en-IN')}, Upper Fence ${o.upperFence.toLocaleString('en-IN')}, Outliers ${o.outlierCount.toLocaleString()}, Max ${o.maxObserved.toLocaleString('en-IN')} - ${o.note}`
    )
  );

  if (h.warnings.length > 0) {
    addBlock('4. Automated Cleaning Warnings', h.warnings);
  }

  addOliveFooterAllPages(doc, `Customer360 AI - Data Quality Audit (${dataset.filename})`, margin);
  return { doc, filename };
}

export function generateDataQualityPdfBytes(
  dataset: DatasetRecord,
  diagnostic: DatasetDiagnosticReport,
  customFilename?: string
): Uint8Array {
  const { doc } = buildDataQualityPdfDoc(dataset, diagnostic, customFilename);
  return new Uint8Array(doc.output('arraybuffer'));
}

export function exportDataQualityPdf(
  dataset: DatasetRecord,
  diagnostic: DatasetDiagnosticReport,
  customFilename?: string
): { filename: string; byteLength: number } {
  const { doc, filename } = buildDataQualityPdfDoc(dataset, diagnostic, customFilename);
  const bytes = new Uint8Array(doc.output('arraybuffer'));
  doc.save(filename);
  return { filename, byteLength: bytes.byteLength };
}

