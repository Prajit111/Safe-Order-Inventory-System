package com.ledgerlock.api;

import com.ledgerlock.domain.Inventory;
import com.ledgerlock.repository.InventoryRepository;
import jakarta.validation.constraints.Min;
import org.springframework.http.ResponseEntity;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/inventory")
public class InventoryController {

    private final InventoryRepository inventoryRepository;

    public InventoryController(InventoryRepository inventoryRepository) {
        this.inventoryRepository = inventoryRepository;
    }

    public record InventoryView(
        UUID productId,
        String sku,
        String name,
        String category,
        long priceCents,
        int availableQty,
        int reservedQty,
        int reorderThreshold,
        long version
    ) {}

    public record RestockRequest(@Min(1) int delta) {}

    @GetMapping
    @Transactional(readOnly = true)
    public List<InventoryView> listInventory() {
        return inventoryRepository.findAll().stream()
            .map(inv -> new InventoryView(
                inv.getProductId(),
                inv.getProduct().getSku(),
                inv.getProduct().getName(),
                inv.getProduct().getCategory(),
                inv.getProduct().getPriceCents(),
                inv.getAvailableQty(),
                inv.getReservedQty(),
                inv.getReorderThreshold(),
                inv.getVersion()
            ))
            .toList();
    }

    @PostMapping("/{productId}/restock")
    @Transactional
    public ResponseEntity<InventoryView> restock(
        @PathVariable UUID productId,
        @RequestBody RestockRequest request
    ) {
        Inventory inv = inventoryRepository.findByIdForUpdate(productId)
            .orElseThrow(() -> new IllegalArgumentException("Inventory not found: " + productId));
        inv.restock(request.delta());
        inventoryRepository.save(inv);
        return ResponseEntity.ok(new InventoryView(
            inv.getProductId(),
            inv.getProduct().getSku(),
            inv.getProduct().getName(),
            inv.getProduct().getCategory(),
            inv.getProduct().getPriceCents(),
            inv.getAvailableQty(),
            inv.getReservedQty(),
            inv.getReorderThreshold(),
            inv.getVersion()
        ));
    }
}
