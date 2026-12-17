# LedgerLock — Transaction-Safe Order & Inventory System (Java + PostgreSQL)

## Architecture Highlights
- **ACID Transaction Boundaries**: `@Transactional(isolation = Isolation.READ_COMMITTED)` in `OrderService` wraps stock check, reservation, order creation, and payment capture in one atomic database unit of work.
- **Deadlock Prevention**: Line items are deduplicated and sorted canonically by `product_id ASC` before acquiring `SELECT ... FOR UPDATE` row locks (`LockModeType.PESSIMISTIC_WRITE`).
- **Dual Concurrency Modes**: Supports both pessimistic row locking (`SELECT ... FOR UPDATE`) and JPA `@Version` optimistic locking (`ObjectOptimisticLockingFailureException`).
- **Idempotency Keys**: `orders.idempotency_key` carries a `UNIQUE` constraint and SHA-256 `request_hash` verification so retries return the original order (`200 OK`) while payload mismatches return `409 Conflict`.
- **SQL Integrity & Flyway Migrations**: `V1__init_schema.sql` enforces `CHECK` constraints (`available_qty >= 0`, `price_cents > 0`, `line_total_cents = quantity * unit_price_cents`), foreign keys, and partial indexes (`idx_inventory_low_stock`).
- **Failure Audit (`REQUIRES_NEW`)**: `OrderAuditService` records `FAILED` order and payment rows in an independent transaction so rolled-back stock reservations remain auditable.

## Running Locally with Docker
```bash
docker compose up --build
```

## Running Testcontainers Concurrency Suite
```bash
mvn test
```

## REST Endpoints
- `POST /api/orders` (requires `Idempotency-Key` header)
- `GET /api/orders/{orderId}`
- `GET /api/inventory`
- `POST /api/inventory/{productId}/restock`
- `GET /api/reports/low-stock`
- `GET /api/reports/order-totals`
- `GET /api/reports/failed-orders`
