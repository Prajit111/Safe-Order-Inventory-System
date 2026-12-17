package com.ledgerlock.domain;

import jakarta.persistence.*;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

@Entity
@Table(name = "orders")
public class Order {

    @Id
    private UUID id;

    @Column(name = "customer_email", nullable = false, length = 254)
    private String customerEmail;

    @Column(name = "idempotency_key", nullable = false, unique = true, length = 128)
    private String idempotencyKey;

    @Column(name = "request_hash", nullable = false, length = 128)
    private String requestHash;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 24)
    private OrderStatus status;

    @Enumerated(EnumType.STRING)
    @Column(name = "locking_mode", nullable = false, length = 32)
    private LockingMode lockingMode;

    @Column(name = "total_cents", nullable = false)
    private long totalCents;

    @Column(name = "failure_reason", nullable = false, length = 280)
    private String failureReason = "";

    @OneToMany(mappedBy = "order", cascade = CascadeType.ALL, orphanRemoval = true)
    private List<OrderItem> items = new ArrayList<>();

    @Column(name = "created_at", nullable = false, updatable = false)
    private OffsetDateTime createdAt = OffsetDateTime.now();

    @Column(name = "updated_at", nullable = false)
    private OffsetDateTime updatedAt = OffsetDateTime.now();

    protected Order() {}

    public Order(UUID id, String customerEmail, String idempotencyKey, String requestHash,
                 OrderStatus status, LockingMode lockingMode, long totalCents, String failureReason) {
        this.id = id;
        this.customerEmail = customerEmail;
        this.idempotencyKey = idempotencyKey;
        this.requestHash = requestHash;
        this.status = status;
        this.lockingMode = lockingMode;
        this.totalCents = totalCents;
        this.failureReason = failureReason == null ? "" : failureReason;
        this.createdAt = OffsetDateTime.now();
        this.updatedAt = OffsetDateTime.now();
    }

    public void addItem(OrderItem item) {
        this.items.add(item);
    }

    public UUID getId() { return id; }
    public String getCustomerEmail() { return customerEmail; }
    public String getIdempotencyKey() { return idempotencyKey; }
    public String getRequestHash() { return requestHash; }
    public OrderStatus getStatus() { return status; }
    public LockingMode getLockingMode() { return lockingMode; }
    public long getTotalCents() { return totalCents; }
    public String getFailureReason() { return failureReason; }
    public List<OrderItem> getItems() { return items; }
    public OffsetDateTime getCreatedAt() { return createdAt; }
    public OffsetDateTime getUpdatedAt() { return updatedAt; }
}
