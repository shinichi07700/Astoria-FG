type InvokeClient = {
  functions: {
    invoke(
      name: string,
      opts: { body: FormData },
    ): Promise<{ data: unknown; error: { message: string } | null }>;
  };
};

export async function importPdf(client: InvokeClient, file: File) {
  const body = new FormData();
  body.append("file", file);
  const { data, error } = await client.functions.invoke("formula-ocr", { body });
  if (error) throw new Error(error.message);
  if (!data) throw new Error("OCR returned no data");
  return data;
}
