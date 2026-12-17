import {
  collection,
  doc,
  getDocs,
  limit,
  query,
  runTransaction,
  serverTimestamp,
  Timestamp,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db } from './firebase.ts';
import { handleFirestoreError, OperationType } from './errors.ts';
import type {
  InventoryRecord,
  OrderItemRecord,
  OrderRecord,
  PaymentRecord,
  PlaceOrderInput,
  PlaceOrderResult,
  ProductRecord,
} from '../types/ledger.ts';

export class InsufficientStockError extends Error {
  constructor(
    public readonly sku: string,
    public readonly available: number,
    public readonly requested: number,
  ) {
    super(`Insufficient stock for ${sku}: available=${available}, requested=${requested}`);
    this.name = 'InsufficientStockError';
  }
}

export class IdempotencyConflictError extends Error {
  constructor(key: string) {
    super(`Idempotency-Key "${key}" was already used with a different order payload.`);
    this.name = 'IdempotencyConflictError';
  }
}

export class PaymentDeclinedError extends Error {
  constructor(message = 'Payment authorization declined; inventory reservation rolled back.') {
    super(message);
    this.name = 'PaymentDeclinedError';
  }
}

function sanitizeId(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
}

function makeRequestHash(input: PlaceOrderInput): string {
  const canonicalItems = [...input.items]
    .sort((a, b) => a.productId.localeCompare(b.productId))
    .map((i) => `${i.productId}:${i.quantity}`)
    .join(',');
  const raw = `${input.customerEmail.trim().toLowerCase()}|${canonicalItems}`;
  let hash = 2166136261;
  for (let i = 0; i < raw.length; i++) {
    hash ^= raw.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `fnv1a_${(hash >>> 0).toString(16)}`;
}

function toMs(val: unknown): number {
  if (val instanceof Timestamp) return val.toMillis();
  return Date.now();
}

export async function ensureUserProfile(uid: string, email: string, displayName: string): Promise<void> {
  const userRef = doc(db, 'users', uid);
  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(userRef);
      if (!snap.exists()) {
        tx.set(userRef, {
          uid,
          email: email || 'engineer@ledgerlock.local',
          displayName: displayName || 'Backend Engineer',
          createdAt: serverTimestamp(),
        });
      }
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${uid}`);
  }
}

const DEMO_CATALOG = [
  {
    code: '01',
    sku: 'NVME-4TB-GEN5',
    name: 'Enterprise NVMe U.3 4TB Gen5 SSD',
    category: 'Storage',
    priceCents: 64900,
    availableQty: 12,
    reorderThreshold: 5,
  },
  {
    code: '02',
    sku: 'NIC-100G-QSFP',
    name: 'Dual-Port 100GbE QSFP28 SmartNIC',
    category: 'Networking',
    priceCents: 89900,
    availableQty: 4,
    reorderThreshold: 5,
  },
  {
    code: '03',
    sku: 'RAM-128G-ECC',
    name: '128GB DDR5-5600 RDIMM ECC Memory',
    category: 'Compute',
    priceCents: 42500,
    availableQty: 18,
    reorderThreshold: 6,
  },
  {
    code: '04',
    sku: 'GPU-H200-SXM',
    name: 'Tensor Accelerator Module 141GB HBM3e',
    category: 'Accelerators',
    priceCents: 325000,
    availableQty: 1,
    reorderThreshold: 2,
  },
  {
    code: '05',
    sku: 'PSU-1600W-TI',
    name: '1600W Titanium Redundant Server PSU',
    category: 'Power',
    priceCents: 31500,
    availableQty: 9,
    reorderThreshold: 4,
  },
  {
    code: '06',
    sku: 'BMC-TPM-20',
    name: 'Hardware Root-of-Trust TPM 2.0 Module',
    category: 'Security',
    priceCents: 8500,
    availableQty: 2,
    reorderThreshold: 5,
  },
];

export async function seedDemoCatalog(uid: string): Promise<void> {
  const prefix = sanitizeId(uid).slice(0, 12);
  try {
    const batch = writeBatch(db);
    for (const item of DEMO_CATALOG) {
      const productId = `${prefix}_prod_${item.code}`;
      const productRef = doc(db, 'products', productId);
      const invRef = doc(db, 'inventory', productId);
      batch.set(productRef, {
        ownerId: uid,
        sku: item.sku,
        name: item.name,
        category: item.category,
        priceCents: item.priceCents,
        active: true,
        createdAt: serverTimestamp(),
      });
      batch.set(invRef, {
        ownerId: uid,
        productId,
        sku: item.sku,
        availableQty: item.availableQty,
        reservedQty: 0,
        reorderThreshold: item.reorderThreshold,
        version: 0,
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'products');
  }
}

export async function restockInventoryItem(
  uid: string,
  productId: string,
  delta: number,
): Promise<void> {
  const invRef = doc(db, 'inventory', productId);
  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(invRef);
      if (!snap.exists()) {
        throw new Error(`Inventory row ${productId} not found.`);
      }
      const data = snap.data();
      if (data.ownerId !== uid) {
        throw new Error('Unauthorized inventory access.');
      }
      tx.update(invRef, {
        availableQty: Number(data.availableQty) + delta,
        version: Number(data.version) + 1,
        updatedAt: serverTimestamp(),
      });
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `inventory/${productId}`);
  }
}

export async function setInventoryStockExact(
  uid: string,
  productId: string,
  availableQty: number,
): Promise<void> {
  const invRef = doc(db, 'inventory', productId);
  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(invRef);
      if (!snap.exists()) {
        throw new Error(`Inventory row ${productId} not found.`);
      }
      const data = snap.data();
      if (data.ownerId !== uid) {
        throw new Error('Unauthorized inventory access.');
      }
      tx.update(invRef, {
        availableQty,
        version: Number(data.version) + 1,
        updatedAt: serverTimestamp(),
      });
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `inventory/${productId}`);
  }
}

async function recordFailedOrderAudit(
  uid: string,
  input: PlaceOrderInput,
  requestHash: string,
  totalCents: number,
  failureReason: string,
  failureCode: string,
): Promise<string> {
  const prefix = sanitizeId(uid).slice(0, 10);
  const rand = crypto.randomUUID().replace(/-/g, '').slice(0, 12);
  const orderId = `${prefix}_ord_${rand}`;
  const paymentId = `${prefix}_pay_${rand}`;
  const keyDocId = `${prefix}_idem_${sanitizeId(input.idempotencyKey)}`;

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'orders', orderId), {
      ownerId: uid,
      customerEmail: input.customerEmail.trim(),
      idempotencyKey: sanitizeId(input.idempotencyKey),
      status: 'FAILED',
      lockingMode: input.lockingMode,
      totalCents,
      itemCount: input.items.reduce((sum, i) => sum + i.quantity, 0),
      failureReason: failureReason.slice(0, 280),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'payments', paymentId), {
      ownerId: uid,
      orderId,
      amountCents: totalCents,
      status: 'FAILED',
      providerRef: `pay_fail_${rand}`,
      failureCode: failureCode.slice(0, 80),
      createdAt: serverTimestamp(),
    });
    batch.set(doc(db, 'idempotencyKeys', keyDocId), {
      ownerId: uid,
      idempotencyKey: sanitizeId(input.idempotencyKey),
      orderId,
      requestHash,
      status: 'FAILED',
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch {
    // Best-effort audit when duplicate key race already recorded the failure
  }
  return orderId;
}

export async function placeOrderTransactional(
  uid: string,
  input: PlaceOrderInput,
): Promise<PlaceOrderResult> {
  const started = performance.now();
  const cleanKey = sanitizeId(input.idempotencyKey);
  if (cleanKey.length < 4) {
    throw new Error('Idempotency key must be at least 4 alphanumeric characters.');
  }

  const prefix = sanitizeId(uid).slice(0, 10);
  const keyDocId = `${prefix}_idem_${cleanKey}`;
  const requestHash = makeRequestHash(input);

  // Merge duplicate SKUs & sort canonically by productId (deadlock prevention)
  const merged = new Map<string, number>();
  for (const item of input.items) {
    if (item.quantity <= 0) continue;
    merged.set(item.productId, (merged.get(item.productId) ?? 0) + item.quantity);
  }
  const sortedItems = Array.from(merged.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([productId, quantity]) => ({ productId, quantity }));

  if (sortedItems.length === 0) {
    throw new Error('Order must contain at least one item with quantity >= 1.');
  }

  const maxAttempts = input.lockingMode === 'OPTIMISTIC' ? 2 : 5;

  try {
    const result = await runTransaction(
      db,
      async (tx) => {
        const keyRef = doc(db, 'idempotencyKeys', keyDocId);
        const keySnap = await tx.get(keyRef);

        if (keySnap.exists()) {
          const existingKey = keySnap.data();
          if (existingKey.requestHash !== requestHash) {
            throw new IdempotencyConflictError(cleanKey);
          }
          const existingOrderSnap = await tx.get(doc(db, 'orders', existingKey.orderId));
          const orderData = existingOrderSnap.data();
          return {
            orderId: existingKey.orderId as string,
            idempotencyKey: cleanKey,
            status: (orderData?.status ?? existingKey.status) as PlaceOrderResult['status'],
            lockingMode: (orderData?.lockingMode ?? input.lockingMode) as PlaceOrderResult['lockingMode'],
            totalCents: Number(orderData?.totalCents ?? 0),
            idempotentReplay: true,
            paymentRef: 'replayed-from-ledger',
            failureReason: String(orderData?.failureReason ?? ''),
          };
        }

        // Phase 1: Read all products and inventory rows before any writes
        const readStates = await Promise.all(
          sortedItems.map(async (item) => {
            const prodSnap = await tx.get(doc(db, 'products', item.productId));
            const invSnap = await tx.get(doc(db, 'inventory', item.productId));
            if (!prodSnap.exists() || !invSnap.exists()) {
              throw new Error(`Catalog SKU ${item.productId} not found.`);
            }
            return {
              item,
              product: prodSnap.data(),
              inventory: invSnap.data(),
            };
          }),
        );

        let totalCents = 0;
        for (const state of readStates) {
          totalCents += state.item.quantity * Number(state.product.priceCents);
        }

        if (input.simulatePaymentDecline) {
          throw new PaymentDeclinedError();
        }

        for (const state of readStates) {
          const available = Number(state.inventory.availableQty);
          if (available < state.item.quantity) {
            throw new InsufficientStockError(
              String(state.product.sku),
              available,
              state.item.quantity,
            );
          }
        }

        // Phase 2: All invariants passed -> atomic writes
        const rand = crypto.randomUUID().replace(/-/g, '').slice(0, 12);
        const orderId = `${prefix}_ord_${rand}`;
        const paymentId = `${prefix}_pay_${rand}`;
        const providerRef = `pay_${rand}`;

        tx.set(doc(db, 'orders', orderId), {
          ownerId: uid,
          customerEmail: input.customerEmail.trim(),
          idempotencyKey: cleanKey,
          status: 'CONFIRMED',
          lockingMode: input.lockingMode,
          totalCents,
          itemCount: sortedItems.reduce((sum, i) => sum + i.quantity, 0),
          failureReason: '',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        for (let idx = 0; idx < readStates.length; idx++) {
          const state = readStates[idx];
          const invRef = doc(db, 'inventory', state.item.productId);
          tx.update(invRef, {
            availableQty: Number(state.inventory.availableQty) - state.item.quantity,
            reservedQty: Number(state.inventory.reservedQty) + state.item.quantity,
            version: Number(state.inventory.version) + 1,
            updatedAt: serverTimestamp(),
          });

          const itemId = `${orderId}_it_${idx + 1}`;
          const unitPriceCents = Number(state.product.priceCents);
          tx.set(doc(db, 'orders', orderId, 'items', itemId), {
            ownerId: uid,
            orderId,
            productId: state.item.productId,
            sku: String(state.product.sku),
            productName: String(state.product.name),
            quantity: state.item.quantity,
            unitPriceCents,
            lineTotalCents: state.item.quantity * unitPriceCents,
          });
        }

        tx.set(doc(db, 'payments', paymentId), {
          ownerId: uid,
          orderId,
          amountCents: totalCents,
          status: 'CAPTURED',
          providerRef,
          failureCode: '',
          createdAt: serverTimestamp(),
        });

        tx.set(keyRef, {
          ownerId: uid,
          idempotencyKey: cleanKey,
          orderId,
          requestHash,
          status: 'CONFIRMED',
          createdAt: serverTimestamp(),
        });

        return {
          orderId,
          idempotencyKey: cleanKey,
          status: 'CONFIRMED' as const,
          lockingMode: input.lockingMode,
          totalCents,
          idempotentReplay: false,
          paymentRef: providerRef,
          failureReason: '',
        };
      },
      { maxAttempts },
    );

    return {
      ...result,
      durationMs: Math.round(performance.now() - started),
    };
  } catch (err) {
    if (err instanceof InsufficientStockError || err instanceof PaymentDeclinedError) {
      const code = err instanceof InsufficientStockError ? 'INSUFFICIENT_STOCK' : 'CARD_DECLINED';
      await recordFailedOrderAudit(uid, input, requestHash, 0, err.message, code);
      throw err;
    }
    if (err instanceof IdempotencyConflictError) {
      throw err;
    }
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.toLowerCase().includes('permission') || msg.toLowerCase().includes('insufficient')) {
      handleFirestoreError(err, OperationType.WRITE, 'orders');
    }
    throw err;
  }
}

export async function fetchWorkspaceSnapshot(uid: string): Promise<{
  products: ProductRecord[];
  inventory: InventoryRecord[];
  orders: OrderRecord[];
  payments: PaymentRecord[];
}> {
  try {
    const [prodSnap, invSnap, ordSnap, paySnap] = await Promise.all([
      getDocs(query(collection(db, 'products'), where('ownerId', '==', uid), limit(50))),
      getDocs(query(collection(db, 'inventory'), where('ownerId', '==', uid), limit(50))),
      getDocs(query(collection(db, 'orders'), where('ownerId', '==', uid), limit(100))),
      getDocs(query(collection(db, 'payments'), where('ownerId', '==', uid), limit(100))),
    ]);

    const products: ProductRecord[] = prodSnap.docs
      .map((d) => {
        const data = d.data();
        return {
          id: d.id,
          ownerId: String(data.ownerId),
          sku: String(data.sku),
          name: String(data.name),
          category: String(data.category),
          priceCents: Number(data.priceCents),
          active: Boolean(data.active),
          createdAtMs: toMs(data.createdAt),
        };
      })
      .sort((a, b) => a.sku.localeCompare(b.sku));

    const inventory: InventoryRecord[] = invSnap.docs
      .map((d) => {
        const data = d.data();
        return {
          id: d.id,
          ownerId: String(data.ownerId),
          productId: String(data.productId),
          sku: String(data.sku),
          availableQty: Number(data.availableQty),
          reservedQty: Number(data.reservedQty),
          reorderThreshold: Number(data.reorderThreshold),
          version: Number(data.version),
          updatedAtMs: toMs(data.updatedAt),
        };
      })
      .sort((a, b) => a.sku.localeCompare(b.sku));

    const orders: OrderRecord[] = ordSnap.docs
      .map((d) => {
        const data = d.data();
        return {
          id: d.id,
          ownerId: String(data.ownerId),
          customerEmail: String(data.customerEmail),
          idempotencyKey: String(data.idempotencyKey),
          status: data.status as OrderRecord['status'],
          lockingMode: data.lockingMode as OrderRecord['lockingMode'],
          totalCents: Number(data.totalCents),
          itemCount: Number(data.itemCount),
          failureReason: String(data.failureReason ?? ''),
          createdAtMs: toMs(data.createdAt),
          updatedAtMs: toMs(data.updatedAt),
        };
      })
      .sort((a, b) => b.createdAtMs - a.createdAtMs);

    const payments: PaymentRecord[] = paySnap.docs
      .map((d) => {
        const data = d.data();
        return {
          id: d.id,
          ownerId: String(data.ownerId),
          orderId: String(data.orderId),
          amountCents: Number(data.amountCents),
          status: data.status as PaymentRecord['status'],
          providerRef: String(data.providerRef),
          failureCode: String(data.failureCode ?? ''),
          createdAtMs: toMs(data.createdAt),
        };
      })
      .sort((a, b) => b.createdAtMs - a.createdAtMs);

    return { products, inventory, orders, payments };
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'workspace');
  }
}

export async function fetchOrderItems(uid: string, orderId: string): Promise<OrderItemRecord[]> {
  try {
    const itemsSnap = await getDocs(
      query(
        collection(db, 'orders', orderId, 'items'),
        where('ownerId', '==', uid),
        limit(50),
      ),
    );
    return itemsSnap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        ownerId: String(data.ownerId),
        orderId: String(data.orderId),
        productId: String(data.productId),
        sku: String(data.sku),
        productName: String(data.productName),
        quantity: Number(data.quantity),
        unitPriceCents: Number(data.unitPriceCents),
        lineTotalCents: Number(data.lineTotalCents),
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `orders/${orderId}/items`);
  }
}

export async function clearTestOrders(uid: string, orders: OrderRecord[], payments: PaymentRecord[]): Promise<void> {
  try {
    const idempotencySnap = await getDocs(
      query(collection(db, 'idempotencyKeys'), where('ownerId', '==', uid), limit(100)),
    );
    const batch = writeBatch(db);
    for (const o of orders.slice(0, 40)) {
      batch.delete(doc(db, 'orders', o.id));
    }
    for (const p of payments.slice(0, 40)) {
      batch.delete(doc(db, 'payments', p.id));
    }
    for (const k of idempotencySnap.docs.slice(0, 40)) {
      batch.delete(k.ref);
    }
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, 'orders');
  }
}
