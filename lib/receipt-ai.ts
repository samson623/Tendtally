export type ReceiptExtraction = {
  merchant: string;
  date: string;
  total: string;
  category: string;
  rawText: string;
  confidence: number;
};

const categoryMatchers: Array<[string, RegExp]> = [
  [
    "Medication & equipment",
    /\b(pharmacy|cvs|walgreens|rite aid|prescription|medical equipment|wheelchair|walker)\b/i,
  ],
  ["Parking & tolls", /\b(parking|garage|toll|meter)\b/i],
  ["Paid respite care", /\b(respite|home care|caregiver service)\b/i],
  ["Home modification", /\b(ramp|grab bar|accessible|contractor)\b/i],
  ["Utilities", /\b(electric|electricity|water bill|utility|utilities|gas bill)\b/i],
  ["Groceries", /\b(grocery|market|foods?|walmart|target|kroger|aldi|costco)\b/i],
  ["Transportation", /\b(uber|lyft|fuel|gasoline|shell|exxon)\b/i],
  ["Personal care", /\b(personal care|incontinence|toiletries)\b/i],
  ["Household", /\b(hardware|home depot|lowe'?s|household)\b/i],
  ["Meals", /\b(cafe|restaurant|diner|grill|kitchen|coffee)\b/i],
];

function normalizeAmount(value: string) {
  return value.replace(/[^\d.,]/g, "").replace(",", "");
}

export function parseReceiptText(rawText: string): ReceiptExtraction {
  const lines = rawText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  const merchant =
    lines.find(
      (line) =>
        line.length > 2 &&
        line.length < 42 &&
        /[a-z]/i.test(line) &&
        !/\b(receipt|invoice|total|subtotal|tax|cashier)\b/i.test(line),
    ) ?? "";

  const dateMatch = rawText.match(
    /\b(0?[1-9]|1[0-2])[\/.-](0?[1-9]|[12]\d|3[01])[\/.-](20\d{2}|\d{2})\b/,
  );

  // The leading word boundary prevents "SUBTOTAL" from being mistaken for
  // the final total. Prefer the last labelled match because many receipts
  // repeat a total again near the payment summary.
  const labelledTotals = Array.from(
    rawText.matchAll(
      /\b(?:grand\s+total|amount\s+due|total)\b\s*[:$]?\s*\$?\s*(\d{1,6}(?:[.,]\d{2}))/gi,
    ),
    (match) => match[1],
  );
  const labelledTotal = labelledTotals.at(-1) ?? "";

  const amounts = Array.from(
    rawText.matchAll(/\$?\s*(\d{1,6}(?:[.,]\d{2}))\b/g),
    (match) => Number(normalizeAmount(match[1])),
  ).filter((amount) => Number.isFinite(amount) && amount < 100000);

  const inferredTotal = amounts.length ? Math.max(...amounts).toFixed(2) : "";
  const category =
    categoryMatchers.find(([, matcher]) => matcher.test(rawText))?.[0] ??
    "Other";

  const filled = [merchant, dateMatch?.[0], labelledTotal || inferredTotal].filter(
    Boolean,
  ).length;

  return {
    merchant: merchant.replace(/[^\w '&.-]/g, "").slice(0, 60),
    date: dateMatch?.[0] ?? "",
    total: normalizeAmount(labelledTotal || inferredTotal),
    category,
    rawText,
    confidence: Math.round((filled / 3) * 92),
  };
}

export async function extractReceipt(
  file: File,
  onProgress?: (progress: number) => void,
): Promise<ReceiptExtraction> {
  type TesseractWorker = {
    recognize: (image: File) => Promise<{ data: { text: string } }>;
    terminate: () => Promise<void>;
  };
  type TesseractModule = {
    createWorker: (
      language: string,
      oem: number,
      options: {
        workerPath: string;
        corePath: string;
        langPath: string;
        workerBlobURL: boolean;
        errorHandler: (error: unknown) => void;
        logger: (message: { status?: string; progress?: number }) => void;
      },
    ) => Promise<TesseractWorker>;
  };
  type TesseractImport = TesseractModule & { default?: TesseractModule };

  // Keep the OCR runtime outside the application bundle. The worker, WASM,
  // and language data are self-hosted under /ocr so receipt images do not
  // need to be sent to a third-party OCR service.
  const localOcrModule = "/ocr/tesseract.esm.min.js";
  const importedModule = (await import(
    /* @vite-ignore */ localOcrModule
  )) as TesseractImport;
  const { createWorker } = importedModule.default ?? importedModule;
  let workerError: unknown;
  const worker = await createWorker("eng", 1, {
    workerPath: "/ocr/worker.min.js",
    corePath: "/ocr/core",
    langPath: "/ocr/lang",
    workerBlobURL: false,
    errorHandler: (error) => {
      workerError = error;
    },
    logger: (message) => {
      if (message.status === "recognizing text" && onProgress) {
        onProgress(Math.round((message.progress ?? 0) * 100));
      }
    },
  });

  try {
    if (workerError) throw workerError;
    const result = await worker.recognize(file);
    return parseReceiptText(result.data.text);
  } finally {
    await worker.terminate();
  }
}
