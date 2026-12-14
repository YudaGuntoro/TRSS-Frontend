import api, { ApiError, type ApiRequestOptions } from "@/utils/api";
import type { ApiListResponse } from "./PartService";

export type TraceabilityReportFilters = { startDate?: string; endDate?: string };
export type TraceabilityReportQuery = {
  filters: TraceabilityReportFilters;
  page: number;
  limit: number;
};
export type TraceabilityReportRow = {
  id: number;
  createdAt: string;
  serialNumberClinching: string;
  serialNumberMfan: string;
  clinchingIssues: string[];
  mfanIssues: string[];
  status: "OK" | "NG";
};

const REPORT_PATH = "/api/reports/traceability";

const isCalendarDate = (value: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
};

// The report API applies date-only bounds to CreatedAt and includes the end day.
export const normalizeTraceabilityReportFilters = (filters: TraceabilityReportFilters) => {
  const startDate = filters.startDate || undefined;
  const endDate = filters.endDate || startDate;
  if ((startDate && !isCalendarDate(startDate)) || (endDate && !isCalendarDate(endDate))) {
    throw new Error("Please select a valid date.");
  }
  if (startDate && endDate && startDate > endDate) {
    throw new Error("End Date must be on or after Start Date.");
  }
  return { startDate, endDate };
};

export const isTraceabilityReportUnavailable = (error: unknown) =>
  error instanceof ApiError && [404, 405, 501].includes(error.status);

export const getTraceabilityReportExcelFilename = () => {
  const now = new Date();
  const date = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, "0")}${String(now.getDate()).padStart(2, "0")}`;
  return `traceability_list_${date}.xlsx`;
};

export const getTraceabilityDetailExcelFilename = (serialNumber: string) => {
  const now = new Date();
  const date = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, "0")}${String(now.getDate()).padStart(2, "0")}`;
  const serial = serialNumber.trim().replace(/[^A-Za-z0-9_-]/g, "_");
  return `traceability_${serial}_${date}.xlsx`;
};

export const getTraceabilityBulkDetailExcelFilename = () => {
  const now = new Date();
  const date = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, "0")}${String(now.getDate()).padStart(2, "0")}`;
  return `traceability_detail_bulk_${date}.xlsx`;
};

const EXCEL_MIME_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

const validateExcelBlob = (blob: Blob, errorMessage: string) => {
  if (!blob.size || blob.type.split(";")[0].toLowerCase() !== EXCEL_MIME_TYPE) {
    throw new Error(errorMessage);
  }
  return blob;
};

const TraceabilityReportService = {
  getReport: async (query: TraceabilityReportQuery, options?: ApiRequestOptions): Promise<ApiListResponse<TraceabilityReportRow>> => {
    if (!Number.isInteger(query.page) || query.page < 1 || !Number.isInteger(query.limit) || query.limit < 1) {
      throw new Error("Invalid report page.");
    }
    const response = await api.get<ApiListResponse<TraceabilityReportRow>>(REPORT_PATH, {
      ...options,
      params: {
        ...normalizeTraceabilityReportFilters(query.filters),
        page: query.page,
        limit: query.limit,
        sortBy: "createdAt",
        sortOrder: "desc",
      },
    });
    if (!response.data.success || !Array.isArray(response.data.data) || !response.data.pagination) {
      throw new Error(response.data.message || "The traceability report could not be loaded.");
    }
    return response.data;
  },

  exportReport: async (filters: TraceabilityReportFilters, options?: ApiRequestOptions) => {
    const response = await api.get<Blob>(`${REPORT_PATH}/export`, {
      ...options,
      params: { ...normalizeTraceabilityReportFilters(filters), format: "excel" },
      headers: { Accept: EXCEL_MIME_TYPE },
      responseType: "blob",
    });
    return validateExcelBlob(
      response.data,
      "The report Excel file could not be downloaded. Please try again later."
    );
  },

  exportDetailExcel: async (clinchingSerialNumber: string, options?: ApiRequestOptions) => {
    const serial = clinchingSerialNumber.trim();
    if (!serial || serial === "-") throw new Error("Clinching serial number is missing.");
    const response = await api.get<Blob>(`/api/reports/traceability-log/${encodeURIComponent(serial)}/export`, {
      ...options,
      params: { format: "excel" },
      headers: { Accept: EXCEL_MIME_TYPE },
      responseType: "blob",
    });
    return validateExcelBlob(
      response.data,
      "The detail Excel file could not be downloaded. Please try again later."
    );
  },

  exportBulkDetailExcel: async (clinchingSerialNumbers: string[], options?: ApiRequestOptions) => {
    const validSerials = Array.from(
      new Set(clinchingSerialNumbers.map((s) => s.trim()).filter((s) => s && s !== "-"))
    );
    if (validSerials.length === 0) throw new Error("At least one Clinching serial number is required.");
    const response = await api.post<Blob>(
      "/api/reports/traceability-log/export-bulk",
      { serialNumbers: validSerials },
      {
        ...options,
        params: { format: "excel" },
        headers: { Accept: EXCEL_MIME_TYPE },
        responseType: "blob",
        timeout: 120000,
      }
    );
    return validateExcelBlob(
      response.data,
      "The bulk detail Excel file could not be downloaded. Please try again later."
    );
  },
};

export default TraceabilityReportService;
