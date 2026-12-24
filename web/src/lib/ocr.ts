export type InvokeClient = {
  functions: {
    invoke(
      name: string,
      opts: { body: FormData; headers: Record<string, string> },
    ): Promise<{ data: unknown; error: { message: string } | null }>;
  };
};

export type OcrKind = "formula" | "lab" | "stab" | "machine" | "customerPo" | "packaging";

const TIMEOUT_MSG = "Timed out waiting for the OCR workflow - try again or enter the data manually";

export async function importPdf(
  client: InvokeClient,
  file: File,
  opts: { kind?: OcrKind; timeoutMs?: number } = {},
) {
  if (!/\.pdf$/i.test(String(file?.name || ""))) {
    throw new Error("Only .pdf files are supported - convert the Word document to PDF first");
  }
  if (!file || file.size > 10 * 1024 * 1024) throw new Error("The PDF is larger than 10 MB");

  const kind = opts.kind ?? "formula";
  const timeoutMs = opts.timeoutMs ?? 120_000;
  const body = new FormData();
  body.append("file", file);

  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(TIMEOUT_MSG)), timeoutMs);
  });
  try {
    const { data, error } = await Promise.race([
      client.functions.invoke("formula-ocr", { body, headers: { "x-ocr-kind": kind } }),
      timeout,
    ]);
    if (error) throw new Error(error.message);
    if (!data) throw new Error("OCR returned no data");
    const first = Array.isArray(data) ? data[0] : data;
    const envelope = first && typeof first === "object" && !Array.isArray(first)
      ? first as { ok?: unknown; error?: unknown }
      : null;
    if (!envelope) throw new Error("OCR returned an unexpected response - check the webhook URL");
    if (envelope.ok === false) {
      const msg = typeof envelope.error === "string" ? envelope.error.trim() : "";
      throw new Error(msg || "OCR workflow returned an error");
    }
    if (envelope.ok !== true) {
      throw new Error("OCR returned an unexpected response - check the webhook URL and workflow response mode");
    }
    return data;
  } finally {
    if (timer) clearTimeout(timer);
  }
}
