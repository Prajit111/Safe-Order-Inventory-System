package com.ledgerlock.api;

import com.ledgerlock.domain.LockingMode;
import com.ledgerlock.domain.OrderStatus;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;

public final class OrderDtos {

    private OrderDtos() {}

    public record LineItemRequest(
        @NotNull UUID productId,
        @Min(1) int quantity
    ) {}

    public record PlaceOrderRequest(
        @NotBlank @Email String customerEmail,
        @NotEmpty @Valid List<LineItemRequest> items,
        LockingMode lockingMode,
        boolean simulatePaymentDecline
    ) {}

    public record OrderItemResponse(
        UUID productId,
        int quantity,
        long unitPriceCents,
        long lineTotalCents
    ) {}

    public record PlaceOrderResponse(
        UUID orderId,
        String idempotencyKey,
        OrderStatus status,
        LockingMode lockingMode,
        long totalCents,
        boolean idempotentReplay,
        String paymentRef,
        List<OrderItemResponse> items,
        OffsetDateTime createdAt
    ) {}
}
