import React, { useMemo, useState } from 'react';
import { RefreshCw, RotateCcw, Search } from 'lucide-react';
import { formatDateTimeAr, formatNumber } from '../shared/treeUtils.ts';
import { OPERATION_LABELS, type InventoryLog, type OperationType } from '../shared/types.ts';

export const LogsPage: React.FC<{
  logs: InventoryLog[];
  loading: boolean;
  canResetStock: boolean;
  onRefresh: () => void;
  onRestoreReset: (log: InventoryLog) => void;
}> = ({ logs, loading, canResetStock, onRefresh, onRestoreReset }) => {
  const [search, setSearch] = useState('');
  const [opFilter, setOpFilter] = useState<string>('all');
  const [employeeFilter, setEmployeeFilter] = useState<string>('all');

  const employees = useMemo(() => {
    const set = new Set<string>();
    for (const l of logs) {
      if (l.employeeName) set.add(l.employeeName);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'ar'));
  }, [logs]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return logs.filter((l) => {
      if (opFilter !== 'all' && l.operationType !== opFilter) return false;
      if (employeeFilter !== 'all' && l.employeeName !== employeeFilter) return false;
      if (q) {
        const hay = `${l.productName} ${l.productCode} ${l.branchPath} ${l.employeeName} ${l.note}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [logs, search, opFilter, employeeFilter]);

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <div className="rounded-3xl bg-white p-4 shadow-sm sm:p-5 space-y-3">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute right-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-[#14213D]/40" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="بحث في المنتج أو الفرع أو الموظف أو الملاحظة..."
              className="min-h-[46px] w-full rounded-xl border border-[#14213D]/12 bg-[#F6F3EE] pr-11 pl-4 text-sm text-[#14213D] focus:border-[#6D28D9] focus:bg-white focus:outline-none"
            />
          </div>

          <select
            value={opFilter}
            onChange={(e) => setOpFilter(e.target.value)}
            className="min-h-[46px] rounded-xl border border-[#14213D]/12 bg-white px-4 text-sm text-[#14213D] focus:border-[#6D28D9] focus:outline-none"
          >
            <option value="all">جميع العمليات</option>
            {(Object.keys(OPERATION_LABELS) as OperationType[]).map((key) => (
              <option key={key} value={key}>
                {OPERATION_LABELS[key]}
              </option>
            ))}
          </select>

          <select
            value={employeeFilter}
            onChange={(e) => setEmployeeFilter(e.target.value)}
            className="min-h-[46px] rounded-xl border border-[#14213D]/12 bg-white px-4 text-sm text-[#14213D] focus:border-[#6D28D9] focus:outline-none"
          >
            <option value="all">جميع الموظفين</option>
            {employees.map((emp) => (
              <option key={emp} value={emp}>
                {emp}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={onRefresh}
            disabled={loading}
            className="flex min-h-[46px] items-center justify-center gap-2 rounded-xl bg-[#F6F3EE] px-4 text-sm font-semibold text-[#14213D] hover:bg-[#EFEAE2] cursor-pointer disabled:opacity-60"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            <span>تحديث</span>
          </button>
        </div>
      </div>

      <div className="overflow-hidden rounded-3xl bg-white shadow-sm">
        {filtered.length === 0 ? (
          <div className="p-10 text-center text-sm text-[#14213D]/60">
            لا توجد عمليات مسجلة مطابقة للبحث.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[780px] text-right text-sm">
              <thead className="border-b border-[#14213D]/10 bg-[#FAF8F5] text-xs font-bold text-[#14213D]/70">
                <tr>
                  <th className="px-4 py-3.5">المنتج</th>
                  <th className="px-4 py-3.5">الفرع داخل الشجرة</th>
                  <th className="px-4 py-3.5">نوع العملية</th>
                  <th className="px-4 py-3.5">قبل</th>
                  <th className="px-4 py-3.5">بعد</th>
                  <th className="px-4 py-3.5">الموظف</th>
                  <th className="px-4 py-3.5">التاريخ والوقت</th>
                  <th className="px-4 py-3.5">إجراء</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#14213D]/8">
                {filtered.map((log) => (
                  <tr key={log.id} className="hover:bg-[#FAF8F5]">
                    <td className="px-4 py-3">
                      <p className="font-semibold text-[#14213D]">{log.productName}</p>
                      {log.productCode && (
                        <p className="font-mono text-xs text-[#14213D]/50">{log.productCode}</p>
                      )}
                    </td>
                    <td className="px-4 py-3 text-xs font-medium text-[#6D28D9]">
                      {log.branchPath || '—'}
                    </td>
                    <td className="px-4 py-3 text-xs font-semibold text-[#14213D]">
                      {OPERATION_LABELS[log.operationType] || log.operationType}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs tabular-nums text-[#14213D]/60">
                      {log.quantityBefore !== null ? formatNumber(log.quantityBefore) : '—'}
                    </td>
                    <td
                      className={`px-4 py-3 font-mono text-xs font-bold tabular-nums ${
                        log.quantityAfter === 0
                          ? 'text-[#B91C1C]'
                          : (log.delta ?? 0) > 0
                            ? 'text-[#15803D]'
                            : (log.delta ?? 0) < 0
                              ? 'text-[#B45309]'
                              : 'text-[#14213D]'
                      }`}
                    >
                      {log.quantityAfter !== null ? formatNumber(log.quantityAfter) : '—'}
                    </td>
                    <td className="px-4 py-3 text-xs text-[#14213D]/80">{log.employeeName}</td>
                    <td className="px-4 py-3 text-xs text-[#14213D]/60 tabular-nums whitespace-nowrap">
                      {formatDateTimeAr(log.createdAt)}
                    </td>
                    <td className="px-4 py-3">
                      {log.operationType === 'stock_reset' && log.canRestore && canResetStock ? (
                        <button
                          type="button"
                          onClick={() => onRestoreReset(log)}
                          className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-[#ECFDF5] px-2.5 text-xs font-bold text-[#15803D] hover:bg-[#D1FAE5] cursor-pointer whitespace-nowrap"
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          <span>استعادة الكميات</span>
                        </button>
                      ) : log.operationType === 'stock_reset' && log.restoredAt ? (
                        <span className="text-xs font-semibold text-[#14213D]/45 whitespace-nowrap">
                          تمت الاستعادة
                        </span>
                      ) : (
                        <span className="text-xs text-[#14213D]/30">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
