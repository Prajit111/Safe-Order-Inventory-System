package com.ledgerlock.domain;

import java.util.UUID;

public class InsufficientStockException extends RuntimeException {
    private final UUID productId;
    private final int available;
    private final int requested;

    public InsufficientStockException(UUID productId, int available, int requested) {
        super("Insufficient stock for product " + productId + ": available=" + available + ", requested=" + requested);
        this.productId = productId;
        this.available = available;
        this.requested = requested;
    }

    public UUID getProductId() { return productId; }
    public int getAvailable() { return available; }
    public int getRequested() { return requested; }
}
