import { describe, expect, it } from "vitest";
import { brandCustomerIds, brandsForCustomer } from "../../src/lib/brandOptions";
import type { Brand } from "../../src/lib/store/types";

const brand = (id: string, customerIds: string[], customerId = customerIds[0] ?? ""): Brand =>
  ({ id, name: `${id} Brand`, customerId, customerIds });

describe("brandCustomerIds", () => {
  it("returns the deduplicated customer ids", () => {
    expect(brandCustomerIds(brand("ELV", ["CUST-003", "CUST-024", "CUST-003"]))).toEqual(["CUST-003", "CUST-024"]);
  });

  it("falls back to the legacy single customerId when customerIds is empty", () => {
    expect(brandCustomerIds({ customerId: "CUST-014", customerIds: [] })).toEqual(["CUST-014"]);
    expect(brandCustomerIds({ customerId: "", customerIds: [] })).toEqual([]);
  });

  it("ignores non-array customerIds on legacy records", () => {
    expect(brandCustomerIds({ customerId: "CUST-001", customerIds: undefined as never })).toEqual(["CUST-001"]);
  });
});

describe("brandsForCustomer", () => {
  it("lists every brand linked to the customer, including shared brands", () => {
    const brands = [brand("SKL", ["CUST-005"]), brand("ELV", ["CUST-003", "CUST-024"]), brand("PRP", ["CUST-005"])];
    expect(brandsForCustomer(brands, "CUST-005").map((b) => b.id)).toEqual(["SKL", "PRP"]);
    expect(brandsForCustomer(brands, "CUST-003").map((b) => b.id)).toEqual(["ELV"]);
    expect(brandsForCustomer(brands, "CUST-024").map((b) => b.id)).toEqual(["ELV"]);
    expect(brandsForCustomer(brands, "CUST-999")).toEqual([]);
  });
});
