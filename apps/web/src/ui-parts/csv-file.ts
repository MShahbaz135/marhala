/** The text of a CSV file, or null when it is a picture, an Excel workbook or another file that only has the wrong name. */
export async function readCsv(file: File): Promise<string | null> {
  const text = await file.text();
  return /[\0\uFFFD]/.test(text.slice(0, 20_000)) ? null : text;
}
