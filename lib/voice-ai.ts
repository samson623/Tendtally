export type VoiceRecord = {
  kind: "Care session" | "Mileage" | "Expense";
  title: string;
  detail: string;
  durationMinutes?: number;
  miles?: number;
  amount?: number;
  category?: string;
  recordDate: string;
  startedAt?: string;
  endedAt?: string;
  notes: string;
  source: "voice";
  receiptAttached?: false;
  expenseStatus?: "unreimbursed";
  reimbursedAmount?: 0;
};

function localDate(value: Date) {
  const year = value.getFullYear();
  const month = String(value.getMonth() + 1).padStart(2, "0");
  const day = String(value.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function dateForText(text: string, baseDate: Date) {
  const date = new Date(baseDate);
  if (/\byesterday\b/i.test(text)) date.setDate(date.getDate() - 1);
  return localDate(date);
}

function minutesFromClock(
  hourText: string,
  minuteText: string | undefined,
  periodText: string | undefined,
) {
  let hour = Number(hourText);
  const minute = Number(minuteText ?? 0);
  const period = periodText?.toLowerCase().replaceAll(".", "");
  if (period === "pm" && hour < 12) hour += 12;
  if (period === "am" && hour === 12) hour = 0;
  return hour * 60 + minute;
}

function extractTiming(text: string, recordDate: string) {
  const range = text.match(
    /(?:left|started|from)\s+(?:at\s+)?(\d{1,2})(?::(\d{2}))?\s*(a\.?m\.?|p\.?m\.?)?.*?(?:got back|returned|ended|until|to)\s+(?:at\s+)?(\d{1,2})(?::(\d{2}))?\s*(a\.?m\.?|p\.?m\.?)?/i,
  );
  if (range) {
    const start = minutesFromClock(range[1], range[2], range[3]);
    let end = minutesFromClock(range[4], range[5], range[6] || range[3]);
    if (end <= start) end += 24 * 60;
    const duration = end - start;
    if (duration > 0 && duration <= 24 * 60) {
      const dayStart = new Date(`${recordDate}T00:00:00`);
      return {
        durationMinutes: duration,
        startedAt: new Date(dayStart.getTime() + start * 60_000).toISOString(),
        endedAt: new Date(dayStart.getTime() + end * 60_000).toISOString(),
      };
    }
  }

  const hours = Number(
    text.match(/(\d+(?:\.\d+)?)\s*(?:hours?|hrs?)\b/i)?.[1] ?? 0,
  );
  const minutes = Number(
    text.match(/(\d+)\s*(?:minutes?|mins?)\b/i)?.[1] ?? 0,
  );
  const duration = Math.round(hours * 60) + minutes;
  return {
    durationMinutes:
      duration > 0 && duration <= 24 * 60 ? duration : undefined,
  };
}

function inferCareCategory(text: string) {
  if (/\b(cardiologist|doctor|clinic|appointment|dentist|therapy)\b/i.test(text)) {
    return "Appointment";
  }
  if (/\b(grocery|groceries|shopping|store)\b/i.test(text)) return "Shopping";
  if (/\b(medication|medicine|prescription|pharmacy)\b/i.test(text)) {
    return "Medication pickup";
  }
  if (/\b(cook|cooking|meal|lunch|dinner|breakfast)\b/i.test(text)) {
    return "Meal preparation";
  }
  if (/\b(bath|bathing|dressing|personal care)\b/i.test(text)) {
    return "Personal care";
  }
  if (/\b(paperwork|forms|insurance|phone calls?|administrative)\b/i.test(text)) {
    return "Administrative work";
  }
  if (/\b(repair|maintenance|cleaning|yard|house)\b/i.test(text)) {
    return "Home maintenance";
  }
  if (/\b(drove|drive|transport|ride|trip)\b/i.test(text)) return "Transportation";
  return "Other care";
}

function extractExpense(text: string) {
  const directAmount = text.match(/\$\s*(\d+(?:\.\d{1,2})?)/);
  const paidAmount = text.match(
    /\b(?:paid|spent|cost(?:s|ing)?)\s+(?:about\s+)?(?:\$?\s*)?(\d+(?:\.\d{1,2})?)/i,
  );
  const amount = Number(directAmount?.[1] ?? paidAmount?.[1] ?? 0);
  if (!(amount > 0 && amount < 1_000_000)) return null;

  if (/\bparking\b/i.test(text)) {
    return { amount, title: "Parking", category: "Parking & tolls" };
  }
  if (/\b(grocery|groceries|market)\b/i.test(text)) {
    return { amount, title: "Groceries", category: "Groceries" };
  }
  if (/\b(pharmacy|prescription|medication|medicine)\b/i.test(text)) {
    return { amount, title: "Pharmacy", category: "Personal care" };
  }
  if (/\b(meal|lunch|dinner|breakfast|food)\b/i.test(text)) {
    return { amount, title: "Meal", category: "Meals" };
  }
  return { amount, title: "Care expense", category: "Other" };
}

export function parseVoiceEntry(
  input: string,
  baseDate = new Date(),
): VoiceRecord[] {
  const text = input.trim();
  if (!text) return [];

  const recordDate = dateForText(text, baseDate);
  const timing = extractTiming(text, recordDate);
  const durationMinutes = timing.durationMinutes;
  const milesMatch = text.match(/(\d+(?:\.\d+)?)\s*miles?\b/i);
  const miles = Number(milesMatch?.[1] ?? 0);
  const expense = extractExpense(text);
  const category = inferCareCategory(text);
  const records: VoiceRecord[] = [];

  if (durationMinutes || category !== "Other care" || (!miles && !expense)) {
    records.push({
      kind: "Care session",
      title: category,
      detail: `${durationMinutes ? `${durationMinutes} minutes` : "Voice note"} · AI-assisted entry`,
      durationMinutes,
      recordDate,
      startedAt: timing.startedAt,
      endedAt: timing.endedAt,
      notes: text,
      source: "voice",
    });
  }

  if (miles > 0 && miles <= 5000) {
    records.push({
      kind: "Mileage",
      title:
        category === "Appointment"
          ? "Round trip for appointment"
          : `Caregiving trip · ${category}`,
      detail: `${miles.toFixed(1)} miles · AI-assisted entry`,
      miles,
      recordDate,
      notes: text,
      source: "voice",
    });
  }

  if (expense) {
    records.push({
      kind: "Expense",
      title: expense.title,
      detail: `${expense.category} · No receipt attached · AI-assisted entry`,
      amount: expense.amount,
      category: expense.category,
      recordDate,
      notes: text,
      source: "voice",
      receiptAttached: false,
      expenseStatus: "unreimbursed",
      reimbursedAmount: 0,
    });
  }

  return records;
}
