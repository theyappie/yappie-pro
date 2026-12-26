// Small helpers shared by the collector scripts, so each is written once.

/** "1st", "2nd", "3rd", "4th", "11th", "112th", "121st". */
export const ordinal = n => n + (n % 100 >= 11 && n % 100 <= 13 ? "th" : ({ 1: "st", 2: "nd", 3: "rd" })[n % 10] ?? "th");

/** True for a real calendar day written YYYY-MM-DD ("2026-13-45" looks like a day and is not one). */
export const isDay = s => typeof s === "string" && /^\d{4}-\d\d-\d\d$/.test(s) && !Number.isNaN(Date.parse(s + "T00:00:00Z"));
