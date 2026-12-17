export type OrderStatus = 'PENDING' | 'CONFIRMED' | 'FAILED' | 'CANCELLED';
export type PaymentStatus = 'AUTHORIZED' | 'CAPTURED' | 'FAILED' | 'REFUNDED';
export type LockingMode = 'OPTIMISTIC' | 'PESSIMISTIC_FOR_UPDATE';

export interface ProductRecord {
  id: string;
  ownerId: string;
  sku: string;
  name: string;
  category: string;
  priceCents: number;
  active: boolean;
  createdAtMs: number;
}

export interface InventoryRecord {
  id: string;
  ownerId: string;
  productId: string;
  sku: string;
  availableQty: number;
  reservedQty: number;
  reorderThreshold: number;
  version: number;
  updatedAtMs: number;
}

export interface OrderRecord {
  id: string;
  ownerId: string;
  customerEmail: string;
  idempotencyKey: string;
  status: OrderStatus;
  lockingMode: LockingMode;
  totalCents: number;
  itemCount: number;
  failureReason: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface OrderItemRecord {
  id: string;
  ownerId: string;
  orderId: string;
  productId: string;
  sku: string;
  productName: string;
  quantity: number;
  unitPriceCents: number;
  lineTotalCents: number;
}

export interface PaymentRecord {
  id: string;
  ownerId: string;
  orderId: string;
  amountCents: number;
  status: PaymentStatus;
  providerRef: string;
  failureCode: string;
  createdAtMs: number;
}

export interface PlaceOrderInput {
  customerEmail: string;
  idempotencyKey: string;
  lockingMode: LockingMode;
  simulatePaymentDecline: boolean;
  items: Array<{
    productId: string;
    quantity: number;
  }>;
}

export interface PlaceOrderResult {
  orderId: string;
  idempotencyKey: string;
  status: OrderStatus;
  lockingMode: LockingMode;
  totalCents: number;
  idempotentReplay: boolean;
  paymentRef: string;
  failureReason: string;
  durationMs: number;
}

export interface JavaProjectFile {
  path: string;
  language: string;
  content: string;
}
