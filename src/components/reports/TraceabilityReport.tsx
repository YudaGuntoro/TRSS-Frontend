"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import DataTable, { type DataTableColumn } from "@/components/common/DataTable";
import { useTraceabilityReport } from "@/hooks/useTraceabilityReport";
import TraceabilityReportService, {
  getTraceabilityBulkDetailExcelFilename,
  getTraceabilityDetailExcelFilename,
  getTraceabilityReportExcelFilename,
  isTraceabilityReportUnavailable,
  normalizeTraceabilityReportFilters,
  type TraceabilityReportRow,
} from "@/services/TraceabilityReportService";
import { formatShortDateTime } from "@/utils/formatDateTime";
import DatePicker from "@/components/form/date-picker";
import { ResetActionIcon } from "@/components/ui/icons/ActionIcons";
import { ExcelFileIcon } from "./ExportFileIcons";

const outlineButtonClassName = "inline-flex h-10 items-center justify-center gap-2 rounded-lg border border-gray-300 px-4 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-white/5";
const unavailableMessage = "Traceability report data is not available yet. Please try again later.";

const triggerFileDownload = (file: Blob, filename: string) => {
  const url = URL.createObjectURL(file);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  globalThis.setTimeout(() => URL.revokeObjectURL(url), 60_000);
};

export default function TraceabilityReport() {
  const report = useTraceabilityReport();
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [datePickerKey, setDatePickerKey] = useState(0);
  const [validationError, setValidationError] = useState("");
  const [exportError, setExportError] = useState("");
  const [exporting, setExporting] = useState(false);
  const [bulkExporting, setBulkExporting] = useState(false);
  const [selectedRows, setSelectedRows] = useState<Map<number, string>>(() => new Map());
  const exportController = useRef<AbortController | null>(null);
  const bulkExportController = useRef<AbortController | null>(null);
  const selectAllCheckboxRef = useRef<HTMLInputElement | null>(null);
  useEffect(() => () => {
    exportController.current?.abort();
    bulkExportController.current?.abort();
  }, []);
  const [exportingIds, setExportingIds] = useState<Set<number>>(() => new Set());
  const [rowErrors, setRowErrors] = useState<Record<number, string>>({});
  const exportControllers = useRef<Map<number, AbortController>>(new Map());
  useEffect(() => () => {
    exportControllers.current.forEach((controller) => controller.abort());
    exportControllers.current.clear();
  }, []);
  const onStartDateChange = useCallback((_: Date[], value: string) => { setStartDate(value); setValidationError(""); }, []);
  const onEndDateChange = useCallback((_: Date[], value: string) => { setEndDate(value); setValidationError(""); }, []);

  const search = (event: FormEvent) => {
    event.preventDefault();
    try {
      const filters = normalizeTraceabilityReportFilters({ startDate, endDate });
      setValidationError("");
      setExportError("");
      setRowErrors({});
      setSelectedRows(new Map());
      report.search(filters);
    } catch (error) {
      setValidationError(error instanceof Error ? error.message : "Please check the dates.");
    }
  };

  const reset = () => {
    setStartDate("");
    setEndDate("");
    setDatePickerKey((current) => current + 1);
    setValidationError("");
    setExportError("");
    setRowErrors({});
    setSelectedRows(new Map());
    report.reset();
  };

  const exportReport = async () => {
    if (exportController.current || report.isLoading || report.error || report.unavailable || report.pagination.total === 0) return;
    const controller = new AbortController();
    exportController.current = controller;
    setExporting(true);
    setExportError("");
    try {
      const file = await TraceabilityReportService.exportReport(report.query.filters, { signal: controller.signal });
      if (controller.signal.aborted) return;
      triggerFileDownload(file, getTraceabilityReportExcelFilename());
    } catch (error) {
      if (!controller.signal.aborted) setExportError(isTraceabilityReportUnavailable(error)
        ? "Report export is not available yet. Please try again later."
        : error instanceof Error ? error.message : "Failed to export report.");
    } finally {
      exportController.current = null;
      if (!controller.signal.aborted) setExporting(false);
    }
  };

  const exportsDisabled = report.isLoading || Boolean(report.error) || report.unavailable || report.pagination.total === 0 || exporting;

  const exportExcel = async (row: TraceabilityReportRow) => {
    if (!row.serialNumberClinching || row.serialNumberClinching === "-" || exportControllers.current.has(row.id)) return;
    const controller = new AbortController();
    exportControllers.current.set(row.id, controller);
    setExportingIds((current) => new Set(current).add(row.id));
    setRowErrors((current) => ({ ...current, [row.id]: "" }));
    try {
      const file = await TraceabilityReportService.exportDetailExcel(row.serialNumberClinching, { signal: controller.signal });
      if (controller.signal.aborted) return;
      triggerFileDownload(file, getTraceabilityDetailExcelFilename(row.serialNumberClinching));
    } catch (error) {
      if (!controller.signal.aborted) setRowErrors((current) => ({
        ...current,
        [row.id]: error instanceof Error ? error.message : "Failed to export detail Excel.",
      }));
    } finally {
      exportControllers.current.delete(row.id);
      if (!controller.signal.aborted) setExportingIds((current) => {
        const next = new Set(current);
        next.delete(row.id);
        return next;
      });
    }
  };

  const selectableRows = report.data.filter(
    (row) => Boolean(row.serialNumberClinching && row.serialNumberClinching !== "-")
  );
  const allPageSelected =
    selectableRows.length > 0 && selectableRows.every((row) => selectedRows.has(row.id));
  const somePageSelected =
    selectableRows.some((row) => selectedRows.has(row.id)) && !allPageSelected;
  const selectedSerialNumbers = Array.from(new Set(selectedRows.values()));

  useEffect(() => {
    if (selectAllCheckboxRef.current) {
      selectAllCheckboxRef.current.indeterminate = somePageSelected;
    }
  }, [somePageSelected]);

  const toggleSelectAllOnPage = () => {
    setSelectedRows((current) => {
      const next = new Map(current);
      if (allPageSelected) {
        selectableRows.forEach((row) => next.delete(row.id));
      } else {
        selectableRows.forEach((row) => next.set(row.id, row.serialNumberClinching));
      }
      return next;
    });
  };

  const toggleSelectRow = (row: TraceabilityReportRow) => {
    if (!row.serialNumberClinching || row.serialNumberClinching === "-") return;
    setSelectedRows((current) => {
      const next = new Map(current);
      if (next.has(row.id)) {
        next.delete(row.id);
      } else {
        next.set(row.id, row.serialNumberClinching);
      }
      return next;
    });
  };

  const exportBulkDetailExcel = async () => {
    if (bulkExportController.current || selectedSerialNumbers.length === 0) return;
    const controller = new AbortController();
    bulkExportController.current = controller;
    setBulkExporting(true);
    setExportError("");
    try {
      const file = await TraceabilityReportService.exportBulkDetailExcel(selectedSerialNumbers, {
        signal: controller.signal,
      });
      if (controller.signal.aborted) return;
      triggerFileDownload(file, getTraceabilityBulkDetailExcelFilename());
    } catch (error) {
      if (!controller.signal.aborted) setExportError(
        error instanceof Error ? error.message : "Failed to export bulk detail Excel."
      );
    } finally {
      bulkExportController.current = null;
      if (!controller.signal.aborted) setBulkExporting(false);
    }
  };

  const columns: DataTableColumn<TraceabilityReportRow>[] = [
    {
      key: "select",
      align: "center",
      width: "48px",
      header: (
        <input
          ref={selectAllCheckboxRef}
          type="checkbox"
          aria-label="Select all rows on this page"
          checked={allPageSelected}
          disabled={selectableRows.length === 0 || report.isLoading || bulkExporting}
          onChange={toggleSelectAllOnPage}
          className="size-4 cursor-pointer rounded border-white/70 bg-white accent-brand-500 disabled:cursor-not-allowed disabled:opacity-50"
        />
      ),
      render: (_, row) => {
        const disabled = !row.serialNumberClinching || row.serialNumberClinching === "-" || bulkExporting;
        return (
          <input
            type="checkbox"
            aria-label={`Select row ${row.serialNumberClinching || row.id}`}
            checked={selectedRows.has(row.id)}
            disabled={disabled}
            onChange={() => toggleSelectRow(row)}
            className="size-4 cursor-pointer rounded border-gray-300 accent-brand-500 disabled:cursor-not-allowed disabled:opacity-40 dark:border-gray-600"
          />
        );
      },
    },
    { key: "createdAt", header: "Date", render: (_, row) => formatShortDateTime(row.createdAt) },
    { key: "serialNumberClinching", header: "Serial Clinching", render: (_, row) => row.serialNumberClinching && row.serialNumberClinching !== "-"
      ? <Link href={`/traceability-log/${encodeURIComponent(row.serialNumberClinching)}`} className="font-mono font-medium text-brand-600 hover:underline dark:text-brand-400">{row.serialNumberClinching}</Link>
      : "-" },
    { key: "serialNumberMfan", header: "Serial M-Fan", render: (_, row) => <span className="font-mono">{row.serialNumberMfan || "-"}</span> },
    { key: "clinchingIssues", header: "Clinching Issues", render: (_, row) => row.clinchingIssues?.join(", ") || "-" },
    { key: "mfanIssues", header: "M-Fan Issues", render: (_, row) => row.mfanIssues?.join(", ") || "-" },
    { key: "status", header: "Status", render: (_, row) => <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-medium ${row.status === "OK"
      ? "bg-success-50 text-success-700 dark:bg-success-500/15 dark:text-success-400"
      : "bg-error-50 text-error-700 dark:bg-error-500/15 dark:text-error-400"}`}>{row.status}</span> },
    { key: "action", header: "Action", align: "center", render: (_, row) => <div className="flex min-w-32 flex-col items-center">
      <button type="button" onClick={() => exportExcel(row)}
        aria-label={`Export Excel for ${row.serialNumberClinching || "missing Clinching serial"}`}
        disabled={!row.serialNumberClinching || row.serialNumberClinching === "-" || exportingIds.has(row.id)}
        className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-[#217346]/35 bg-[#217346]/5 px-3 text-xs font-semibold text-[#185C37] hover:border-[#217346]/60 hover:bg-[#217346]/10 disabled:cursor-not-allowed disabled:opacity-50 dark:border-green-400/35 dark:bg-green-400/10 dark:text-green-300 dark:hover:bg-green-400/15">
        <ExcelFileIcon />{exportingIds.has(row.id) ? "Exporting..." : "Export Excel"}
      </button>
      {rowErrors[row.id] && <p role="alert" className="mt-1 max-w-52 text-center text-xs text-error-500">{rowErrors[row.id]}</p>}
    </div> },
  ];

  const filters = report.query.filters;
  const period = filters.startDate
    ? filters.startDate === filters.endDate ? filters.startDate : `${filters.startDate} to ${filters.endDate}`
    : filters.endDate ? `Through ${filters.endDate}` : "All dates";

  return (
    <div>
      <section className="mx-4 mb-4 rounded-xl border border-gray-200 bg-white p-5 dark:border-white/5 dark:bg-white/[0.03]">
        <h3 className="text-base font-semibold text-gray-800 dark:text-white/90">Traceability Report</h3>
        <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">Finished goods with linked Clinching and M-Fan serial numbers.</p>
        <form onSubmit={search} className="mt-5" aria-label="Traceability report filters">
          <fieldset disabled={exporting} className="grid min-w-0 grid-cols-1 items-end gap-4 sm:grid-cols-[repeat(2,minmax(0,260px))] lg:grid-cols-[repeat(2,minmax(0,260px))_auto]">
            <DatePicker id="traceability-report-start-date" key={`traceability-report-start-date-${datePickerKey}`}
              label="Start Date" placeholder="Select start date" className="h-10 px-3 py-2 pr-10"
              defaultDate={startDate || undefined} onChange={onStartDateChange} />
            <DatePicker id="traceability-report-end-date" key={`traceability-report-end-date-${datePickerKey}`}
              label="End Date" placeholder="Select end date" className="h-10 px-3 py-2 pr-10"
              defaultDate={endDate || undefined} onChange={onEndDateChange} />
            <div className="flex flex-wrap gap-3 sm:col-span-2 lg:col-span-1">
              <button type="submit" className="h-10 rounded-lg bg-brand-500 px-5 text-sm font-medium text-white hover:bg-brand-600 disabled:cursor-not-allowed disabled:opacity-50">Filter</button>
              <button type="button" disabled={exportsDisabled} onClick={exportReport}
                className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-[#217346] px-4 text-sm font-semibold text-white shadow-theme-xs transition-colors hover:bg-[#185C37] disabled:cursor-not-allowed disabled:opacity-50">
                <ExcelFileIcon />{exporting ? "Exporting..." : "Export Excel"}
              </button>
              <button type="button" onClick={reset} className={outlineButtonClassName}><ResetActionIcon className="size-[18px] shrink-0" />Reset Filter</button>
            </div>
          </fieldset>
          <p id="traceability-report-date-help" className="mt-3 text-xs text-gray-500 dark:text-gray-400">Start Date only: records on that day. End Date only: all records through that day.</p>
          {validationError && <p role="alert" className="mt-3 text-sm text-error-500">{validationError}</p>}
        </form>
      </section>

      {exportError && <p role="alert" className="mx-4 mb-3 text-sm text-error-500">{exportError}</p>}
      <div className="mx-4 mb-3 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-gray-500 dark:text-gray-400"><span className="font-medium">Applied period:</span> {period}</p>
      </div>
      {(report.unavailable || report.error) && (
        <div role={report.error ? "alert" : "status"} className="mx-4 mb-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-gray-200 bg-white p-4 text-sm text-gray-700 dark:border-gray-700 dark:bg-white/[0.03] dark:text-gray-300">
          <span>{report.unavailable ? unavailableMessage : report.error}</span>
          <button type="button" disabled={exporting} onClick={report.retry} className={outlineButtonClassName}>Retry</button>
        </div>
      )}
      <div aria-busy={report.isLoading}>
        <DataTable columns={columns} data={report.data} rowKey="id" title="Finished Goods"
          actions={
            selectedSerialNumbers.length > 0 ? (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={bulkExporting}
                  onClick={exportBulkDetailExcel}
                  className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-[#217346] px-4 text-sm font-semibold text-white shadow-theme-xs transition-colors hover:bg-[#185C37] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <ExcelFileIcon />
                  {bulkExporting
                    ? "Exporting Detail..."
                    : `Export Excel Detail (${selectedSerialNumbers.length})`}
                </button>
                <button
                  type="button"
                  disabled={bulkExporting}
                  onClick={() => setSelectedRows(new Map())}
                  className={outlineButtonClassName}
                >
                  Clear
                </button>
              </div>
            ) : undefined
          }
          isLoading={report.isLoading} error={report.error}
          emptyMessage={report.unavailable ? unavailableMessage : "No finished goods match the applied dates."}
          pagination={report.pagination} onPageChange={report.setPage} onLimitChange={report.setLimit}
          minWidth="1200px" />
      </div>
    </div>
  );
}
