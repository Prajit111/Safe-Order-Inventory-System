package com.ledgerlock.repository;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;

@Repository
public class ReportingDao {

    private final JdbcTemplate jdbcTemplate;

    public ReportingDao(JdbcTemplate jdbcTemplate) {
        this.jdbcTemplate = jdbcTemplate;
    }

    public record LowStockRow(
        UUID productId,
        String sku,
        String name,
        int availableQty,
        int reservedQty,
        int reorderThreshold
    ) {}

    public record OrderTotalsRow(
        String status,
        long orderCount,
        long totalRevenueCents,
        long averageOrderCents
    ) {}

    public record FailedOrderRow(
        UUID orderId,
        String customerEmail,
        String idempotencyKey,
        long totalCents,
        String failureReason,
        OffsetDateTime createdAt
    ) {}

    public List<LowStockRow> findLowStockProducts() {
        String sql = """
            SELECT p.id, p.sku, p.name, i.available_qty, i.reserved_qty, i.reorder_threshold
            FROM inventory i
            JOIN products p ON p.id = i.product_id
            WHERE p.active = TRUE
              AND i.available_qty <= i.reorder_threshold
            ORDER BY i.available_qty ASC, p.sku ASC
            """;
        return jdbcTemplate.query(sql, (rs, rowNum) -> new LowStockRow(
            UUID.fromString(rs.getString("id")),
            rs.getString("sku"),
            rs.getString("name"),
            rs.getInt("available_qty"),
            rs.getInt("reserved_qty"),
            rs.getInt("reorder_threshold")
        ));
    }

    public List<OrderTotalsRow> summarizeOrderTotals() {
        String sql = """
            SELECT status,
                   COUNT(*) AS order_count,
                   COALESCE(SUM(total_cents), 0) AS total_revenue_cents,
                   COALESCE(ROUND(AVG(total_cents))::BIGINT, 0) AS avg_order_cents
            FROM orders
            GROUP BY status
            ORDER BY status ASC
            """;
        return jdbcTemplate.query(sql, (rs, rowNum) -> new OrderTotalsRow(
            rs.getString("status"),
            rs.getLong("order_count"),
            rs.getLong("total_revenue_cents"),
            rs.getLong("avg_order_cents")
        ));
    }

    public List<FailedOrderRow> findFailedOrders() {
        String sql = """
            SELECT id, customer_email, idempotency_key, total_cents, failure_reason, created_at
            FROM orders
            WHERE status = 'FAILED'
            ORDER BY created_at DESC
            LIMIT 100
            """;
        return jdbcTemplate.query(sql, (rs, rowNum) -> new FailedOrderRow(
            UUID.fromString(rs.getString("id")),
            rs.getString("customer_email"),
            rs.getString("idempotency_key"),
            rs.getLong("total_cents"),
            rs.getString("failure_reason"),
            rs.getObject("created_at", OffsetDateTime.class)
        ));
    }
}
