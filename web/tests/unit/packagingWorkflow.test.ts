// @vitest-environment node
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";

type Node = { name: string; parameters: { jsCode?: string }; type: string };

function workflow() {
  return JSON.parse(readFileSync(resolve("../integrations/n8n/packaging-ocr.workflow.json"), "utf8")) as {
    nodes: Node[];
    connections: Record<string, unknown>;
    active: boolean;
  };
}

function execute(name: string, json: Record<string, unknown>) {
  const node = workflow().nodes.find((n) => n.name === name)!;
  return runInNewContext(`(function() { ${node.parameters.jsCode} })()`, {
    $input: { all: () => [{ json }] },
    $: () => ({ first: () => ({ binary: { file: { fileName: "CFPSBA-001-03.pdf" } } }) }),
  }) as {
    json: {
      ok: boolean;
      error?: string;
      document: { fileName: string };
      warnings: string[];
      packaging: {
        code: string;
        fpsDocNo: string;
        revisi: number | null;
        volumeMl: number | null;
        variants: { name: string; na: string }[];
        lines: { name: string; qty: number; isContainer: boolean }[];
      };
    };
  }[];
}

describe("packaging FPS n8n workflow", () => {
  it("returns the normalized FPS envelope preserving revision 0 and variants", () => {
    const out = execute("Normalize Response", {
      text: JSON.stringify({
        code: "10040300",
        fpsDocNo: "CFPSBA-001-00",
        productName: "Rapunzel Serum",
        revisi: 0,
        volumeMl: 6,
        variants: [{ name: "Original", na: "NA18241200123" }],
        lines: [{ name: "Botol 6 mL", qty: 1, supportedBy: "Customer", isContainer: true }],
      }),
    })[0].json;
    expect(out.ok).toBe(true);
    expect(out.document.fileName).toBe("CFPSBA-001-03.pdf");
    expect(out.packaging.code).toBe("10040300");
    expect(out.packaging.revisi).toBe(0);
    expect(out.packaging.variants).toEqual([{ name: "Original", na: "NA18241200123" }]);
    expect(out.packaging.lines[0]).toMatchObject({ name: "Botol 6 mL", qty: 1, isContainer: true });
  });

  it("strips markdown JSON fences and rejects malformed responses", () => {
    const fenced = execute("Normalize Response", { text: '```json\n{"code":"10040300","productName":"Serum","volumeMl":6}\n```' })[0].json;
    expect(fenced.ok).toBe(true);
    for (const text of ["not json", "null", "[]"]) {
      const bad = execute("Normalize Response", { text })[0].json;
      expect(bad.ok).toBe(false);
      expect(bad.error).toContain("valid FPS Packaging JSON");
    }
  });

  it("warns when NO FG 8-digit code or volume is missing without inventing values", () => {
    const out = execute("Normalize Response", {
      text: JSON.stringify({ fpsDocNo: "CFPSDO-01-01", productName: "SASC Liquid Blush" }),
    })[0].json;
    expect(out.ok).toBe(true);
    expect(out.packaging.code).toBe("");
    expect(out.packaging.volumeMl).toBeNull();
    expect(out.warnings.join(" ")).toContain("8-digit Packaging Code");
    expect(out.warnings.join(" ")).toContain("Netto volume");
  });

  it("returns errors for scanned PDFs and upstream failures", () => {
    expect(execute("Build Error Response", {})[0].json.error).toContain("scanned PDF");
    expect(execute("Build Error Response", { error: { message: "corrupt PDF" } })[0].json.error).toContain("corrupt PDF");
  });

  it("is delivered inactive and every connection points to an existing node", () => {
    const w = workflow();
    expect(w.active).toBe(false);
    const names = new Set(w.nodes.map((n) => n.name));
    for (const [source, channels] of Object.entries(w.connections)) {
      expect(names.has(source)).toBe(true);
      for (const outputs of Object.values(channels as Record<string, { node: string }[][]>)) {
        for (const output of outputs) {
          for (const target of output) expect(names.has(target.node)).toBe(true);
        }
      }
    }
  });
});
