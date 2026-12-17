package com.ledgerlock.domain;

import jakarta.persistence.*;
import java.time.OffsetDateTime;
import java.util.UUID;

@Entity
@Table(name = "payments")
public class Payment {

    @Id
    private UUID id;

    @Column(name = "order_id", nullable = false, unique = true)
    private UUID orderId;

    @Column(name = "amount_cents", nullable = false)
    private long amountCents;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 24)
    private PaymentStatus status;

    @Column(name = "provider_ref", nullable = false, length = 128)
    private String providerRef;

    @Column(name = "failure_code", nullable = false, length = 80)
    private String failureCode = "";

    @Column(name = "created_at", nullable = false, updatable = false)
    private OffsetDateTime createdAt = OffsetDateTime.now();

    protected Payment() {}

    public Payment(UUID id, UUID orderId, long amountCents, PaymentStatus status, String providerRef, String failureCode) {
        this.id = id;
        this.orderId = orderId;
        this.amountCents = amountCents;
        this.status = status;
        this.providerRef = providerRef;
        this.failureCode = failureCode == null ? "" : failureCode;
        this.createdAt = OffsetDateTime.now();
    }

    public UUID getId() { return id; }
    public UUID getOrderId() { return orderId; }
    public long getAmountCents() { return amountCents; }
    public PaymentStatus getStatus() { return status; }
    public String getProviderRef() { return providerRef; }
    public String getFailureCode() { return failureCode; }
    public OffsetDateTime getCreatedAt() { return createdAt; }
}
