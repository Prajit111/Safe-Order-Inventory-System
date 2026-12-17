package com.ledgerlock.repository;

import com.ledgerlock.domain.Inventory;
import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface InventoryRepository extends JpaRepository<Inventory, UUID> {

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT i FROM Inventory i JOIN FETCH i.product WHERE i.productId = :productId")
    Optional<Inventory> findByIdForUpdate(@Param("productId") UUID productId);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT i FROM Inventory i JOIN FETCH i.product WHERE i.productId IN :productIds ORDER BY i.productId ASC")
    List<Inventory> findAllByIdInForUpdateOrdered(@Param("productIds") List<UUID> productIds);

    @Query("SELECT i FROM Inventory i JOIN FETCH i.product WHERE i.productId IN :productIds ORDER BY i.productId ASC")
    List<Inventory> findAllWithProductByIds(@Param("productIds") List<UUID> productIds);
}
