import React, { useMemo, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  DatabaseBackup,
  Download,
  FileSpreadsheet,
  Loader2,
  Printer,
  Upload,
} from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import {
  buildProductTree,
  flattenTreeWithMeta,
  formatDateTimeAr,
  formatNumber,
  formatPrice,
} from '../shared/treeUtils.ts';
import { OPERATION_LABELS, type AppSettings, type InventoryLog, type Product } from '../shared/types.ts';
import { StockStatusText } from '../components/StockBadge.tsx';

type ReportTab = 'inventory' | 'out_of_stock' | 'low_stock';

interface ParsedImportRow {
  code?: string;
  name: string;
  category?: string;
  salePrice?: number;
  purchasePrice?: number;
  baseStock?: number;
  notes?: string;
  branchPath?: string;
  branchQuantity?: number;
}

export const ReportsPage: React.FC<{
  products: Product[];
  logs: InventoryLog[];
  settings: AppSettings;
  isAdmin: boolean;
  onNotify: (type: 'success' | 'error', text: string) => void;
  onDataImported: () => void;
}> = ({ products, logs, settings, isAdmin, onNotify, onDataImported }) => {
  const [tab, setTab] = useState<ReportTab>('inventory');
  const [busy, setBusy] = useState(false);
  const [importPreview, setImportPreview] = useState<ParsedImportRow[] | null>(null);
  const excelInputRef = useRef<HTMLInputElement | null>(null);
  const backupInputRef = useRef<HTMLInputElement | null>(null);

  const reportRows = useMemo(() => {
    const items: Array<{
      id: string;
      productName: string;
      code: string;
      category: string;
      branchPath: string;
      quantity: number;
      threshold: number;
      salePrice: number;
      purchasePrice: number;
    }> = [];

    for (const p of products) {
      if (p.nodes.length === 0) {
        items.push({
          id: p.id,
          productName: p.name,
          code: p.code,
          category: p.category,
          branchPath: 'مخزون مباشر',
          quantity: p.totalStock,
          threshold: p.effectiveThreshold,
          salePrice: p.salePrice,
          purchasePrice: p.purchasePrice,
        });
      } else {
        const tree = buildProductTree(p.nodes);
        const leaves = flattenTreeWithMeta(tree).filter((n) => n.isLeaf);
        for (const leaf of leaves) {
          items.push({
            id: leaf.id,
            productName: p.name,
            code: p.code,
            category: p.category,
            branchPath: leaf.pathLabel,
            quantity: leaf.quantity,
            threshold: p.effectiveThreshold,
            salePrice: p.salePrice,
            purchasePrice: p.purchasePrice,
          });
        }
      }
    }

    if (tab === 'out_of_stock') return items.filter((r) => r.quantity <= 0);
    if (tab === 'low_stock') return items.filter((r) => r.quantity > 0 && r.quantity <= r.threshold);
    return items;
  }, [products, tab]);

  const handleExportExcel = () => {
    try {
      const wb = XLSX.utils.book_new();

      const productSheetData = products.map((p) => ({
        'رقم المنتج': p.code,
        'اسم المنتج': p.name,
        'التصنيف': p.category,
        'سعر البيع': p.salePrice,
        'سعر الشراء': p.purchasePrice,
        'إجمالي المخزون': p.totalStock,
        'الحالة':
          p.stockStatus === 'out_of_stock'
            ? 'نفد'
            : p.stockStatus === 'low_stock'
              ? 'منخفض'
              : 'متوفر',
        'عدد الفروع النهائية': p.leafCount,
        'المواصفات': p.specs.map((s) => `${s.key}: ${s.value}`).join(' | '),
        'ملاحظات': p.notes,
      }));
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(productSheetData), 'المنتجات');

      const branchesData: Array<Record<string, unknown>> = [];
      for (const p of products) {
        if (p.nodes.length === 0) {
          branchesData.push({
            'رقم المنتج': p.code,
            'اسم المنتج': p.name,
            'التصنيف': p.category,
            'مسار الفرع': '',
            'الكمية': p.totalStock,
            'سعر البيع': p.salePrice,
            'سعر الشراء': p.purchasePrice,
            'ملاحظات': p.notes,
          });
        } else {
          const leaves = flattenTreeWithMeta(buildProductTree(p.nodes)).filter((n) => n.isLeaf);
          for (const leaf of leaves) {
            branchesData.push({
              'رقم المنتج': p.code,
              'اسم المنتج': p.name,
              'التصنيف': p.category,
              'مسار الفرع': leaf.pathLabel,
              'الكمية': leaf.quantity,
              'سعر البيع': p.salePrice,
              'سعر الشراء': p.purchasePrice,
              'مواصفات الفرع': leaf.specs.map((s) => `${s.key}: ${s.value}`).join(' | '),
              'ملاحظات': leaf.notes,
            });
          }
        }
      }
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(branchesData), 'جرد الفروع');

      if (logs.length > 0) {
        const logSheet = logs.map((l) => ({
          'المنتج': l.productName,
          'رقم المنتج': l.productCode,
          'الفرع': l.branchPath,
          'نوع العملية': OPERATION_LABELS[l.operationType] || l.operationType,
          'قبل': l.quantityBefore ?? '',
          'بعد': l.quantityAfter ?? '',
          'الموظف': l.employeeName,
          'التاريخ': formatDateTimeAr(l.createdAt),
          'ملاحظات': l.note,
        }));
        XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(logSheet), 'سجل الحركة');
      }

      const fileDate = new Date().toISOString().slice(0, 10);
      XLSX.writeFile(wb, `makhzani-report-${fileDate}.xlsx`);
      onNotify('success', 'تم تصدير ملف Excel بنجاح.');
    } catch {
      onNotify('error', 'تعذر إنشاء ملف Excel.');
    }
  };

  const handleExcelFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf, { type: 'array' });
      const sheetName = wb.SheetNames[0];
      if (!sheetName) throw new Error('الملف لا يحتوي على أوراق عمل.');
      const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(wb.Sheets[sheetName]);
      const parsed: ParsedImportRow[] = [];

      for (const r of rawRows) {
        const getStr = (...keys: string[]) => {
          for (const k of keys) {
            if (r[k] !== undefined && r[k] !== null && String(r[k]).trim() !== '') {
              return String(r[k]).trim();
            }
          }
          return '';
        };
        const getNum = (...keys: string[]) => {
          const val = getStr(...keys);
          const num = Number(val);
          return Number.isFinite(num) && num >= 0 ? num : 0;
        };

        const name = getStr('اسم المنتج', 'name', 'Name', 'product', 'المنتج');
        if (!name) continue;
        const branchPath = getStr('مسار الفرع', 'الفرع', 'branch', 'branchPath');
        parsed.push({
          code: getStr('رقم المنتج', 'code', 'Code') || undefined,
          name,
          category: getStr('التصنيف', 'category', 'Category') || undefined,
          salePrice: getNum('سعر البيع', 'salePrice', 'price'),
          purchasePrice: getNum('سعر الشراء', 'purchasePrice', 'cost'),
          baseStock: Math.floor(getNum('إجمالي المخزون', 'الكمية', 'quantity', 'stock')),
          notes: getStr('ملاحظات', 'notes') || undefined,
          branchPath: branchPath || undefined,
          branchQuantity: branchPath
            ? Math.floor(getNum('الكمية', 'كمية الفرع', 'quantity', 'branchQuantity'))
            : undefined,
        });
      }

      if (parsed.length === 0) {
        onNotify('error', 'لم يتم العثور على صفوف صالحة تحتوي على عمود «اسم المنتج».');
        return;
      }
      setImportPreview(parsed);
    } catch {
      onNotify('error', 'تعذر قراءة ملف Excel، تأكد من صلاحية الملف.');
    }
  };

  const confirmImport = async () => {
    if (!importPreview || importPreview.length === 0) return;
    setBusy(true);
    try {
      const res = await authFetch('/api/import/excel', {
        method: 'POST',
        body: JSON.stringify({ rows: importPreview }),
      });
      const data = (await res.json()) as {
        importedProducts?: number;
        importedBranches?: number;
        error?: string;
      };
      if (!res.ok) throw new Error(data.error || 'تعذر الاستيراد.');
      setImportPreview(null);
      onNotify(
        'success',
        `تم استيراد ${data.importedProducts ?? 0} منتج و ${data.importedBranches ?? 0} فرع.`
      );
      onDataImported();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'تعذر استيراد البيانات.');
    } finally {
      setBusy(false);
    }
  };

  const handleBackupExport = async () => {
    setBusy(true);
    try {
      const res = await authFetch('/api/backup/export');
      if (!res.ok) throw new Error('تعذر تصدير النسخة الاحتياطية.');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `makhzani-backup-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      onNotify('success', 'تم تنزيل النسخة الاحتياطية بنجاح.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'حدث خطأ أثناء النسخ الاحتياطي.');
    } finally {
      setBusy(false);
    }
  };

  const handleBackupRestoreFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBusy(true);
    try {
      const text = await file.text();
      const json = JSON.parse(text) as Record<string, unknown>;
      const res = await authFetch('/api/backup/restore', {
        method: 'POST',
        body: JSON.stringify(json),
      });
      const data = (await res.json()) as {
        restoredProducts?: number;
        restoredNodes?: number;
        error?: string;
      };
      if (!res.ok) throw new Error(data.error || 'تعذر استعادة النسخة الاحتياطية.');
      onNotify(
        'success',
        `تمت استعادة ${data.restoredProducts ?? 0} منتج و ${data.restoredNodes ?? 0} فرع.`
      );
      onDataImported();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'ملف النسخة الاحتياطية غير صالح.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      {/* Actions Toolbar */}
      <div className="rounded-3xl bg-white p-5 shadow-sm no-print">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-display text-xl font-bold text-[#14213D]">التقارير والنسخ الاحتياطي</h1>
            <p className="mt-1 text-xs text-[#14213D]/60">
              جرد شامل، تقارير النواقص، تصدير واستيراد Excel، ونسخ احتياطي JSON.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleExportExcel}
              className="flex min-h-[44px] items-center gap-2 rounded-xl bg-[#15803D] px-4 text-sm font-semibold text-white hover:bg-[#166534] cursor-pointer whitespace-nowrap"
            >
              <FileSpreadsheet className="h-4 w-4" />
              <span>تصدير Excel</span>
            </button>

            <button
              type="button"
              onClick={() => window.print()}
              className="flex min-h-[44px] items-center gap-2 rounded-xl bg-[#14213D] px-4 text-sm font-semibold text-white hover:bg-[#1E2F54] cursor-pointer whitespace-nowrap"
            >
              <Printer className="h-4 w-4" />
              <span>طباعة التقرير</span>
            </button>

            <button
              type="button"
              disabled={busy}
              onClick={handleBackupExport}
              className="flex min-h-[44px] items-center gap-2 rounded-xl bg-[#F6F3EE] px-4 text-sm font-semibold text-[#14213D] hover:bg-[#EFEAE2] cursor-pointer whitespace-nowrap"
            >
              <DatabaseBackup className="h-4 w-4" />
              <span>نسخة احتياطية</span>
            </button>

            {isAdmin && (
              <>
                <input
                  ref={excelInputRef}
                  type="file"
                  accept=".xlsx,.xls,.csv"
                  onChange={handleExcelFileSelected}
                  className="hidden"
                />
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => excelInputRef.current?.click()}
                  className="flex min-h-[44px] items-center gap-2 rounded-xl bg-[#F3EEFF] px-4 text-sm font-semibold text-[#6D28D9] hover:bg-[#E7DCFF] cursor-pointer whitespace-nowrap"
                >
                  <Upload className="h-4 w-4" />
                  <span>استيراد Excel</span>
                </button>

                <input
                  ref={backupInputRef}
                  type="file"
                  accept=".json"
                  onChange={handleBackupRestoreFile}
                  className="hidden"
                />
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => backupInputRef.current?.click()}
                  className="flex min-h-[44px] items-center gap-2 rounded-xl border border-[#14213D]/15 bg-white px-4 text-sm font-semibold text-[#14213D] hover:bg-[#F6F3EE] cursor-pointer whitespace-nowrap"
                >
                  <Download className="h-4 w-4" />
                  <span>استعادة نسخة</span>
                </button>
              </>
            )}
          </div>
        </div>

        {/* Report Tabs */}
        <div className="mt-5 flex flex-wrap items-center gap-1 rounded-xl bg-[#F6F3EE] p-1 w-fit">
          {[
            { id: 'inventory', label: 'جرد المخزون' },
            { id: 'out_of_stock', label: 'البضائع النافدة' },
            { id: 'low_stock', label: 'البضائع قليلة المخزون' },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id as ReportTab)}
              className={`min-h-[38px] rounded-lg px-4 text-xs font-semibold transition cursor-pointer whitespace-nowrap ${
                tab === item.id ? 'bg-[#14213D] text-white' : 'text-[#14213D]/70 hover:text-[#14213D]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {/* Excel Import Preview Modal */}
      {importPreview && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-sm no-print">
          <div className="flex max-h-[85vh] w-full max-w-2xl flex-col rounded-3xl bg-white p-6 shadow-xl">
            <h2 className="font-display text-xl font-bold text-[#14213D]">
              معاينة استيراد Excel ({importPreview.length} صف)
            </h2>
            <p className="mt-1 text-xs text-[#14213D]/60">
              راجع البيانات التالية قبل إضافتها إلى قاعدة البيانات.
            </p>
            <div className="mt-4 flex-1 overflow-auto rounded-2xl border border-[#14213D]/10">
              <table className="w-full text-right text-xs">
                <thead className="bg-[#FAF8F5] text-[#14213D]/70">
                  <tr>
                    <th className="px-3 py-2">الاسم</th>
                    <th className="px-3 py-2">الرقم</th>
                    <th className="px-3 py-2">التصنيف</th>
                    <th className="px-3 py-2">الفرع</th>
                    <th className="px-3 py-2">الكمية</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#14213D]/8">
                  {importPreview.slice(0, 20).map((row, idx) => (
                    <tr key={idx}>
                      <td className="px-3 py-2 font-semibold">{row.name}</td>
                      <td className="px-3 py-2 font-mono">{row.code || 'تلقائي'}</td>
                      <td className="px-3 py-2">{row.category || '—'}</td>
                      <td className="px-3 py-2 text-[#6D28D9]">{row.branchPath || 'مباشر'}</td>
                      <td className="px-3 py-2 font-mono tabular-nums">
                        {row.branchQuantity ?? row.baseStock ?? 0}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="mt-5 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setImportPreview(null)}
                className="min-h-[44px] rounded-xl bg-[#EFEAE2] px-5 text-sm font-semibold text-[#14213D] cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={confirmImport}
                className="flex min-h-[44px] items-center gap-2 rounded-xl bg-[#6D28D9] px-6 text-sm font-semibold text-white hover:bg-[#5B21B6] disabled:opacity-60 cursor-pointer"
              >
                {busy && <Loader2 className="h-4 w-4 animate-spin" />}
                <span>تأكيد الاستيراد</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Printable Report Header */}
      <div className="hidden print-only mb-4 border-b border-gray-300 pb-3">
        <h1 className="font-display text-xl font-bold">
          {settings.storeName || 'مخزني'} —{' '}
          {tab === 'inventory'
            ? 'تقرير جرد المخزون'
            : tab === 'out_of_stock'
              ? 'تقرير البضائع النافدة'
              : 'تقرير البضائع قليلة المخزون'}
        </h1>
        <p className="text-xs text-gray-600">تاريخ الطباعة: {formatDateTimeAr(new Date().toISOString())}</p>
      </div>

      {/* Report Table */}
      <div className="overflow-hidden rounded-3xl bg-white shadow-sm print-card">
        {reportRows.length === 0 ? (
          <div className="p-10 text-center text-sm text-[#14213D]/60">
            لا توجد بنود في هذا التقرير حالياً.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[700px] text-right text-sm">
              <thead className="border-b border-[#14213D]/10 bg-[#FAF8F5] text-xs font-bold text-[#14213D]/70">
                <tr>
                  <th className="px-4 py-3.5">المنتج</th>
                  <th className="px-4 py-3.5">الرقم</th>
                  <th className="px-4 py-3.5">التصنيف</th>
                  <th className="px-4 py-3.5">الفرع</th>
                  <th className="px-4 py-3.5">الكمية / الحالة</th>
                  <th className="px-4 py-3.5">سعر البيع</th>
                  <th className="px-4 py-3.5">قيمة البيع الإجمالية</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#14213D]/8">
                {reportRows.map((row) => (
                  <tr key={row.id} className="hover:bg-[#FAF8F5]">
                    <td className="px-4 py-3 font-semibold text-[#14213D]">{row.productName}</td>
                    <td className="px-4 py-3 font-mono text-xs text-[#14213D]/60">{row.code}</td>
                    <td className="px-4 py-3 text-xs text-[#14213D]/75">{row.category || '—'}</td>
                    <td className="px-4 py-3 text-xs font-medium text-[#6D28D9]">{row.branchPath}</td>
                    <td className="px-4 py-3">
                      <StockStatusText quantity={row.quantity} threshold={row.threshold} />
                    </td>
                    <td className="px-4 py-3 font-mono text-xs tabular-nums">
                      {formatPrice(row.salePrice, settings.currencyLabel)}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs font-bold tabular-nums text-[#14213D]">
                      {formatPrice(row.salePrice * row.quantity, settings.currencyLabel)}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="border-t border-[#14213D]/12 bg-[#FAF8F5] text-xs font-bold">
                <tr>
                  <td colSpan={4} className="px-4 py-3.5 text-[#14213D]">
                    الإجمالي ({reportRows.length} بند)
                  </td>
                  <td className="px-4 py-3.5 font-mono tabular-nums text-[#14213D]">
                    {formatNumber(reportRows.reduce((s, r) => s + r.quantity, 0))}
                  </td>
                  <td className="px-4 py-3.5">—</td>
                  <td className="px-4 py-3.5 font-mono tabular-nums text-[#15803D]">
                    {formatPrice(
                      reportRows.reduce((s, r) => s + r.salePrice * r.quantity, 0),
                      settings.currencyLabel
                    )}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
