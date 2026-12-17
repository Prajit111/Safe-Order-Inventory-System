package com.ledgerlock.domain;

import jakarta.persistence.*;
import java.time.OffsetDateTime;
import java.util.UUID;

@Entity
@Table(name = "inventory")
public class Inventory {

    @Id
    @Column(name = "product_id")
    private UUID productId;

    @OneToOne(fetch = FetchType.LAZY)
    @MapsId
    @JoinColumn(name = "product_id")
    private Product product;

    @Column(name = "available_qty", nullable = false)
    private int availableQty;

    @Column(name = "reserved_qty", nullable = false)
    private int reservedQty;

    @Column(name = "reorder_threshold", nullable = false)
    private int reorderThreshold;

    @Version
    @Column(nullable = false)
    private long version;

    @Column(name = "updated_at", nullable = false)
    private OffsetDateTime updatedAt = OffsetDateTime.now();

    protected Inventory() {}

    public Inventory(Product product, int availableQty, int reorderThreshold) {
        this.product = product;
        this.productId = product.getId();
        this.availableQty = availableQty;
        this.reservedQty = 0;
        this.reorderThreshold = reorderThreshold;
        this.updatedAt = OffsetDateTime.now();
    }

    public void reserve(int quantity) {
        if (quantity <= 0) {
            throw new IllegalArgumentException("Quantity must be positive");
        }
        if (this.availableQty < quantity) {
            throw new InsufficientStockException(productId, this.availableQty, quantity);
        }
        this.availableQty -= quantity;
        this.reservedQty += quantity;
        this.updatedAt = OffsetDateTime.now();
    }

    public void restock(int delta) {
        if (delta <= 0) {
            throw new IllegalArgumentException("Restock quantity must be positive");
        }
        this.availableQty += delta;
        this.updatedAt = OffsetDateTime.now();
    }

    public UUID getProductId() { return productId; }
    public Product getProduct() { return product; }
    public int getAvailableQty() { return availableQty; }
    public int getReservedQty() { return reservedQty; }
    public int getReorderThreshold() { return reorderThreshold; }
    public long getVersion() { return version; }
    public OffsetDateTime getUpdatedAt() { return updatedAt; }
}
