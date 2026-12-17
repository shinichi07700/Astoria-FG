import type { Brand } from "./store/types";

export function brandCustomerIds(brand: Pick<Brand, "customerId" | "customerIds">): string[] {
  const ids = Array.isArray(brand.customerIds) ? brand.customerIds.map(String).filter(Boolean) : [];
  if (ids.length) return [...new Set(ids)];
  return brand.customerId ? [String(brand.customerId)] : [];
}

export function brandsForCustomer(brands: Brand[], customerId: string): Brand[] {
  return brands.filter((b) => brandCustomerIds(b).includes(customerId));
}
