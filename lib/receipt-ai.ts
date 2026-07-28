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
  const cleaned = value.replace(/[^\d.,\s]/g, "").trim();
  if (/^\d{1,6}\s+\d{2}$/.test(cleaned)) {
    return cleaned.replace(/\s+(\d{2})$/, ".$1");
  }

  const compact = cleaned.replace(/\s/g, "");
  if (/^\d{1,6},\d{2}$/.test(compact)) {
    return compact.replace(",", ".");
  }
  return compact.replace(/,/g, "");
}

function isPlausibleMerchant(line: string) {
  if (
    line.length < 3 ||
    line.length > 42 ||
    !/[a-z]/i.test(line) ||
    /\d{2,}/.test(line) ||
    /\b(receipt|invoice|total|subtotal|tax|cashier|visa|mastercard|thank you|for test|scan a receipt|receipt read|merchant|category|paid by)\b/i.test(
      line,
    ) ||
    /\d{1,6}(?:[.,]\s*|\s+)\d{2}\s*$/.test(line)
  ) {
    return false;
  }

  const words = line.match(/[a-z]+/gi) ?? [];
  if (!words.length) return false;
  const shortWordCount = words.filter((word) => word.length <= 2).length;
  const hasSubstantialWord = words.some((word) => word.length >= 4);
  const compactInitialism =
    words.length <= 4 &&
    words.every((word) => word.length <= 2) &&
    line === line.toUpperCase();

  return (
    (hasSubstantialWord || compactInitialism) &&
    (shortWordCount <= Math.ceil(words.length / 2) || compactInitialism)
  );
}

export function parseReceiptText(rawText: string): ReceiptExtraction {
  const lines = rawText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  const merchant =
    lines.slice(0, 12).find((line) => isPlausibleMerchant(line)) ?? "";

  const dateMatch = rawText.match(
    /\b(0?[1-9]|1[0-2])[\/.-](0?[1-9]|[12]\d|3[01])[\/.-](20\d{2}|\d{2})\b/,
  );

  // The leading word boundary prevents "SUBTOTAL" from being mistaken for
  // the final total. Prefer the last labelled match because many receipts
  // repeat a total again near the payment summary.
  const labelledTotals = Array.from(
    rawText.matchAll(
      /\b(?:grand\s+t[o0]ta[l1i]|amount\s+due|t[o0]ta[l1i])\b\s*[:$]?\s*\$?\s*(\d{1,6}(?:[.,]\s*|\s+)\d{2})/gi,
    ),
    (match) => match[1],
  );
  const labelledTotal = labelledTotals.at(-1) ?? "";

  const amounts = Array.from(
    rawText.matchAll(/\$?\s*(\d{1,6}(?:[.,]\s*|\s+)\d{2})\b/g),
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

type ReceiptImage = File | Blob;

type PixelBounds = {
  x: number;
  y: number;
  width: number;
  height: number;
};

function otsuThreshold(histogram: Uint32Array, pixelCount: number) {
  let weightedTotal = 0;
  for (let value = 0; value < histogram.length; value += 1) {
    weightedTotal += value * histogram[value];
  }

  let backgroundWeight = 0;
  let backgroundTotal = 0;
  let bestVariance = 0;
  let bestThreshold = 180;

  for (let value = 0; value < histogram.length; value += 1) {
    backgroundWeight += histogram[value];
    if (!backgroundWeight) continue;
    const foregroundWeight = pixelCount - backgroundWeight;
    if (!foregroundWeight) break;

    backgroundTotal += value * histogram[value];
    const backgroundMean = backgroundTotal / backgroundWeight;
    const foregroundMean =
      (weightedTotal - backgroundTotal) / foregroundWeight;
    const variance =
      backgroundWeight *
      foregroundWeight *
      (backgroundMean - foregroundMean) ** 2;

    if (variance > bestVariance) {
      bestVariance = variance;
      bestThreshold = value;
    }
  }

  return Math.min(Math.max(bestThreshold, 125), 235);
}

function findReceiptBounds(image: ImageData): PixelBounds | null {
  const { width, height, data } = image;
  const pixelCount = width * height;
  const histogram = new Uint32Array(256);
  const luminance = new Uint8Array(pixelCount);
  const chroma = new Uint8Array(pixelCount);

  for (let pixel = 0; pixel < pixelCount; pixel += 1) {
    const offset = pixel * 4;
    const red = data[offset];
    const green = data[offset + 1];
    const blue = data[offset + 2];
    const light = Math.round(red * 0.299 + green * 0.587 + blue * 0.114);
    luminance[pixel] = light;
    chroma[pixel] = Math.max(red, green, blue) - Math.min(red, green, blue);
    histogram[light] += 1;
  }

  const threshold = otsuThreshold(histogram, pixelCount);
  const candidate = new Uint8Array(pixelCount);
  for (let pixel = 0; pixel < pixelCount; pixel += 1) {
    candidate[pixel] =
      luminance[pixel] >= threshold && chroma[pixel] <= 70 ? 1 : 0;
  }

  const visited = new Uint8Array(pixelCount);
  const queue = new Int32Array(pixelCount);
  let best:
    | {
        count: number;
        minX: number;
        minY: number;
        maxX: number;
        maxY: number;
      }
    | undefined;

  for (let start = 0; start < pixelCount; start += 1) {
    if (!candidate[start] || visited[start]) continue;
    let head = 0;
    let tail = 0;
    let count = 0;
    let minX = width;
    let minY = height;
    let maxX = 0;
    let maxY = 0;
    queue[tail++] = start;
    visited[start] = 1;

    while (head < tail) {
      const pixel = queue[head++];
      const x = pixel % width;
      const y = Math.floor(pixel / width);
      count += 1;
      minX = Math.min(minX, x);
      minY = Math.min(minY, y);
      maxX = Math.max(maxX, x);
      maxY = Math.max(maxY, y);

      const neighbors = [
        x > 0 ? pixel - 1 : -1,
        x + 1 < width ? pixel + 1 : -1,
        y > 0 ? pixel - width : -1,
        y + 1 < height ? pixel + width : -1,
      ];
      for (const neighbor of neighbors) {
        if (
          neighbor >= 0 &&
          candidate[neighbor] &&
          !visited[neighbor]
        ) {
          visited[neighbor] = 1;
          queue[tail++] = neighbor;
        }
      }
    }

    if (!best || count > best.count) {
      best = { count, minX, minY, maxX, maxY };
    }
  }

  if (!best || best.count < pixelCount * 0.05) return null;
  const boxWidth = best.maxX - best.minX + 1;
  const boxHeight = best.maxY - best.minY + 1;
  const fillRatio = best.count / (boxWidth * boxHeight);
  const aspectRatio = boxWidth / boxHeight;
  const nearlyFullFrame =
    boxWidth > width * 0.92 && boxHeight > height * 0.92;

  if (
    fillRatio < 0.24 ||
    aspectRatio < 0.2 ||
    aspectRatio > 1.8 ||
    nearlyFullFrame
  ) {
    return null;
  }

  const marginX = Math.round(boxWidth * 0.035);
  const marginY = Math.round(boxHeight * 0.025);
  const x = Math.max(best.minX - marginX, 0);
  const y = Math.max(best.minY - marginY, 0);
  const right = Math.min(best.maxX + marginX, width - 1);
  const bottom = Math.min(best.maxY + marginY, height - 1);

  return {
    x,
    y,
    width: right - x + 1,
    height: bottom - y + 1,
  };
}

async function enhanceReceiptImage(file: File): Promise<ReceiptImage> {
  if (
    typeof document === "undefined" ||
    typeof createImageBitmap === "undefined"
  ) {
    return file;
  }

  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, {
      imageOrientation: "from-image",
    });
  } catch {
    try {
      bitmap = await createImageBitmap(file);
    } catch {
      return file;
    }
  }
  try {
    const analysisScale = Math.min(1, 360 / Math.max(bitmap.width, bitmap.height));
    const analysisCanvas = document.createElement("canvas");
    analysisCanvas.width = Math.max(1, Math.round(bitmap.width * analysisScale));
    analysisCanvas.height = Math.max(
      1,
      Math.round(bitmap.height * analysisScale),
    );
    const analysisContext = analysisCanvas.getContext("2d", {
      willReadFrequently: true,
    });
    if (!analysisContext) return file;
    analysisContext.drawImage(
      bitmap,
      0,
      0,
      analysisCanvas.width,
      analysisCanvas.height,
    );

    const detected = findReceiptBounds(
      analysisContext.getImageData(
        0,
        0,
        analysisCanvas.width,
        analysisCanvas.height,
      ),
    );
    const source = detected
      ? {
          x: detected.x / analysisScale,
          y: detected.y / analysisScale,
          width: detected.width / analysisScale,
          height: detected.height / analysisScale,
        }
      : { x: 0, y: 0, width: bitmap.width, height: bitmap.height };

    const scale = Math.min(
      3.5,
      Math.max(1, 1600 / source.width),
      2600 / source.height,
    );
    const output = document.createElement("canvas");
    output.width = Math.max(1, Math.round(source.width * scale));
    output.height = Math.max(1, Math.round(source.height * scale));
    const outputContext = output.getContext("2d", {
      willReadFrequently: true,
    });
    if (!outputContext) return file;
    outputContext.imageSmoothingEnabled = true;
    outputContext.imageSmoothingQuality = "high";
    outputContext.drawImage(
      bitmap,
      source.x,
      source.y,
      source.width,
      source.height,
      0,
      0,
      output.width,
      output.height,
    );

    const pixels = outputContext.getImageData(
      0,
      0,
      output.width,
      output.height,
    );
    const grayscaleHistogram = new Uint32Array(256);
    for (let offset = 0; offset < pixels.data.length; offset += 4) {
      const gray = Math.round(
        pixels.data[offset] * 0.299 +
          pixels.data[offset + 1] * 0.587 +
          pixels.data[offset + 2] * 0.114,
      );
      grayscaleHistogram[gray] += 1;
    }

    const totalPixels = output.width * output.height;
    const percentile = (target: number) => {
      let seen = 0;
      for (let value = 0; value < grayscaleHistogram.length; value += 1) {
        seen += grayscaleHistogram[value];
        if (seen >= totalPixels * target) return value;
      }
      return 255;
    };
    const blackPoint = percentile(0.03);
    const whitePoint = Math.max(percentile(0.97), blackPoint + 40);

    for (let offset = 0; offset < pixels.data.length; offset += 4) {
      const gray =
        pixels.data[offset] * 0.299 +
        pixels.data[offset + 1] * 0.587 +
        pixels.data[offset + 2] * 0.114;
      const stretched = Math.min(
        255,
        Math.max(0, ((gray - blackPoint) * 255) / (whitePoint - blackPoint)),
      );
      pixels.data[offset] = stretched;
      pixels.data[offset + 1] = stretched;
      pixels.data[offset + 2] = stretched;
    }
    outputContext.putImageData(pixels, 0, 0);

    return (
      (await new Promise<Blob | null>((resolve) =>
        output.toBlob(resolve, "image/png", 1),
      )) ?? file
    );
  } finally {
    bitmap.close();
  }
}

export async function extractReceipt(
  file: File,
  onProgress?: (progress: number) => void,
): Promise<ReceiptExtraction> {
  type TesseractWorker = {
    recognize: (
      image: ReceiptImage,
    ) => Promise<{ data: { text: string; confidence?: number } }>;
    setParameters: (parameters: Record<string, string>) => Promise<void>;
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
  let progressStart = 8;
  let progressSpan = 72;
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
        onProgress(
          Math.round(progressStart + (message.progress ?? 0) * progressSpan),
        );
      }
    },
  });

  try {
    if (workerError) throw workerError;
    onProgress?.(4);
    const enhanced = await enhanceReceiptImage(file);
    onProgress?.(8);
    await worker.setParameters({
      preserve_interword_spaces: "1",
      tessedit_pageseg_mode: "6",
    });

    const enhancedResult = await worker.recognize(enhanced);
    const enhancedExtraction = parseReceiptText(enhancedResult.data.text);
    const candidates = [
      {
        extraction: enhancedExtraction,
        ocrConfidence: enhancedResult.data.confidence ?? 0,
      },
    ];

    if (
      enhancedExtraction.confidence < 70 ||
      (enhancedResult.data.confidence ?? 0) < 58
    ) {
      progressStart = 80;
      progressSpan = 20;
      const originalResult = await worker.recognize(file);
      candidates.push({
        extraction: parseReceiptText(originalResult.data.text),
        ocrConfidence: originalResult.data.confidence ?? 0,
      });
    }

    const best = candidates.sort((left, right) => {
      const leftScore =
        left.extraction.confidence * 0.78 + left.ocrConfidence * 0.22;
      const rightScore =
        right.extraction.confidence * 0.78 + right.ocrConfidence * 0.22;
      return rightScore - leftScore;
    })[0];

    onProgress?.(100);
    return {
      ...best.extraction,
      confidence: Math.min(
        96,
        Math.max(
          0,
          Math.round(
            best.extraction.confidence * 0.78 +
              best.ocrConfidence * 0.22,
          ),
        ),
      ),
    };
  } finally {
    await worker.terminate();
  }
}
