import type { CashInvoice, CashInvoiceItem, ClothingProduct } from '../types/index.ts';

export const MAX_CASH_INVOICES = 20000;

/**
 * Returns the canonical uppercase product code for matching & display.
 */
export function getProductCode(product: ClothingProduct): string {
  return (product.codeNumber || product.sku || '').trim().toUpperCase();
}

/**
 * Normalizes operator-entered code numbers for exact lookup.
 */
export function normalizeCodeInput(input: string): string {
  return input.trim().toUpperCase();
}

/**
 * Checks whether a product code number is unique across the inventory catalog.
 */
export function isProductCodeUnique(
  products: ClothingProduct[],
  codeInput: string,
  excludeProductId?: string
): boolean {
  const normalized = normalizeCodeInput(codeInput);
  if (!normalized) return false;
  return !products.some((p) => {
    if (excludeProductId && p.id === excludeProductId) return false;
    return (
      getProductCode(p) === normalized ||
      (p.sku && p.sku.trim().toUpperCase() === normalized)
    );
  });
}

/**
 * Looks up an inventory item by its unique Product Code Number (or SKU fallback).
 */
export function findProductByCode(
  products: ClothingProduct[],
  codeInput: string
): ClothingProduct | undefined {
  const normalized = normalizeCodeInput(codeInput);
  if (!normalized) return undefined;
  return products.find(
    (p) =>
      getProductCode(p) === normalized ||
      (p.sku && p.sku.trim().toUpperCase() === normalized)
  );
}

/**
 * Auto-reads product description + sale price from inventory and adds/increments it on the invoice.
 */
export function addOrIncrementProductInInvoice(
  currentItems: CashInvoiceItem[],
  product: ClothingProduct,
  soldQty: number = 1
): { items: CashInvoiceItem[]; warning?: string } {
  const cleanQty = Math.max(1, Math.floor(soldQty));
  const code = getProductCode(product);
  const existingIdx = currentItems.findIndex((item) => item.productId === product.id);

  if (existingIdx >= 0) {
    const existing = currentItems[existingIdx];
    const nextQty = existing.soldQuantity + cleanQty;
    if (nextQty > product.stock) {
      const clampedQty = Math.max(existing.soldQuantity, product.stock);
      const updated = [...currentItems];
      updated[existingIdx] = {
        ...existing,
        soldQuantity: clampedQty,
        totalPrice: Math.round(clampedQty * existing.unitSalePrice * 100) / 100,
      };
      return {
        items: updated,
        warning: `Only ${product.stock} unit(s) available in stock for code ${code}.`,
      };
    }

    const updated = [...currentItems];
    updated[existingIdx] = {
      ...existing,
      soldQuantity: nextQty,
      totalPrice: Math.round(nextQty * existing.unitSalePrice * 100) / 100,
    };
    return { items: updated };
  }

  if (product.stock <= 0) {
    return {
      items: currentItems,
      warning: `Product "${product.name}" (Code: ${code}) is currently out of stock (0 units).`,
    };
  }

  const finalQty = Math.min(cleanQty, product.stock);
  const warning =
    cleanQty > product.stock
      ? `Requested ${cleanQty}, added available ${product.stock} unit(s) for code ${code}.`
      : undefined;

  const newItem: CashInvoiceItem = {
    id: `ci-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    productId: product.id,
    codeNumber: code,
    description: product.size ? `${product.name} (${product.size})` : product.name,
    category: product.category,
    size: product.size,
    color: product.color,
    soldQuantity: finalQty,
    unitSalePrice: product.price,
    totalPrice: Math.round(finalQty * product.price * 100) / 100,
  };

  return { items: [...currentItems, newItem], warning };
}

/**
 * Updates sold quantity for an invoice line item while guarding against stock limits.
 */
export function updateCashInvoiceItemQty(
  currentItems: CashInvoiceItem[],
  itemId: string,
  newQty: number,
  availableStock?: number
): { items: CashInvoiceItem[]; warning?: string } {
  const cleanQty = Math.max(1, Math.floor(newQty));
  let warning: string | undefined;
  let finalQty = cleanQty;

  if (typeof availableStock === 'number') {
    if (availableStock <= 0) {
      return {
        items: currentItems,
        warning: 'Product is currently out of stock (0 units available).',
      };
    }
    if (cleanQty > availableStock) {
      finalQty = availableStock;
      warning = `Max available inventory stock is ${availableStock} unit(s).`;
    }
  }

  const updated = currentItems.map((item) => {
    if (item.id !== itemId) return item;
    return {
      ...item,
      soldQuantity: finalQty,
      totalPrice: Math.round(finalQty * item.unitSalePrice * 100) / 100,
    };
  });

  return { items: updated, warning };
}

/**
 * Computes Cash Invoice subtotal, discount, tax, grand total, and change returned.
 */
export function calculateCashTotals(
  items: CashInvoiceItem[],
  discount: number = 0,
  taxRate: number = 0,
  amountTendered?: number
) {
  const subtotal = items.reduce((sum, item) => sum + item.unitSalePrice * item.soldQuantity, 0);
  const cleanDiscount = Math.min(subtotal, Math.max(0, discount));
  const discounted = Math.max(0, subtotal - cleanDiscount);
  const taxAmount = Math.round(discounted * (Math.max(0, taxRate) / 100) * 100) / 100;
  const grandTotal = Math.round((discounted + taxAmount) * 100) / 100;
  const paid = typeof amountTendered === 'number' ? Math.max(0, amountTendered) : grandTotal;
  const changeReturned = Math.max(0, Math.round((paid - grandTotal) * 100) / 100);

  return {
    subtotal: Math.round(subtotal * 100) / 100,
    discount: Math.round(cleanDiscount * 100) / 100,
    taxAmount,
    grandTotal,
    amountTendered: Math.round(paid * 100) / 100,
    changeReturned,
  };
}

/**
 * Syncs inventory stock by deducting sold quantities after an invoice is finalized.
 */
export function deductStockOnSale(
  products: ClothingProduct[],
  items: CashInvoiceItem[]
): ClothingProduct[] {
  const soldByProductId = new Map<string, number>();
  for (const item of items) {
    soldByProductId.set(
      item.productId,
      (soldByProductId.get(item.productId) || 0) + item.soldQuantity
    );
  }

  return products.map((product) => {
    const sold = soldByProductId.get(product.id);
    if (!sold) return product;
    return {
      ...product,
      stock: Math.max(0, product.stock - sold),
    };
  });
}

/**
 * Restores inventory stock if an admin voids/deletes a cash invoice.
 */
export function restoreStockOnVoid(
  products: ClothingProduct[],
  items: CashInvoiceItem[]
): ClothingProduct[] {
  const restoreById = new Map<string, number>();
  for (const item of items) {
    restoreById.set(
      item.productId,
      (restoreById.get(item.productId) || 0) + item.soldQuantity
    );
  }

  return products.map((product) => {
    const restored = restoreById.get(product.id);
    if (!restored) return product;
    return {
      ...product,
      stock: product.stock + restored,
    };
  });
}

/**
 * Generates the next guaranteed unique invoice number (e.g. INV-00001 .. INV-20000).
 */
export function generateCashInvoiceNumber(lastSequenceNumber: number): {
  sequenceNumber: number;
  invoiceNumber: string;
} {
  const nextSeq = Math.max(0, Math.floor(lastSequenceNumber)) + 1;
  return {
    sequenceNumber: nextSeq,
    invoiceNumber: `INV-${nextSeq.toString().padStart(5, '0')}`,
  };
}

/**
 * Searches up to 20,000 stored invoices by Invoice Number (exact match first, then numeric/substring).
 */
export function searchInvoicesByNumber(
  invoices: CashInvoice[],
  query: string
): CashInvoice[] {
  const clean = query.trim().toUpperCase();
  if (!clean) return invoices;

  const exactMatches: CashInvoice[] = [];
  const partialMatches: CashInvoice[] = [];

  for (const inv of invoices) {
    const invNum = inv.invoiceNumber.toUpperCase();
    const seqStr = String(inv.sequenceNumber);
    if (invNum === clean || seqStr === clean) {
      exactMatches.push(inv);
    } else if (
      invNum.includes(clean) ||
      (inv.customerName && inv.customerName.toUpperCase().includes(clean)) ||
      (inv.customerPhone && inv.customerPhone.includes(clean))
    ) {
      partialMatches.push(inv);
    }
  }

  return [...exactMatches, ...partialMatches];
}

/**
 * Enforces the 20,000 stored invoices archive limit while preserving newest invoices first.
 */
export function enforceInvoiceCapacity(
  invoices: CashInvoice[],
  maxCount: number = MAX_CASH_INVOICES
): CashInvoice[] {
  if (invoices.length <= maxCount) return invoices;
  // Assume sorted newest-first; keep the most recent maxCount entries
  const sorted = [...invoices].sort((a, b) => b.sequenceNumber - a.sequenceNumber);
  return sorted.slice(0, maxCount);
}

/**
 * Safely merges local and cloud/restored invoices while guaranteeing unique
 * id, invoiceNumber, and sequenceNumber keys so IndexedDB never hits ConstraintError.
 */
export function mergeCashInvoicesSafely(
  existing: CashInvoice[],
  incoming: CashInvoice[],
  maxCount: number = MAX_CASH_INVOICES
): CashInvoice[] {
  const byId = new Map<string, CashInvoice>();
  const seenNumbers = new Set<string>();
  const seenSeqs = new Set<number>();

  // Combine preferring synced/incoming metadata on exact id collision
  for (const inv of existing) {
    byId.set(inv.id, inv);
  }
  for (const inv of incoming) {
    byId.set(inv.id, inv);
  }

  let maxSeq = 0;
  for (const inv of byId.values()) {
    if (inv.sequenceNumber > maxSeq) maxSeq = inv.sequenceNumber;
  }

  const deduped: CashInvoice[] = [];
  const allCombined = Array.from(byId.values()).sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );

  for (const inv of allCombined) {
    let normalizedNum = (inv.invoiceNumber || '').trim().toUpperCase();
    let seq = inv.sequenceNumber;

    // If two separate devices issued the same sequence/number with different IDs,
    // reassign a fresh sequence & number to the second record instead of throwing ConstraintError.
    if (!normalizedNum || seenNumbers.has(normalizedNum) || seenSeqs.has(seq)) {
      maxSeq += 1;
      seq = maxSeq;
      normalizedNum = `INV-${seq.toString().padStart(5, '0')}`;
    }

    seenNumbers.add(normalizedNum);
    seenSeqs.add(seq);
    deduped.push({
      ...inv,
      sequenceNumber: seq,
      invoiceNumber: normalizedNum,
    });
  }

  const sorted = deduped.sort((a, b) => b.sequenceNumber - a.sequenceNumber);
  return enforceInvoiceCapacity(sorted, maxCount);
}
