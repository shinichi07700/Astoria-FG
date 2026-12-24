import type { Bom, BomItem, Brand, Customer, Db, Fg, Formula, Material, Mixer, Packaging } from "./types";
import { DEFAULT_SALES_REPS } from "../salesOptions";

function mat(code: string, name: string, category: string, unit: string, stockQty: number, supplier = "", stocked = true): Material {
  return { code, name, category, unit, stockQty, stocked, supplier, supplierId: "", moq: 0, leadDays: 0, supplierLinks: [], sediaan: "", appearance: "", remark: "" };
}

function fg(brand: string, app: string, form: string, seq: number, size: string, rev: number, netto: number, oldFfs: string, oldFps: string, desc: string, na: string, exp: string, disc: boolean, user: string, time: string): Fg {
  const code = brand + app + form + String(seq).padStart(3, "0") + size + String(rev).padStart(2, "0");
  return {
    id: code, ffs: oldFfs, fps: oldFps, deskripsi: desc,
    brandId: brand, formulaId: oldFfs, packagingId: oldFps,
    app, form, seq, sizeLetter: size, nettoMl: netto, rev,
    legacyCode: `${oldFfs}-${oldFps}`,
    kodeNA: na, tglExpire: exp, discontinue: disc,
    diubahOleh: user, waktuUpdate: time, kodeFG: code, status: "",
  };
}

const materials: Material[] = [
  /* Raw materials (formula / bulk) - sample composition. */
  mat("RM-1001", "Aqua (Demineralized Water)", "RM-INT", "gr", 850, "Local supplier"),
  mat("RM-1002", "Glycerin USP", "RM-INT", "gr", 120, "Local supplier"),
  mat("RM-1003", "Niacinamide PC", "RM-IMP", "gr", 25, "Imported"),
  mat("RM-1004", "Propylene Glycol", "RM-INT", "gr", 60, "Local supplier"),
  mat("RM-1005", "Phenoxyethanol & Ethylhexylglycerin", "RM-IMP", "gr", 18, "Imported"),
  mat("RM-1006", "Allantoin", "RM-IMP", "gr", 6, "Imported"),
  mat("RM-1007", "Disodium EDTA", "RM-IMP", "gr", 4, "Imported"),
  mat("RM-1008", "Citric Acid Anhydrous", "RM-INT", "gr", 3, "Local supplier"),
  mat("RM-1009", "Parfum / Fragrance", "RM-IMP", "gr", 2.5, "Imported"),
  /* Packaging (kemas) - from BOM Request 01/020/BoM/VII/2026. */
  mat("30200001", "Botol Marieskinlian Glowing Skin Toner 100 ml", "PKG-INT", "pcs", 1200, "Customer"),
  mat("30200002", "Cap Marieskinlian Glowing Skin Toner 100 ml", "PKG-INT", "pcs", 1200, "Customer"),
  mat("30200003", "Inner plug Marieskinlian Glowing Skin Toner 100 ml", "PKG-INT", "pcs", 1150, "Customer"),
  mat("30200004", "Sticker front Marieskinlian Glowing Skin Toner 100 ml", "PKG-INT", "pcs", 0, "Customer"),
  mat("30200005", "Sticker back Marieskinlian Glowing Skin Toner 100 ml", "PKG-INT", "pcs", 980, "Customer"),
  mat("30200006", "Satuan Marieskinlian Glowing Skin Toner 100 ml", "PKG-INT", "pcs", 1000, "Customer"),
  mat("20200001", "Shrink Marieskinlian Glowing Skin Toner 100 ml", "PKG-INT", "pcs", 5000, "Astoria"),
  mat("20010004", "Mbox medium", "PKG-INT", "pcs", 420, "Astoria"),
  mat("20010002", "Lakban 45 cm Clear", "PKG-INT", "pcs", 36, "Astoria"),
];

const fgs: Fg[] = [
  fg("MSL", "SK", "LQ", 1, "A", 1, 100, "TO01MR03", "100200100", "Marieskinlian Glowing Skin Toner 100 ml", "NA18261201001", "2029-06-30", false, "regulatory@astoriaprima.co.id", "2026-07-15 09:12:00"),
  fg("LVR", "CL", "LQ", 1, "A", 1, 100, "FWS01BN01FWB", "10020100", "LOVRA Brightening Facial Wash 100ml", "NA18261203166", "2029-05-18", false, "regulatory@astoriaprima.co.id", "2026-09-02 14:36:02"),
  fg("LVR", "SK", "CR", 1, "A", 1, 30, "DE01RN02DC", "10020200", "LOVRA Brightening Day Cream 30 g", "NA18260105977", "2029-05-19", false, "regulatory@astoriaprima.co.id", "2026-09-02 14:36:05"),
  fg("LBS", "CL", "LQ", 1, "A", 1, 1.5, "TO01LB23RM", "10040100", "LASHBOSS Quick Mascara Remover NOT FOR SALE 1.5ml", "NA101LB23RM", "", true, "regulatory@astoriaprima.co.id", "2026-09-02 15:06:40"),
  fg("LBS", "CL", "LQ", 1, "A", 2, 1.5, "TO01LB23RM", "10040200", "LASHBOSS Quick Mascara Remover 1.5ml", "NA18261201057", "2029-02-18", false, "regulatory@astoriaprima.co.id", "2026-09-02 14:36:09"),
  fg("LBS", "SK", "LQ", 1, "A", 1, 4.5, "SO01LB04", "10040300", "LASHBOSS Rapunzel Serum For Lash And Brow 4.5ml", "NA18251204946", "2028-06-10", false, "regulatory@astoriaprima.co.id", "2026-09-02 14:36:16"),
  fg("LBS", "SK", "LQ", 2, "A", 1, 5, "SH01LS11LES2", "10040400", "LASHBOSS Lash & Brow Essence Serum 5ml", "NA18261205266", "2029-08-02", false, "regulatory@astoriaprima.co.id", "2026-09-02 15:10:00"),
  fg("SKL", "BD", "CR", 1, "A", 1, 60, "DE01SKL02BC", "10050100", "SKINLYFE Skin Bright Body Cream 60ml", "NA18260104990", "2029-04-25", false, "regulatory@astoriaprima.co.id", "2026-09-02 14:36:32"),
  fg("MTR", "SK", "CR", 1, "A", 1, 1000, "DC01MT01W.NT", "10060100", "MUTIARA SKIN Day Cream Brightening 1000g", "NA18260106290", "2029-05-28", false, "regulatory@astoriaprima.co.id", "2026-09-02 14:36:36"),
  fg("DRB", "SN", "CR", 1, "A", 1, 10, "DC01ABC02AG", "10080100", "DR. RIFKANA BEAUTYCARE Suncare For Acne 10g", "NA18250104010", "2028-03-16", false, "regulatory@astoriaprima.co.id", "2026-09-02 14:36:40"),
  fg("BRL", "LP", "LS", 1, "A", 1, 4, "LC01BLO5S", "10110100", "B ERL La Belle Colorstay Lip Velvet Salsa 4g", "NA18261300890", "2029-03-16", false, "regulatory@astoriaprima.co.id", "2026-09-02 14:36:47"),
  fg("SKD", "LP", "LS", 1, "A", 1, 4, "LS03SZ01MAC.A", "10130500", "SKINDOZE Plumpfull! Hydrating Tinted Lip Balm Milkshake 4g", "NA18261300418", "2029-02-08", false, "regulatory@astoriaprima.co.id", "2026-09-02 14:37:31"),
  fg("SKD", "LP", "LS", 2, "A", 1, 4, "STCH-02", "10130800", "SKINDOZE Plumpfull! Hydrating Tinted Lip Balm Rose 4g", "NA18241302403", "2027-10-14", false, "regulatory@astoriaprima.co.id", "2026-09-02 14:37:59"),
  fg("SVS", "LP", "SS", 1, "A", 1, 4, "LT01SS07T02.3", "10160100", "SEVEN SHEPHERD Everlasting Jelly Tint Rosse 4g", "NA18261300341", "2029-01-31", false, "regulatory@astoriaprima.co.id", "2026-09-02 14:38:34"),
  fg("BBY", "FC", "CP", 1, "A", 1, 12, "FB01NS02T", "10170500", "BBYU BELOVED BY YOU Pearl Filter Satin Cushion N01 Oat 12g", "NA18260300561", "2029-05-27", false, "regulatory@astoriaprima.co.id", "2026-09-02 14:39:16"),
  fg("AST", "SK", "LQ", 1, "A", 1, 20, "GC01VP01", "10190100", "ASTORIA Glow Vitamin C Serum 20 ml", "", "", false, "rnd.formula@astoriaprima.co.id", "2026-09-10 08:20:11"),
];

function bomItem(section: "FORMULA" | "KEMAS", code: string, qtyPerUnit: number, qtyPerBatch: number, unit: string, supportedBy: string, lossPct = 0, note = ""): BomItem {
  return { section, materialCode: code, qtyPerUnit, qtyPerBatch, unit, supportedBy, lossPct, pct: 0, note };
}

const boms: Bom[] = [{
  id: "BOM-0001", noBom: "01/020/BoM/VII/2026", fgId: "MSLSKLQ001A01", revision: 0,
  mulaiBerlaku: "2026-07-15", customer: "Marieskinlian", noCustomer: "020",
  bulkCode: "TO01MR03TWB", batchSize: "100 L", batchYield: 1000, status: "Approved",
  formulaId: "TO01MR03", packagingId: "100200100", customerId: "CUST-MSL",
  items: [
    /* A. Formula (bulk) raw materials - per batch of 1000 pcs */
    bomItem("FORMULA", "RM-1001", 0.09, 90, "gr", "Astoria"),
    bomItem("FORMULA", "RM-1002", 0.005, 5, "gr", "Astoria"),
    bomItem("FORMULA", "RM-1003", 0.002, 2, "gr", "Astoria"),
    bomItem("FORMULA", "RM-1004", 0.003, 3, "gr", "Astoria"),
    bomItem("FORMULA", "RM-1005", 0.0008, 0.8, "gr", "Astoria"),
    bomItem("FORMULA", "RM-1006", 0.0002, 0.2, "gr", "Astoria"),
    bomItem("FORMULA", "RM-1007", 0.00005, 0.05, "gr", "Astoria"),
    bomItem("FORMULA", "RM-1008", 0.00002, 0.02, "gr", "Astoria"),
    bomItem("FORMULA", "RM-1009", 0.0003, 0.3, "gr", "Astoria", 5),
    /* B. Kemas (packaging) components - per piece */
    bomItem("KEMAS", "30200001", 1, 1000, "pcs", "Customer"),
    bomItem("KEMAS", "30200002", 1, 1000, "pcs", "Customer"),
    bomItem("KEMAS", "30200003", 1, 1000, "pcs", "Customer"),
    bomItem("KEMAS", "30200004", 1, 1000, "pcs", "Customer", 3),
    bomItem("KEMAS", "30200005", 1, 1000, "pcs", "Customer", 3),
    bomItem("KEMAS", "30200006", 1, 1000, "pcs", "Customer"),
    bomItem("KEMAS", "20200001", 1, 1000, "pcs", "Astoria"),
    bomItem("KEMAS", "20010004", 1 / 60, 1000 / 60, "pcs", "Astoria", 0, "1 mbox per 60 pcs"),
    bomItem("KEMAS", "20010002", 0.002, 2, "pcs", "Astoria", 0, "1 roll per 500 pcs"),
  ],
}];

const mixers: Mixer[] = [
  { id: "MX-HIMIX1000", name: "Himix 1,000 kg", vessel: "Himix", capacityKg: 1000, active: true },
  { id: "MX-DJK500", name: "Double jacket kettle 500 kg", vessel: "Double jacket kettle", capacityKg: 500, active: true },
  { id: "MX-DJK200", name: "Double jacket kettle 200 kg", vessel: "Double jacket kettle", capacityKg: 200, active: true },
];

const BRAND_NAME: Record<string, string> = {
  MSL: "Marieskinlian", LVR: "LOVRA", LBS: "LASHBOSS", SKL: "SKINLYFE", MTR: "MUTIARA",
  DRB: "DR. RIFKANA", BRL: "B ERL", SKD: "SKINDOZE", SVS: "SEVEN SHEPHERD", BBY: "BBYU", AST: "ASTORIA",
};
const APP_NAME: Record<string, string> = {
  EY: "Eye Makeup", FC: "Face Makeup", LP: "Lip Makeup", SK: "Skincare",
  CL: "Cleansers & Makeup Removers", SN: "Sun Care", BD: "Body Care", HC: "Hair Care",
};

export function seed(): Db {
  const customers: Customer[] = [];
  const brands: Brand[] = [];
  const formulas: Formula[] = [];
  const packagings: Packaging[] = [];
  const seenBrand: Record<string, boolean> = {};
  const seenFormula: Record<string, boolean> = {};
  const seenPack: Record<string, boolean> = {};
  fgs.forEach((f) => {
    const cid = `CUST-${f.brandId}`;
    if (!seenBrand[f.brandId]) {
      seenBrand[f.brandId] = true;
      const nm = BRAND_NAME[f.brandId] ?? f.brandId;
      customers.push({ id: cid, name: nm, address: "", pic: "", contact: "", email: "", sales: "", salesIds: [], terms: "Net 30" });
      brands.push({ id: f.brandId, name: nm, customerId: cid, customerIds: [cid] });
    }
    if (!seenFormula[f.ffs]) {
      seenFormula[f.ffs] = true;
      formulas.push({
        id: f.ffs, kategori: APP_NAME[f.app] ?? "", dosageForm: f.form, customerId: cid, bj: 1,
        productName: f.deskripsi, lines: [], urutan: 0, phMin: "", phMax: "", viscosity: "",
        stabTk: "-", stabTkul: "-", stabT50: "-", stabTm: "-", variant: "", pdrNo: "",
        specialHandling: [], formulatorId: "", note: "",
      });
    }
    if (!seenPack[f.fps]) {
      seenPack[f.fps] = true;
      packagings.push({
        id: f.fps, volumeMl: f.nettoMl, revisi: f.rev, customerId: cid, productName: f.deskripsi,
        fillTolPct: 0, urutanVarian: 0, inkjetSyntax: "", note: "", variants: [], container: [],
        machines: [], steps: [], storageTemp: "", mboxQty: 0, fillMinMl: null, fillMaxMl: null, lines: [],
        fpsDocNo: "", docDate: "", bulkStatus: "", sourceDocName: "", printPositions: [],
      });
    }
  });
  return {
    meta: {
      app: "Astoria F/G Master & BOM Suite", version: 1, company: "PT ASTORIA PRIMA",
      user: { name: "PPIC Demo", email: "ppic@astoriaprima.co.id", role: "PPIC" },
      seq: { bom: 1, mr: 0, pr: 0, sim: 0 },
      expWarnDays: 90, lastExpiryAudit: "", fgStatus: {},
    },
    materials, customers, salesReps: DEFAULT_SALES_REPS.map((r) => ({ ...r })), brands, formulas, packagings, fgs, boms, mixers,
    suppliers: [], formulators: [], formulaLab: [], formulaStab: [], formulaMachine: [],
    customerPos: [], customerPoLines: [],
    salesOrders: [], purchaseReqs: [], calloffs: [], workOrdersBulk: [],
    purchaseOrders: [], inventoryLots: [], inventoryTxns: [], stagings: [],
    lineClearances: [], ipcRecords: [], woBulkPhases: [], btipTransfers: [],
    workOrdersPack: [], releases: [], fgReceipts: [], fgTxns: [],
    deliveryOrders: [], deliveryLines: [],
    sims: [], requests: [],
    audit: [{
      ts: "2026-07-15 09:12:00", user: "regulatory@astoriaprima.co.id", role: "Regulatory",
      action: "CREATE", entity: "Master F/G",
      detail: "MSLSKLQ001A01 (Marieskinlian Glowing Skin Toner 100 ml)",
    }],
  };
}
