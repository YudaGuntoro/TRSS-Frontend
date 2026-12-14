"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useAuth } from "@/context/AuthContext";
import { useToast } from "@/context/ToastContext";
import { AlertIcon } from "@/icons";
import { PERMISSIONS } from "@/utils/auth";
import { parseReworkQr } from "@/utils/reworkQr";
import ProcessLogService from "@/services/ProcessLogService";
import StockInReworkService, {
  StockInReworkFinalDisposition,
} from "@/services/StockInReworkService";
import TraceabilityLogService, {
  ReworkNgDetail,
  ReworkUnitIssues,
  TraceabilityLogItem,
  TraceabilityLogIssues,
} from "@/services/TraceabilityLogService";

type IssueRowState = {
  status: boolean | null;
  disposition: StockInReworkFinalDisposition | null;
  note: string;
};

type BlockedScanInfo = {
  serialNumber: string;
  source: string;
  isFinished: boolean;
  status: boolean;
};

const getUnitLabelFromSerial = (serial: string): string => {
  const upper = serial.trim().toUpperCase();
  if (upper.startsWith("PVRA")) return "PVRA";
  if (upper.startsWith("CC")) return "CC";
  if (upper.startsWith("MF")) return "MF";
  return "UNIT";
};

const getIssueKey = (unitSerial: string, issueNumber: string) =>
  `${unitSerial.toUpperCase()}::${issueNumber.toUpperCase()}`;

const formatParamValue = (value: unknown): string => {
  if (value === null || value === undefined || value === "") return "NG";
  if (Array.isArray(value)) return `${value.length} Points`;
  if (typeof value === "boolean") return value ? "OK" : "NG";
  return String(value);
};

const extractNgFromTraceabilityV2 = (
  log: TraceabilityLogItem | null | undefined,
  scannedSerial: string
): ReworkNgDetail[] => {
  if (!log?.sections) return [];

  const results: ReworkNgDetail[] = [];
  const seen = new Set<string>();
  const sectionGroups: Array<{
    key: keyof NonNullable<TraceabilityLogItem["sections"]>;
    unitLabel?: string;
  }> = [
    { key: "clinching", unitLabel: log.serialNumberClinching ? getUnitLabelFromSerial(log.serialNumberClinching) : "PVRA" },
    { key: "heLeak", unitLabel: log.serialNumberClinching ? getUnitLabelFromSerial(log.serialNumberClinching) : "PVRA" },
    { key: "mfan", unitLabel: log.serialNumberMFan ? getUnitLabelFromSerial(log.serialNumberMFan) : "MF" },
    { key: "ecm" },
    { key: "final" },
  ];

  for (const group of sectionGroups) {
    const sections = log.sections[group.key] ?? [];
    for (const section of sections) {
      for (const param of section.parameters ?? []) {
        if (param.status !== false) continue;
        if (param.value === "-" || param.value === null || param.value === undefined) continue;

        const parameterName = param.parameterDesc?.trim() || param.parameter?.trim() || "Unknown";
        const dedupKey = `${group.unitLabel ?? ""}|${section.processCode}|${param.parameter}|${parameterName}`;
        if (seen.has(dedupKey)) continue;
        seen.add(dedupKey);

        results.push({
          unitLabel: group.unitLabel ?? getUnitLabelFromSerial(scannedSerial),
          processCode: section.processCode,
          processName: section.processName,
          parameterCode: param.parameter,
          parameterName,
          value: formatParamValue(param.value),
        });
      }
    }
  }

  return results;
};

const buildUnitsFromResponse = (
  data: TraceabilityLogIssues,
  v2Log: TraceabilityLogItem | null,
  fallbackSerial: string
): ReworkUnitIssues[] => {
  if (data.units && data.units.length > 0) {
    return data.units.map((unit) => ({
      ...unit,
      unitLabel: unit.unitLabel || getUnitLabelFromSerial(unit.serialNumber),
      issues: unit.issues.map((issue) => ({
        ...issue,
        serialNumber: issue.serialNumber || unit.serialNumber,
        unitLabel: issue.unitLabel || unit.unitLabel || getUnitLabelFromSerial(unit.serialNumber),
      })),
    }));
  }

  const hasGroupedIssues = data.issues.some((i) => Boolean(i.serialNumber));
  if (hasGroupedIssues) {
    const grouped = new Map<string, ReworkUnitIssues>();
    for (const issue of data.issues) {
      const sn = issue.serialNumber || data.serialNumber || fallbackSerial;
      const key = sn.toUpperCase();
      if (!grouped.has(key)) {
        grouped.set(key, {
          serialNumber: sn,
          unitLabel: issue.unitLabel || getUnitLabelFromSerial(sn),
          alreadyReworked: false,
          issues: [],
        });
      }
      grouped.get(key)!.issues.push({
        ...issue,
        serialNumber: sn,
        unitLabel: issue.unitLabel || getUnitLabelFromSerial(sn),
      });
    }
    return Array.from(grouped.values());
  }

  if (v2Log) {
    const units: ReworkUnitIssues[] = [];
    const clinchingSn = v2Log.serialNumberClinching?.trim();
    const mfanSn = v2Log.serialNumberMFan?.trim();
    const clinchingSet = new Set(v2Log.issueNumbersClinching.map((i) => i.trim().toUpperCase()));
    const mfanSet = new Set(v2Log.issueNumbersMfan.map((i) => i.trim().toUpperCase()));

    if (clinchingSn && clinchingSet.size > 0) {
      const clinchingIssues = data.issues.filter((i) => clinchingSet.has(i.issueNumber.trim().toUpperCase()));
      if (clinchingIssues.length > 0) {
        units.push({
          serialNumber: clinchingSn,
          unitLabel: getUnitLabelFromSerial(clinchingSn),
          alreadyReworked: false,
          issues: clinchingIssues.map((i) => ({
            ...i,
            serialNumber: clinchingSn,
            unitLabel: getUnitLabelFromSerial(clinchingSn),
          })),
        });
      }
    }

    if (mfanSn && mfanSn.toUpperCase() !== clinchingSn?.toUpperCase() && mfanSet.size > 0) {
      const mfanIssues = data.issues.filter((i) => mfanSet.has(i.issueNumber.trim().toUpperCase()));
      if (mfanIssues.length > 0) {
        units.push({
          serialNumber: mfanSn,
          unitLabel: getUnitLabelFromSerial(mfanSn),
          alreadyReworked: false,
          issues: mfanIssues.map((i) => ({
            ...i,
            serialNumber: mfanSn,
            unitLabel: getUnitLabelFromSerial(mfanSn),
          })),
        });
      }
    }

    if (units.length > 0) return units;
  }

  const targetSerial = data.serialNumber || fallbackSerial;
  const unitLabel = getUnitLabelFromSerial(targetSerial);
  return [
    {
      serialNumber: targetSerial,
      unitLabel,
      alreadyReworked: false,
      issues: data.issues.map((i) => ({
        ...i,
        serialNumber: targetSerial,
        unitLabel,
      })),
    },
  ];
};

function IssueStatusButtons({
  issueNumber,
  status,
  disabled,
  onSelect,
}: {
  issueNumber: string;
  status: boolean | null;
  disabled: boolean;
  onSelect: (nextStatus: boolean) => void;
}) {
  return (
    <div
      role="group"
      aria-label={`Status ${issueNumber}`}
      className="inline-flex shrink-0 items-center gap-1.5"
    >
      {([true, false] as const).map((statusVal) => {
        const isSelected = status === statusVal;
        return (
          <button
            key={String(statusVal)}
            type="button"
            disabled={disabled}
            aria-pressed={isSelected}
            onClick={() => onSelect(statusVal)}
            className={`rounded-lg border px-3 py-1.5 text-xs font-bold transition disabled:opacity-50 ${
              isSelected
                ? statusVal
                  ? "border-success-600 bg-success-600 text-white"
                  : "border-error-600 bg-error-600 text-white"
                : statusVal
                  ? "border-gray-300 bg-white text-gray-600 hover:border-success-400 hover:bg-success-50 hover:text-success-700 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-300"
                  : "border-gray-300 bg-white text-gray-600 hover:border-error-400 hover:bg-error-50 hover:text-error-700 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-300"
            }`}
          >
            {statusVal ? "OK" : "NG"}
          </button>
        );
      })}
    </div>
  );
}

function IssueDispositionButtons({
  issueNumber,
  status,
  disposition,
  disabled,
  onSelect,
}: {
  issueNumber: string;
  status: boolean | null;
  disposition: StockInReworkFinalDisposition | null;
  disabled: boolean;
  onSelect: (nextDisposition: StockInReworkFinalDisposition) => void;
}) {
  const baseClass =
    "rounded-lg border px-2.5 py-1.5 text-[11px] font-bold transition whitespace-nowrap ";

  if (status === null) {
    return (
      <div
        role="group"
        aria-label={`Disposition ${issueNumber}`}
        className="inline-flex shrink-0 items-center gap-1.5"
      >
        <button
          type="button"
          disabled
          className={`${baseClass} cursor-not-allowed border-gray-200 bg-gray-100 text-gray-400 opacity-60 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-500`}
        >
          STOCK IN
        </button>
        <button
          type="button"
          disabled
          className={`${baseClass} cursor-not-allowed border-gray-200 bg-gray-100 text-gray-400 opacity-60 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-500`}
        >
          SCRAP
        </button>
      </div>
    );
  }

  if (status === true) {
    return (
      <div
        role="group"
        aria-label={`Disposition ${issueNumber}`}
        className="inline-flex shrink-0 items-center gap-1.5"
      >
        <button
          type="button"
          disabled={disabled}
          aria-pressed={disposition === "STOCK_IN"}
          onClick={() => onSelect("STOCK_IN")}
          className={`${baseClass} border-brand-500 bg-brand-500 text-white shadow-theme-xs disabled:opacity-50`}
        >
          STOCK IN
        </button>
        <button
          type="button"
          disabled
          className={`${baseClass} cursor-not-allowed border-gray-200 bg-gray-100 text-gray-400 line-through opacity-40 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-500`}
        >
          SCRAP
        </button>
      </div>
    );
  }

  return (
    <div className="inline-flex flex-col items-center gap-1">
      <div
        role="group"
        aria-label={`Disposition ${issueNumber}`}
        className="inline-flex shrink-0 items-center gap-1.5"
      >
        <button
          type="button"
          disabled={disabled}
          aria-pressed={disposition === "STOCK_IN"}
          onClick={() => onSelect("STOCK_IN")}
          className={`${baseClass} disabled:opacity-50 ${
            disposition === "STOCK_IN"
              ? "border-brand-500 bg-brand-500 text-white shadow-theme-xs"
              : "border-gray-300 bg-white text-gray-600 hover:border-brand-400 hover:bg-brand-50 hover:text-brand-700 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-300"
          }`}
        >
          STOCK IN
        </button>
        <button
          type="button"
          disabled={disabled}
          aria-pressed={disposition === "SCRAP"}
          onClick={() => onSelect("SCRAP")}
          className={`${baseClass} disabled:opacity-50 ${
            disposition === "SCRAP"
              ? "border-orange-500 bg-orange-500 text-white shadow-theme-xs"
              : "border-gray-300 bg-white text-gray-600 hover:border-orange-400 hover:bg-orange-50 hover:text-orange-700 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-300"
          }`}
        >
          SCRAP
        </button>
      </div>
      {disposition === "STOCK_IN" && (
        <span className="rounded-full border border-brand-200 bg-brand-50 px-2 py-0.5 text-[10px] font-semibold text-brand-700 dark:border-brand-500/30 dark:bg-brand-500/15 dark:text-brand-300">
          Diperbaiki &rarr; Stock In
        </span>
      )}
    </div>
  );
}

export default function ReworkCreateForm() {
  const { can } = useAuth();
  const toast = useToast();
  const inputRef = useRef<HTMLInputElement>(null);
  const requestRef = useRef<AbortController | null>(null);
  const scanTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const submittingRef = useRef(false);

  const [qr, setQr] = useState("");
  const [scannedSerial, setScannedSerial] = useState("");
  const [units, setUnits] = useState<ReworkUnitIssues[]>([]);
  const [ngDetails, setNgDetails] = useState<ReworkNgDetail[]>([]);
  const [selectedSerials, setSelectedSerials] = useState<string[]>([]);
  const [issueStates, setIssueStates] = useState<Record<string, IssueRowState>>({});
  const [blockedScanInfo, setBlockedScanInfo] = useState<BlockedScanInfo | null>(null);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const canCreate = can(PERMISSIONS.STOCK_IN_REWORK_CREATE);

  useEffect(() => {
    if (!submitting && canCreate) inputRef.current?.focus();
  }, [submitting, canCreate]);

  useEffect(
    () => () => {
      requestRef.current?.abort();
      if (scanTimerRef.current) clearTimeout(scanTimerRef.current);
    },
    []
  );

  const selectedUnits = useMemo(
    () => units.filter((u) => selectedSerials.includes(u.serialNumber)),
    [units, selectedSerials]
  );

  const displayedIssues = useMemo(
    () =>
      selectedUnits.flatMap((unit) =>
        unit.issues.map((issue) => ({
          unitSerial: unit.serialNumber,
          unitLabel: unit.unitLabel,
          issueNumber: issue.issueNumber,
          partNumber: issue.partNumber,
          partName: issue.partName,
          key: getIssueKey(unit.serialNumber, issue.issueNumber),
        }))
      ),
    [selectedUnits]
  );

  const okCount = displayedIssues.filter((item) => issueStates[item.key]?.status === true).length;
  const ngCount = displayedIssues.filter((item) => issueStates[item.key]?.status === false).length;
  const remaining = displayedIssues.length - okCount - ngCount;
  const remainingDisposition = displayedIssues.filter(
    (item) => issueStates[item.key]?.status !== null && !issueStates[item.key]?.disposition
  ).length;
  const stockInCount = displayedIssues.filter(
    (item) => issueStates[item.key]?.disposition === "STOCK_IN"
  ).length;
  const scrapCount = displayedIssues.filter(
    (item) => issueStates[item.key]?.disposition === "SCRAP"
  ).length;

  const unitsWithoutNg = useMemo(
    () =>
      selectedUnits.filter(
        (unit) =>
          !unit.issues.some(
            (issue) => issueStates[getIssueKey(unit.serialNumber, issue.issueNumber)]?.status === false
          )
      ),
    [selectedUnits, issueStates]
  );

  const canSubmit =
    selectedUnits.length > 0 &&
    displayedIssues.length > 0 &&
    remaining === 0 &&
    remainingDisposition === 0 &&
    unitsWithoutNg.length === 0;

  const clearScanResult = () => {
    setScannedSerial("");
    setUnits([]);
    setNgDetails([]);
    setSelectedSerials([]);
    setIssueStates({});
    setBlockedScanInfo(null);
  };

  const loadIssues = async (value: string) => {
    if (submittingRef.current || !canCreate) return;
    if (scanTimerRef.current) clearTimeout(scanTimerRef.current);
    requestRef.current?.abort();
    const controller = new AbortController();
    requestRef.current = controller;

    clearScanResult();
    setLoading(false);

    try {
      const code = scannedSerial && value.trim() === scannedSerial ? scannedSerial : parseReworkQr(value);
      setLoading(true);

      const [issuesRes, v2Res] = await Promise.allSettled([
        ProcessLogService.getIssuesBySerialNumber(code, { signal: controller.signal }),
        TraceabilityLogService.getTraceabilityLogV2BySerialNumber(code, { signal: controller.signal }),
      ]);

      if (controller.signal.aborted) return;

      if (issuesRes.status === "rejected") {
        throw issuesRes.reason;
      }

      const issueData = issuesRes.value.data;
      const v2Data = v2Res.status === "fulfilled" ? v2Res.value.data : null;

      if (issueData?.isFinished === true && issueData?.status === true) {
        setQr(issueData.serialNumber || code);
        setBlockedScanInfo({
          serialNumber: issueData.serialNumber || code,
          source: issueData.source || "Process / Traceability Log",
          isFinished: true,
          status: true,
        });
        return;
      }

      if (!issueData?.issues.length) {
        throw new Error(
          "Issue number tidak ditemukan. Pastikan serial number sudah selesai proses dan berstatus NG."
        );
      }

      const resolvedUnits = buildUnitsFromResponse(issueData, v2Data, code);

      // Sinkronkan status duplikasi per unit serial number
      const checkedUnits = await Promise.all(
        resolvedUnits.map(async (unit) => {
          if (unit.alreadyReworked) return unit;
          try {
            const existingResponses = await Promise.all(
              (["", "STOCK_IN", "SCRAP"] as const).map((disposition) =>
                StockInReworkService.getStockInReworks(
                  {
                    serialNumberCode: unit.serialNumber,
                    disposition,
                    limit: 100,
                    page: 1,
                  },
                  { signal: controller.signal }
                )
              )
            );
            const existingSet = new Set(
              existingResponses.flatMap((res) =>
                res.data.map((item) => item.issueNumberBefore.trim().toUpperCase())
              )
            );
            const hasDuplicate = unit.issues.some((i) =>
              existingSet.has(i.issueNumber.trim().toUpperCase())
            );
            return { ...unit, alreadyReworked: hasDuplicate };
          } catch (err) {
            if (err instanceof DOMException && err.name === "AbortError") throw err;
            return unit;
          }
        })
      );

      if (controller.signal.aborted) return;

      if (checkedUnits.length > 0 && checkedUnits.every((u) => u.alreadyReworked)) {
        const allDupIssues = checkedUnits
          .flatMap((u) => u.issues.map((i) => i.issueNumber))
          .join(", ");
        throw new Error(
          `Serial number ${issueData.serialNumber || code} dengan issue number (${allDupIssues}) sudah terdaftar di data rework dan tidak dapat di-scan ulang.`
        );
      }

      const resolvedNgDetails =
        issueData.ngDetails && issueData.ngDetails.length > 0
          ? issueData.ngDetails
          : extractNgFromTraceabilityV2(v2Data, issueData.serialNumber || code);

      const initialIssueStates: Record<string, IssueRowState> = {};
      for (const unit of checkedUnits) {
        for (const issue of unit.issues) {
          initialIssueStates[getIssueKey(unit.serialNumber, issue.issueNumber)] = {
            status: null,
            disposition: null,
            note: "",
          };
        }
      }

      setScannedSerial(issueData.serialNumber || code);
      setQr(issueData.serialNumber || code);
      setUnits(checkedUnits);
      setNgDetails(resolvedNgDetails);
      setSelectedSerials([]); // By default tidak terceklis
      setIssueStates(initialIssueStates);
    } catch (scanError) {
      if (!controller.signal.aborted) {
        toast.error({
          title: "Scan gagal",
          message: scanError instanceof Error ? scanError.message : "Gagal mengambil data rework.",
        });
      }
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  };

  const handleScanChange = (value: string) => {
    requestRef.current?.abort();
    if (scanTimerRef.current) clearTimeout(scanTimerRef.current);
    setQr(value);
    clearScanResult();
    setLoading(false);
    if (value.trim()) {
      scanTimerRef.current = setTimeout(() => {
        void loadIssues(value);
      }, 300);
    }
  };

  const resetScan = () => {
    handleScanChange("");
    inputRef.current?.focus();
  };

  const toggleSerialSelection = (serial: string) => {
    setSelectedSerials((current) =>
      current.includes(serial)
        ? current.filter((item) => item !== serial)
        : [...current, serial]
    );
  };

  const updateIssueStatus = (key: string, status: boolean) => {
    setIssueStates((current) => {
      const prev = current[key];
      let nextDisposition: StockInReworkFinalDisposition | null = prev?.disposition ?? null;
      if (status === true) {
        nextDisposition = "STOCK_IN";
      } else if (prev?.status !== false) {
        nextDisposition = null;
      }
      return {
        ...current,
        [key]: {
          ...prev,
          status,
          disposition: nextDisposition,
        },
      };
    });
  };

  const updateIssueDisposition = (key: string, disposition: StockInReworkFinalDisposition) => {
    setIssueStates((current) => {
      const prev = current[key];
      if (!prev || prev.status === null) return current;
      if (prev.status === true && disposition === "SCRAP") return current;
      return {
        ...current,
        [key]: { ...prev, disposition },
      };
    });
  };

  const updateIssueNote = (key: string, note: string) => {
    setIssueStates((current) => ({
      ...current,
      [key]: { ...current[key], note },
    }));
  };

  const handleSubmit = async () => {
    if (submittingRef.current || !canCreate || loading || !canSubmit) return;
    submittingRef.current = true;
    setSubmitting(true);

    const submittedSerials: string[] = [];
    try {
      for (const unit of selectedUnits) {
        await StockInReworkService.createStockInRework({
          serialNumberCode: unit.serialNumber,
          issueNumbers: unit.issues.map((issue) => {
            const state = issueStates[getIssueKey(unit.serialNumber, issue.issueNumber)];
            return {
              issueNumber: issue.issueNumber,
              note: state?.note.trim() || undefined,
              status: state?.status === true,
              disposition: state?.disposition ?? undefined,
            };
          }),
        });
        submittedSerials.push(unit.serialNumber);
      }

      resetScan();
      toast.success({
        title: "Rework tersimpan",
        message: `Data rework untuk ${submittedSerials.join(" & ")} berhasil disimpan.`,
      });
    } catch (submitError) {
      if (submittedSerials.length > 0) {
        setUnits((current) =>
          current.map((u) =>
            submittedSerials.includes(u.serialNumber) ? { ...u, alreadyReworked: true } : u
          )
        );
        setSelectedSerials((current) =>
          current.filter((sn) => !submittedSerials.includes(sn))
        );
      }
      const message = submitError instanceof Error ? submitError.message : "Gagal menyimpan rework.";
      toast.error({ title: "Submit gagal", message });
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
      inputRef.current?.focus();
    }
  };

  const hasScannedNgUnits = units.length > 0;

  return (
    <div className="space-y-5">
      {blockedScanInfo && (
        <div
          role="alert"
          className="rounded-2xl border border-error-300 bg-error-50 p-4 text-error-800 dark:border-error-500/40 dark:bg-error-500/10 dark:text-error-300 sm:p-5"
        >
          <div className="flex items-start gap-3">
            <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-error-100 text-error-600 dark:bg-error-500/20 dark:text-error-400">
              <AlertIcon className="h-5 w-5 fill-current" />
            </div>
            <div className="min-w-0 flex-1 space-y-2.5">
              <div>
                <h3 className="text-sm font-bold text-error-800 dark:text-error-300 sm:text-base">
                  Tidak Dapat Memproses Rework — Produk Berstatus OK &amp; Sudah Selesai
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-error-700 dark:text-error-300/90 sm:text-sm">
                  Serial number <span className="font-mono font-semibold">{blockedScanInfo.serialNumber}</span> ({blockedScanInfo.source}) telah selesai dengan hasil OK. Rework hanya untuk unit yang berstatus NG.
                </p>
              </div>
            </div>
          </div>
        </div>
      )}

      <div className="space-y-5">
        {/* 1. Scan Barcode & NG Terdeteksi */}
        <section className="space-y-4 rounded-2xl border border-gray-200 bg-white p-5 shadow-xs dark:border-gray-800 dark:bg-gray-900">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-100 pb-3 dark:border-gray-800">
            <div className="space-y-1">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-brand-200 bg-brand-50 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wide text-brand-700 dark:border-brand-500/30 dark:bg-brand-500/10 dark:text-brand-400">
                <span className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-brand-500 text-[10px] text-white">
                  1
                </span>
                Scan Barcode
              </span>
              <label
                htmlFor="rework-qr"
                className="block text-sm font-bold text-gray-900 dark:text-white/90"
              >
                Scan QR Label Produksi
              </label>
              <p className="text-xs text-gray-500 dark:text-gray-400">
                Scan QR untuk melihat detail NG dan memilih serial number yang akan dirework.
              </p>
            </div>
          </div>

          <div className="flex items-stretch gap-2">
            <input
              ref={inputRef}
              id="rework-qr"
              autoFocus
              autoComplete="off"
              spellCheck={false}
              value={qr}
              onChange={(event) => handleScanChange(event.target.value)}
              onKeyDown={(event) => {
                if (
                  (event.key === "Enter" || event.key === "Tab") &&
                  event.currentTarget.value.trim() &&
                  !event.nativeEvent.isComposing
                ) {
                  event.preventDefault();
                  void loadIssues(event.currentTarget.value);
                }
              }}
              disabled={submitting || !canCreate}
              aria-invalid={!!blockedScanInfo}
              placeholder="Scan QR..."
              className="h-11 min-w-0 flex-1 rounded-xl border border-gray-300 bg-gray-50 px-3.5 font-mono text-sm text-gray-900 outline-none transition placeholder:font-sans placeholder:text-gray-400 focus:border-brand-500 focus:bg-white focus:ring-3 focus:ring-brand-500/10 disabled:opacity-50 dark:border-gray-700 dark:bg-gray-800/60 dark:text-white/90 dark:focus:bg-gray-900"
            />
            <button
              type="button"
              onClick={resetScan}
              disabled={submitting || !canCreate}
              className="h-11 shrink-0 rounded-xl border border-gray-300 bg-white px-4 text-sm font-semibold text-gray-600 transition hover:bg-gray-50 hover:text-gray-900 disabled:opacity-50 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-300 dark:hover:bg-gray-700"
            >
              Clear
            </button>
          </div>

          {!canCreate && (
            <p role="alert" className="text-xs font-medium text-error-600 dark:text-error-400">
              Anda tidak memiliki akses untuk scan rework.
            </p>
          )}

          {/* Daftar NG yang terdeteksi saat scan */}
          {hasScannedNgUnits && (
            <div className="space-y-1.5 rounded-xl border border-error-200 bg-error-50/70 px-3 py-2.5 dark:border-error-500/30 dark:bg-error-500/10">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-error-800 dark:text-error-300">
                  NG Terdeteksi
                </span>
                <span className="rounded-full bg-error-600 px-2 py-0.5 text-[10px] font-bold text-white">
                  {ngDetails.length > 0 ? `${ngDetails.length} NG` : "NG"}
                </span>
              </div>

              {ngDetails.length > 0 ? (
                <ul className="grid grid-cols-1 gap-1.5 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-4">
                  {ngDetails.map((item, idx) => (
                    <li
                      key={`${item.unitLabel ?? ""}-${item.processCode ?? ""}-${item.parameterCode ?? idx}`}
                      title={[item.parameterName, item.processName].filter(Boolean).join(" — ")}
                      className="flex items-center justify-between gap-2 rounded-lg border border-error-200/80 bg-white px-2.5 py-1.5 text-xs dark:border-error-500/20 dark:bg-gray-900/80"
                    >
                      <div className="flex min-w-0 items-center gap-1.5">
                        <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-error-500" />
                        <span className="truncate font-semibold text-gray-800 dark:text-gray-100">
                          {item.parameterName}
                        </span>
                      </div>
                      {item.processName && (
                        <span className="max-w-[110px] shrink-0 truncate text-[10px] font-medium text-gray-400 dark:text-gray-500">
                          {item.processName}
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="rounded-lg border border-error-200/80 bg-white px-2.5 py-1.5 text-xs text-gray-600 dark:border-error-500/20 dark:bg-gray-900/80 dark:text-gray-300">
                  Status unit tercatat NG.
                </p>
              )}
            </div>
          )}
        </section>

        {/* 2. Pilihan Serial Number NG (Checkbox, default tidak terceklis, bisa pilih 1 atau 2) */}
        {hasScannedNgUnits && (
          <section className="space-y-3.5 rounded-2xl border border-gray-200 bg-white p-5 shadow-xs dark:border-gray-800 dark:bg-gray-900">
            <div className="flex flex-wrap items-start justify-between gap-2 border-b border-gray-100 pb-3 dark:border-gray-800">
              <div className="space-y-1">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-brand-200 bg-brand-50 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wide text-brand-700 dark:border-brand-500/30 dark:bg-brand-500/10 dark:text-brand-400">
                  <span className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-brand-500 text-[10px] text-white">
                    2
                  </span>
                  Pilih NG
                </span>
                <h2 className="text-sm font-bold text-gray-900 dark:text-white/90">
                  Pilih Serial Number yang NG
                </h2>
                <p className="text-xs text-gray-500 dark:text-gray-400">
                  Centang serial number yang NG (bisa pilih lebih dari satu).
                </p>
              </div>
              <span
                className={`inline-flex items-center rounded-full border px-2.5 py-1 text-xs font-semibold ${
                  selectedSerials.length > 0
                    ? "border-error-200 bg-error-50 text-error-700 dark:border-error-500/30 dark:bg-error-500/15 dark:text-error-300"
                    : "border-warning-200 bg-warning-50 text-warning-700 dark:border-warning-500/30 dark:bg-warning-500/15 dark:text-warning-300"
                }`}
              >
                {selectedSerials.length > 0 ? `${selectedSerials.length} dipilih` : "Belum dipilih"}
              </span>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {units.map((unit) => {
                const isChecked = selectedSerials.includes(unit.serialNumber);
                const isDisabled = submitting || Boolean(unit.alreadyReworked);

                return (
                  <label
                    key={unit.serialNumber}
                    className={`flex items-center justify-between gap-3 rounded-xl border-2 px-4 py-3 transition select-none ${
                      isDisabled
                        ? "cursor-not-allowed border-gray-200 bg-gray-100/70 opacity-60 dark:border-gray-800 dark:bg-gray-800/40"
                        : isChecked
                          ? "cursor-pointer border-error-500 bg-error-50/50 ring-3 ring-error-500/10 dark:border-error-500/70 dark:bg-error-500/10"
                          : "cursor-pointer border-gray-200 bg-gray-50/70 hover:border-error-300 hover:bg-white dark:border-gray-800 dark:bg-gray-800/40 dark:hover:border-error-500/40"
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <input
                        type="checkbox"
                        checked={isChecked}
                        disabled={isDisabled}
                        onChange={() => toggleSerialSelection(unit.serialNumber)}
                        className="h-4 w-4 shrink-0 rounded accent-error-600"
                      />
                      <span className="truncate font-mono text-sm font-bold text-gray-900 dark:text-white/90">
                        {unit.serialNumber}
                      </span>
                    </div>
                    <span className="shrink-0 text-xs font-medium text-gray-500 dark:text-gray-400">
                      {unit.alreadyReworked ? "Sudah dirework" : `${unit.issues.length} issue`}
                    </span>
                  </label>
                );
              })}
            </div>
          </section>
        )}

        {/* 3. List Issue Number & Validasi OK/NG */}
        {!hasScannedNgUnits || selectedSerials.length === 0 ? (
          <div
            role="status"
            className="flex min-h-[220px] flex-col items-center justify-center rounded-2xl border-2 border-dashed border-gray-300 bg-white p-8 text-center dark:border-gray-700 dark:bg-gray-900"
          >
            <span className="mb-3 inline-flex items-center gap-1.5 rounded-full border border-gray-200 bg-gray-100 px-3 py-1 text-[11px] font-bold uppercase tracking-wide text-gray-600 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-300">
              List Issue Number
            </span>
            <h3 className="text-base font-bold text-gray-700 dark:text-gray-200">
              {loading
                ? "Mengambil data unit..."
                : hasScannedNgUnits
                  ? "Pilih Serial Number yang NG"
                  : "Menunggu Scan QR"}
            </h3>
            <p className="mt-1.5 max-w-md text-sm text-gray-500 dark:text-gray-400">
              {loading
                ? "Mohon tunggu, sistem sedang memuat data NG dan daftar issue number."
                : hasScannedNgUnits
                  ? "Centang satu atau dua serial number di atas untuk menampilkan list issue number."
                  : "Silakan scan QR label produksi di atas untuk memulai proses rework."}
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            <div
              role="note"
              className="flex items-start gap-3 rounded-xl border border-blue-light-200 bg-blue-light-50 px-4 py-3 text-xs text-blue-light-800 dark:border-blue-light-500/30 dark:bg-blue-light-500/10 dark:text-blue-light-300"
            >
              <svg
                xmlns="http://www.w3.org/2000/svg"
                className="mt-0.5 h-4 w-4 shrink-0 text-blue-light-600 dark:text-blue-light-400"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth={2}
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
                />
              </svg>
              <p className="leading-relaxed">
                <strong className="font-semibold">Info Disposition Stock In:</strong> Apabila
                disposition dipilih <strong className="font-semibold">STOCK IN</strong>, maka pada
                issue number akan otomatis ditambahkan akhiran{" "}
                <strong className="font-mono font-bold">-R</strong> (contoh:{" "}
                <span className="font-mono font-semibold">20261207001-R</span>) dan dilakukan
                cetak label.
              </p>
            </div>

            <section
              aria-busy={loading}
              className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-xs dark:border-gray-800 dark:bg-gray-900"
            >
            {/* Header Form */}
            <div className="flex flex-col justify-between gap-3 border-b border-gray-200 bg-gray-50/70 px-5 py-4 dark:border-gray-800 dark:bg-gray-800/40 sm:flex-row sm:items-center">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-brand-200 bg-brand-50 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wide text-brand-700 dark:border-brand-500/30 dark:bg-brand-500/10 dark:text-brand-400">
                    <span className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-brand-500 text-[10px] text-white">
                      3
                    </span>
                    Validasi
                  </span>
                  <h2 className="text-sm font-bold text-gray-900 dark:text-white/90">
                    List Issue Number
                  </h2>
                  <span className="text-gray-300 dark:text-gray-600">&bull;</span>
                  <span className="font-mono text-xs font-bold text-error-700 dark:text-error-400">
                    {selectedSerials.join(", ")}
                  </span>
                </div>
                <p className="text-xs text-gray-500 dark:text-gray-400">
                  Pilih Status (OK / NG) dan Disposition (Stock In / Scrap) pada setiap issue number, lalu klik Submit Rework.
                </p>
              </div>
              <div aria-live="polite" className="flex flex-wrap items-center gap-1.5 text-xs font-semibold">
                <span className="rounded-full border border-gray-200 bg-white px-2.5 py-1 text-gray-600 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-300">
                  {displayedIssues.length} Issue
                </span>
                <span className="rounded-full bg-success-50 px-2.5 py-1 text-success-700 dark:bg-success-500/15 dark:text-success-400">
                  {okCount} OK
                </span>
                <span className="rounded-full bg-error-50 px-2.5 py-1 text-error-700 dark:bg-error-500/15 dark:text-error-400">
                  {ngCount} NG
                </span>
                {(stockInCount > 0 || scrapCount > 0) && (
                  <span className="rounded-full border border-brand-200 bg-brand-50 px-2.5 py-1 text-brand-700 dark:border-brand-500/30 dark:bg-brand-500/15 dark:text-brand-300">
                    Stock In: {stockInCount} &bull; Scrap: {scrapCount}
                  </span>
                )}
              </div>
            </div>

            {/* Desktop Table */}
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="border-b border-gray-200 bg-gray-50 text-[11px] font-bold uppercase tracking-wider text-gray-500 dark:border-gray-800 dark:bg-gray-800/60 dark:text-gray-400">
                    <th className="w-10 py-3 pl-5 pr-2">#</th>
                    <th className="px-3 py-3">Issue Number</th>
                    <th className="px-3 py-3">Part Number</th>
                    <th className="px-3 py-3">Part Name</th>
                    <th className="px-3 py-3 text-center">Status</th>
                    <th className="px-3 py-3 text-center">Disposition</th>
                    <th className="min-w-[180px] py-3 pl-3 pr-5">
                      Catatan <span className="font-normal lowercase text-gray-400">(opsional)</span>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                  {displayedIssues.map((item, idx) => {
                    const state = issueStates[item.key] ?? {
                      status: null,
                      disposition: null,
                      note: "",
                    };
                    return (
                      <tr
                        key={item.key}
                        className="transition-colors hover:bg-gray-50/70 dark:hover:bg-white/[0.02]"
                      >
                        <td className="py-3.5 pl-5 pr-2 text-xs font-semibold text-gray-400">
                          {idx + 1}
                        </td>
                        <td className="whitespace-nowrap px-3 py-3.5 text-xs font-mono font-semibold text-gray-800 dark:text-gray-200">
                          {item.issueNumber}
                        </td>
                        <td className="whitespace-nowrap px-3 py-3.5 font-mono text-xs text-gray-600 dark:text-gray-300">
                          {item.partNumber || "-"}
                        </td>
                        <td className="whitespace-nowrap px-3 py-3.5 text-xs font-bold text-gray-900 dark:text-white/90">
                          {item.partName || "-"}
                        </td>
                        <td className="whitespace-nowrap px-3 py-3.5 text-center">
                          <IssueStatusButtons
                            issueNumber={item.issueNumber}
                            status={state.status}
                            disabled={submitting}
                            onSelect={(val) => updateIssueStatus(item.key, val)}
                          />
                        </td>
                        <td className="whitespace-nowrap px-3 py-3.5 text-center">
                          <IssueDispositionButtons
                            issueNumber={item.issueNumber}
                            status={state.status}
                            disposition={state.disposition}
                            disabled={submitting}
                            onSelect={(val) => updateIssueDisposition(item.key, val)}
                          />
                        </td>
                        <td className="py-3.5 pl-3 pr-5">
                          <input
                            type="text"
                            maxLength={500}
                            disabled={submitting}
                            value={state.note}
                            onChange={(event) => updateIssueNote(item.key, event.target.value)}
                            placeholder="Catatan (opsional)..."
                            className="h-9 w-full rounded-lg border border-gray-300 bg-gray-50 px-3 text-xs text-gray-800 outline-none transition placeholder:text-gray-400 focus:border-brand-500 focus:bg-white focus:ring-2 focus:ring-brand-500/15 disabled:opacity-50 dark:border-gray-700 dark:bg-gray-800/50 dark:text-white/90 dark:focus:bg-gray-900"
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile Cards */}
            <div className="space-y-3 p-4 md:hidden">
              {displayedIssues.map((item, idx) => {
                const state = issueStates[item.key] ?? {
                  status: null,
                  disposition: null,
                  note: "",
                };
                return (
                  <div
                    key={item.key}
                    className="space-y-3 rounded-xl border border-gray-200 p-3.5 dark:border-gray-800"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs font-semibold text-gray-400">#{idx + 1}</span>
                          <span className="font-mono text-xs font-bold text-gray-800 dark:text-gray-200">
                            {item.issueNumber}
                          </span>
                        </div>
                        <p className="mt-0.5 text-xs font-bold text-gray-900 dark:text-white/90">
                          {item.partName || "-"}
                        </p>
                        <p className="font-mono text-[11px] text-gray-500 dark:text-gray-400">
                          {item.partNumber || "-"}
                        </p>
                      </div>
                      <IssueStatusButtons
                        issueNumber={item.issueNumber}
                        status={state.status}
                        disabled={submitting}
                        onSelect={(val) => updateIssueStatus(item.key, val)}
                      />
                    </div>
                    <div className="flex items-center justify-between gap-2 border-t border-gray-100 pt-2.5 dark:border-gray-800">
                      <span className="text-[11px] font-semibold uppercase text-gray-500 dark:text-gray-400">
                        Disposition
                      </span>
                      <IssueDispositionButtons
                        issueNumber={item.issueNumber}
                        status={state.status}
                        disposition={state.disposition}
                        disabled={submitting}
                        onSelect={(val) => updateIssueDisposition(item.key, val)}
                      />
                    </div>
                    <input
                      type="text"
                      maxLength={500}
                      disabled={submitting}
                      value={state.note}
                      onChange={(event) => updateIssueNote(item.key, event.target.value)}
                      placeholder="Catatan (opsional)..."
                      className="h-9 w-full rounded-lg border border-gray-300 bg-gray-50 px-3 text-xs text-gray-800 outline-none focus:border-brand-500 focus:bg-white dark:border-gray-700 dark:bg-gray-800/50 dark:text-white/90"
                    />
                  </div>
                );
              })}
            </div>

            {/* Footer */}
            <div className="flex flex-col gap-3 border-t border-gray-200 bg-gray-50/70 px-5 py-4 dark:border-gray-800 dark:bg-gray-800/40 sm:flex-row sm:items-center sm:justify-between">
              <p aria-live="polite" className="text-xs text-gray-500 dark:text-gray-400">
                {remaining > 0
                  ? `${remaining} issue belum dipilih statusnya.`
                  : remainingDisposition > 0
                    ? `${remainingDisposition} issue belum dipilih disposition-nya.`
                    : unitsWithoutNg.length > 0
                      ? `Minimal 1 issue harus berstatus NG untuk unit: ${unitsWithoutNg
                          .map((u) => u.serialNumber)
                          .join(", ")}.`
                      : "Seluruh issue sudah divalidasi. Siap disimpan."}
              </p>
              <div className="flex shrink-0 gap-2.5">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={resetScan}
                  className="rounded-xl border border-gray-300 bg-white px-4 py-2 text-xs font-semibold text-gray-700 transition hover:bg-gray-50 disabled:opacity-50 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-300"
                >
                  Scan Ulang
                </button>
                <button
                  type="button"
                  disabled={submitting || loading || !canSubmit || !canCreate}
                  onClick={() => {
                    void handleSubmit();
                  }}
                  className="rounded-xl bg-brand-500 px-5 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-brand-600 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {submitting ? "Menyimpan..." : "Submit Rework"}
                </button>
              </div>
            </div>
            </section>
          </div>
        )}
      </div>
    </div>
  );
}
