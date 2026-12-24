import { describe, expect, it, vi } from "vitest";
import { mapToPackagingDraft } from "../../src/features/packagings/ocrDraft";
import {
  PRINT_POSITION_BUCKET, buildStoragePath, deletePrintPositionImages, formatBytes,
  resolvePrintPositionUrls, uploadPrintPositionImage, validatePrintImage,
  type StorageClientLike,
} from "../../src/features/packagings/printPositionStorage";
import type { Customer, Material } from "../../src/lib/store/types";

const customers: Customer[] = [
  { id: "CUST-001", name: "PT. SASC Beauty Indonesia", address: "", pic: "", contact: "", email: "", sales: "", salesIds: [], terms: "" },
  { id: "CUST-002", name: "PT. Lashboss Indonesia", address: "", pic: "", contact: "", email: "", sales: "", salesIds: [], terms: "" },
];

const materials: Material[] = [
  {
    code: "30200001", name: "Botol Serum 6 mL", category: "PKG-EXT", unit: "pcs",
    stockQty: 0, stocked: true, supplier: "", supplierId: "", moq: 0, leadDays: 0,
    supplierLinks: [], sediaan: "", appearance: "", remark: "",
  },
  {
    code: "30200009", name: "Master Box", category: "PKG-INT", unit: "pcs",
    stockQty: 0, stocked: true, supplier: "", supplierId: "", moq: 0, leadDays: 0,
    supplierLinks: [], sediaan: "", appearance: "", remark: "",
  },
];

describe("mapToPackagingDraft", () => {
  it("maps an FPS payload with 8-digit code, rev 0/3, matched customer and components", () => {
    const res = mapToPackagingDraft([
      {
        ok: true,
        document: { fileName: "CFPSBA-001-03 Rapunzel.pdf" },
        packaging: {
          code: "10040300",
          fpsDocNo: "CFPSBA-001-03",
          docDate: "2025-11-28",
          customer: "Lashboss Indonesia",
          productName: "Rapunzel Serum For Lash And Brow",
          revisi: 3,
          volumeMl: 6,
          fillTolPct: 2,
          fillMinMl: 5.88,
          fillMaxMl: 6.12,
          storageTemp: "Suhu ruang (15-30 C)",
          mboxQty: 200,
          inkjetSyntax: "Exp. MM YYYY / Batch",
          bulkStatus: "Bulk dari Astoria",
          note: "Check applicator torque",
          variants: [{ name: "Original", na: "NA18241200123" }],
          container: ["Botol"],
          lines: [
            { materialCode: "30200001", name: "Botol Serum 6 mL", qty: 1, supportedBy: "Customer", isContainer: true, note: "Clear" },
            { materialCode: "", name: "Wiper 6 mL", qty: 1, supportedBy: "Astoria", isContainer: true, note: "PE" },
            { materialCode: "", name: "Master Box", qty: 0.005, supportedBy: "Astoria", isContainer: false, note: "isi 200 pcs" },
          ],
          machines: ["Filling Semi Auto", "Inkjet Printer"],
          steps: [{ step: "Fill bulk", param: "6 mL ± 2%" }],
        },
        warnings: [],
      },
    ], { customers, materials });

    expect(res.fileName).toBe("CFPSBA-001-03 Rapunzel.pdf");
    expect(res.draft.id).toBe("10040300");
    expect(res.draft.customerId).toBe("CUST-002");
    expect(res.draft.revisi).toBe(3);
    expect(res.draft.sourceDocName).toBe("CFPSBA-001-03 Rapunzel.pdf");
    expect(res.draft.variants).toEqual([{ name: "Original", na: "NA18241200123" }]);
    expect(res.draft.container).toEqual(["Botol", "Botol Serum 6 mL", "Wiper 6 mL"]);
    expect(res.draft.lines).toEqual([
      { materialCode: "30200001", qty: 1, supportedBy: "Customer", note: "Clear" },
      { materialCode: "", qty: 1, supportedBy: "Astoria", note: "Wiper 6 mL · PE" },
      { materialCode: "30200009", qty: 0.005, supportedBy: "Astoria", note: "isi 200 pcs" },
    ]);
    expect(res.warnings.some((w) => w.includes("Wiper 6 mL"))).toBe(true);
    expect(res.warnings.some((w) => w.includes("Print positions"))).toBe(true);
  });

  it("warns on missing 8-digit code, preserves rev 0 and blanks pending BPOM NA", () => {
    const res = mapToPackagingDraft({
      ok: true,
      document: { fileName: "CFPSDO-01-01 SASC.pdf" },
      packaging: {
        code: "",
        fpsDocNo: "CFPSDO-01-01",
        customer: "PT. SASC Beauty Indonesia",
        productName: "SASC Liquid Blush",
        revisi: 0,
        volumeMl: 4.5,
        variants: [
          { name: "01 Coral", na: "NA18241209999" },
          { name: "02 Berry", na: "(NA baru)" },
        ],
        lines: [],
      },
    }, { customers, materials });

    expect(res.draft.id).toBeUndefined();
    expect(res.draft.customerId).toBe("CUST-001");
    expect(res.draft.revisi).toBe(0);
    expect(res.draft.variants).toEqual([
      { name: "01 Coral", na: "NA18241209999" },
      { name: "02 Berry", na: "" },
    ]);
    expect(res.warnings.some((w) => w.includes("8-digit Packaging Code"))).toBe(true);
    expect(res.warnings.some((w) => w.includes("02 Berry"))).toBe(true);
  });

  it("rejects malformed envelopes", () => {
    expect(() => mapToPackagingDraft({ ok: false }, { customers, materials })).toThrow(/valid FPS packaging payload/);
    expect(() => mapToPackagingDraft(null, { customers, materials })).toThrow(/valid FPS packaging payload/);
  });
});

describe("printPositionStorage", () => {
  it("validates image type and 5 MB limit", () => {
    expect(validatePrintImage({ name: "bottom.png", type: "image/png", size: 120_000 })).toBeNull();
    expect(validatePrintImage({ name: "front.jpg", type: "image/jpeg", size: 5 * 1024 * 1024 })).toBeNull();
    expect(validatePrintImage({ name: "sheet.pdf", type: "application/pdf", size: 1000 })).toContain("PNG, JPG, or WebP");
    expect(validatePrintImage({ name: "huge.png", type: "image/png", size: 6 * 1024 * 1024 })).toContain("5 MB");
    expect(formatBytes(512)).toBe("512 B");
    expect(formatBytes(2048)).toBe("2 KB");
    expect(formatBytes(2_500_000)).toBe("2.4 MB");
    expect(buildStoragePath("10040300", { name: "crop.webp", type: "image/webp" })).toMatch(/^10040300\/.+\.webp$/);
  });

  it("uploads, resolves signed URLs and deletes objects in the private bucket", async () => {
    const upload = vi.fn(async (path: string) => ({ data: { path }, error: null }));
    const createSignedUrls = vi.fn(async (paths: string[]) => ({
      data: paths.map((p) => ({ path: p, signedUrl: `https://signed.test/${p}`, error: null })),
      error: null,
    }));
    const remove = vi.fn(async () => ({ error: null }));
    const from = vi.fn(() => ({ upload, createSignedUrls, remove }));
    const client: StorageClientLike = { storage: { from } };

    const file = new File([new Uint8Array([1, 2, 3])], "bottom-sticker.png", { type: "image/png" });
    const uploaded = await uploadPrintPositionImage(client, "10040300", file);
    expect(from).toHaveBeenCalledWith(PRINT_POSITION_BUCKET);
    expect(uploaded.storagePath).toMatch(/^10040300\/.+\.png$/);
    expect(uploaded.fileName).toBe("bottom-sticker.png");

    const urls = await resolvePrintPositionUrls(client, [{ ...uploaded, caption: "Bottom", variant: "" }]);
    expect(urls[uploaded.id]).toBe(`https://signed.test/${uploaded.storagePath}`);

    await deletePrintPositionImages(client, [uploaded.storagePath, ""]);
    expect(remove).toHaveBeenCalledWith([uploaded.storagePath]);
  });
});
