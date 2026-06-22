export const importFields = ["name", "phone", "owner", "source", "amount", "note", "createdAt", "product"] as const;

export type ImportField = (typeof importFields)[number];
export type ImportMapping = Record<ImportField, string>;

export type ImportPreviewRow = {
  rowNumber: number;
  rawData: Record<string, string>;
  customer: {
    name: string;
    phone: string;
    normalizedPhone: string;
    ownerInput: string;
    owner: string | null;
    ownerId: string | null;
    teamName: string | null;
    ownerMatched: boolean;
    source: string;
    requestedAmount: number;
    note: string;
    createdAt: string;
    product: string;
  };
  status: "ready" | "duplicate" | "error";
  errors: string[];
  warnings: string[];
  duplicate: { id: string; name: string; owner: string; stage: string; pool: string } | null;
};

export type ImportPreviewResponse = {
  filename: string;
  headers: string[];
  suggestedMapping: ImportMapping;
  mapping: ImportMapping;
  rows: ImportPreviewRow[];
  summary: {
    totalCount: number;
    readyCount: number;
    duplicateCount: number;
    errorCount: number;
    skippedCount: number;
  };
};

export type ImportConfirmResponse = {
  batchId: string;
  totalCount: number;
  successCount: number;
  duplicateCount: number;
  errorCount: number;
  skippedCount: number;
  rows: ImportPreviewRow[];
};
