// Security Rules Verification Specification (Dirty Dozen Adversarial Suite)
// Used to document and validate rule invariants against the Firestore ruleset.

export interface AdversarialCase {
  name: string;
  collectionPath: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  expected: 'PERMISSION_DENIED';
  reason: string;
}

export const DIRTY_DOZEN_CASES: AdversarialCase[] = [
  {
    name: '1. Unauthenticated order read',
    collectionPath: 'orders/order_1',
    operation: 'get',
    expected: 'PERMISSION_DENIED',
    reason: 'request.auth == null fails isSignedIn()',
  },
  {
    name: '2. Unverified email write',
    collectionPath: 'products/prod_1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    reason: 'email_verified == false fails isSignedIn()',
  },
  {
    name: '3. Cross-tenant PII read',
    collectionPath: 'users/victim_uid',
    operation: 'get',
    expected: 'PERMISSION_DENIED',
    reason: 'request.auth.uid != userId fails isOwner(userId)',
  },
  {
    name: '4. Blanket list query without ownerId filter',
    collectionPath: 'orders',
    operation: 'list',
    expected: 'PERMISSION_DENIED',
    reason: 'allow list enforces resource.data.ownerId == request.auth.uid',
  },
  {
    name: '5. Identity spoofing on order create',
    collectionPath: 'orders/order_spoof',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    reason: 'incoming().ownerId != request.auth.uid fails isValidOrder()',
  },
  {
    name: '6. Shadow field injection (Ghost Field)',
    collectionPath: 'products/prod_ghost',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    reason: 'extra key rejected by data.keys().hasOnly(...)',
  },
  {
    name: '7. Negative inventory stock poisoning',
    collectionPath: 'inventory/prod_1',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    reason: 'availableQty < 0 rejected by isValidInventory()',
  },
  {
    name: '8. Optimistic lock version bypass',
    collectionPath: 'inventory/prod_1',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    reason: 'incoming().version != existing().version + 1 rejected',
  },
  {
    name: '9. Path variable ID poisoning',
    collectionPath: 'orders/bad..id$poison',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    reason: 'isValidId() rejects non-alphanumeric-dash-underscore IDs',
  },
  {
    name: '10. Orphaned order item creation',
    collectionPath: 'orders/missing_order/items/item_1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    reason: 'existsAfter(/orders/missing_order) fails atomicity invariant',
  },
  {
    name: '11. Terminal order state rollback',
    collectionPath: 'orders/confirmed_order',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    reason: 'existing().status == PENDING blocks updates once CONFIRMED/FAILED',
  },
  {
    name: '12. Client timestamp spoofing',
    collectionPath: 'orders/order_backdated',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    reason: 'incoming().createdAt != request.time rejected',
  },
];
