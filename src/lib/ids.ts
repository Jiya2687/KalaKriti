import { Product, Order } from '../types';

/**
 * Generates a unique, permanent Product ID in the format KK-ART-XXXXXX.
 */
export function generateProductCode(existingCodes: Iterable<string> = []): string {
  const used = new Set<string>();
  for (const code of existingCodes) {
    if (code) used.add(code.toUpperCase());
  }

  for (let attempt = 0; attempt < 100; attempt++) {
    const num = Math.floor(100000 + Math.random() * 900000);
    const candidate = `KK-ART-${num}`;
    if (!used.has(candidate)) {
      return candidate;
    }
  }
  const fallback = Date.now().toString().slice(-6);
  return `KK-ART-${fallback}`;
}

/**
 * Generates a unique, permanent Order ID in the format KK-YYYY-XXXXXX.
 */
export function generateOrderCode(existingCodes: Iterable<string> = []): string {
  const year = new Date().getFullYear();
  const used = new Set<string>();
  for (const code of existingCodes) {
    if (code) used.add(code.toUpperCase());
  }

  for (let attempt = 0; attempt < 100; attempt++) {
    const num = Math.floor(100000 + Math.random() * 900000);
    const candidate = `KK-${year}-${num}`;
    if (!used.has(candidate)) {
      return candidate;
    }
  }
  const fallback = Date.now().toString().slice(-6);
  return `KK-${year}-${fallback}`;
}

/**
 * Deterministically backfills missing productCode on legacy localStorage products
 * without changing existing IDs or regenerating codes once assigned.
 */
export function normalizeLegacyProducts(products: Product[]): { items: Product[]; changed: boolean } {
  let changed = false;
  const used = new Set<string>(
    products.map((p) => p.productCode).filter((c): c is string => Boolean(c))
  );

  const items = products.map((p, index) => {
    if (p.productCode && /^KK-ART-\d+$/i.test(p.productCode)) {
      return p;
    }
    changed = true;
    const digitsSource = (p.id || '').replace(/\D/g, '');
    let candidate =
      digitsSource.length >= 6
        ? `KK-ART-${digitsSource.slice(-6)}`
        : `KK-ART-${String(100000 + index + 1)}`;
    while (used.has(candidate)) {
      candidate = generateProductCode(used);
    }
    used.add(candidate);
    return {
      ...p,
      productCode: candidate,
    };
  });

  return { items, changed };
}

/**
 * Deterministically backfills missing orderCode and item productCodes on legacy orders
 * so existing orders remain stable across page refreshes.
 */
export function normalizeLegacyOrders(
  orders: Order[],
  products: Product[] = []
): { items: Order[]; changed: boolean } {
  let changed = false;
  const used = new Set<string>(
    orders.map((o) => o.orderCode).filter((c): c is string => Boolean(c))
  );
  const productMap = new Map(products.map((p) => [p.id, p]));

  const items = orders.map((o, index) => {
    let orderChanged = false;
    let orderCode = o.orderCode;
    if (!orderCode || !/^KK-\d{4}-\d+$/i.test(orderCode)) {
      orderChanged = true;
      const year = o.createdAt ? new Date(o.createdAt).getFullYear() : new Date().getFullYear();
      const digitsSource = (o.trackingId || o.id || '').replace(/\D/g, '');
      let candidate =
        digitsSource.length >= 6
          ? `KK-${year}-${digitsSource.slice(-6)}`
          : `KK-${year}-${String(500000 + index + 1)}`;
      while (used.has(candidate)) {
        candidate = generateOrderCode(used);
      }
      used.add(candidate);
      orderCode = candidate;
    }

    const updatedItems = (o.items || []).map((item) => {
      if (item.productCode) return item;
      const linked = productMap.get(item.productId);
      if (linked?.productCode) {
        orderChanged = true;
        return { ...item, productCode: linked.productCode };
      }
      return item;
    });

    if (orderChanged) {
      changed = true;
      return {
        ...o,
        orderCode,
        items: updatedItems,
      };
    }
    return o;
  });

  return { items, changed };
}
