package com.ledgerlock.service;

import com.ledgerlock.api.OrderDtos.LineItemRequest;
import com.ledgerlock.api.OrderDtos.OrderItemResponse;
import com.ledgerlock.api.OrderDtos.PlaceOrderRequest;
import com.ledgerlock.api.OrderDtos.PlaceOrderResponse;
import com.ledgerlock.domain.InsufficientStockException;
import com.ledgerlock.domain.Inventory;
import com.ledgerlock.domain.LockingMode;
import com.ledgerlock.domain.Order;
import com.ledgerlock.domain.OrderItem;
import com.ledgerlock.domain.OrderStatus;
import com.ledgerlock.domain.Payment;
import com.ledgerlock.domain.PaymentStatus;
import com.ledgerlock.repository.InventoryRepository;
import com.ledgerlock.repository.OrderRepository;
import com.ledgerlock.repository.PaymentRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.Comparator;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;

@Service
public class OrderService {

    private final InventoryRepository inventoryRepository;
    private final OrderRepository orderRepository;
    private final PaymentRepository paymentRepository;
    private final OrderAuditService orderAuditService;

    public OrderService(
        InventoryRepository inventoryRepository,
        OrderRepository orderRepository,
        PaymentRepository paymentRepository,
        OrderAuditService orderAuditService
    ) {
        this.inventoryRepository = inventoryRepository;
        this.orderRepository = orderRepository;
        this.paymentRepository = paymentRepository;
        this.orderAuditService = orderAuditService;
    }

    public static class IdempotencyConflictException extends RuntimeException {
        public IdempotencyConflictException(String message) { super(message); }
    }

    public static class PaymentDeclinedException extends RuntimeException {
        public PaymentDeclinedException(String message) { super(message); }
    }

    public static class ProductNotFoundException extends RuntimeException {
        public ProductNotFoundException(UUID productId) { super("Product not found: " + productId); }
    }

    @Transactional(isolation = Isolation.READ_COMMITTED)
    public PlaceOrderResponse placeOrder(String idempotencyKey, PlaceOrderRequest request) {
        LockingMode mode = request.lockingMode() != null
            ? request.lockingMode()
            : LockingMode.PESSIMISTIC_FOR_UPDATE;

        String requestHash = hashRequest(request);

        Optional<Order> existing = orderRepository.findByIdempotencyKey(idempotencyKey);
        if (existing.isPresent()) {
            Order prior = existing.get();
            if (!prior.getRequestHash().equals(requestHash)) {
                throw new IdempotencyConflictException(
                    "Idempotency-Key '" + idempotencyKey + "' was already used with a different payload."
                );
            }
            Payment priorPayment = paymentRepository.findByOrderId(prior.getId()).orElse(null);
            return toResponse(prior, priorPayment != null ? priorPayment.getProviderRef() : "", true);
        }

        // Canonical sort by productId eliminates AB-BA deadlocks under concurrent multi-item locks
        List<LineItemRequest> sortedItems = request.items().stream()
            .collect(Collectors.toMap(
                LineItemRequest::productId,
                LineItemRequest::quantity,
                Integer::sum
            ))
            .entrySet().stream()
            .sorted(Map.Entry.comparingByKey())
            .map(e -> new LineItemRequest(e.getKey(), e.getValue()))
            .toList();

        List<UUID> productIds = sortedItems.stream().map(LineItemRequest::productId).toList();

        List<Inventory> lockedInventory = (mode == LockingMode.PESSIMISTIC_FOR_UPDATE)
            ? inventoryRepository.findAllByIdInForUpdateOrdered(productIds)
            : inventoryRepository.findAllWithProductByIds(productIds);

        Map<UUID, Inventory> inventoryMap = lockedInventory.stream()
            .collect(Collectors.toMap(Inventory::getProductId, Function.identity()));

        long totalCents = 0L;
        for (LineItemRequest item : sortedItems) {
            Inventory inv = inventoryMap.get(item.productId());
            if (inv == null) {
                throw new ProductNotFoundException(item.productId());
            }
            totalCents += Math.multiplyExact((long) item.quantity(), inv.getProduct().getPriceCents());
        }

        if (request.simulatePaymentDecline()) {
            orderAuditService.recordFailedOrder(
                request.customerEmail(),
                idempotencyKey,
                requestHash,
                mode,
                totalCents,
                "Payment gateway declined authorization",
                "CARD_DECLINED"
            );
            throw new PaymentDeclinedException("Payment declined by gateway; inventory reservation rolled back.");
        }

        UUID orderId = UUID.randomUUID();
        Order order = new Order(
            orderId,
            request.customerEmail(),
            idempotencyKey,
            requestHash,
            OrderStatus.CONFIRMED,
            mode,
            totalCents,
            ""
        );

        for (LineItemRequest item : sortedItems) {
            Inventory inv = inventoryMap.get(item.productId());
            try {
                inv.reserve(item.quantity());
            } catch (InsufficientStockException ex) {
                orderAuditService.recordFailedOrder(
                    request.customerEmail(),
                    idempotencyKey,
                    requestHash,
                    mode,
                    totalCents,
                    ex.getMessage(),
                    "INSUFFICIENT_STOCK"
                );
                throw ex;
            }
            order.addItem(new OrderItem(
                UUID.randomUUID(),
                order,
                item.productId(),
                item.quantity(),
                inv.getProduct().getPriceCents()
            ));
        }

        inventoryRepository.saveAll(lockedInventory);
        Order savedOrder = orderRepository.save(order);

        String providerRef = "pay_" + UUID.randomUUID().toString().replace("-", "").substring(0, 12);
        Payment payment = new Payment(
            UUID.randomUUID(),
            savedOrder.getId(),
            totalCents,
            PaymentStatus.CAPTURED,
            providerRef,
            ""
        );
        paymentRepository.save(payment);

        return toResponse(savedOrder, providerRef, false);
    }

    @Transactional(readOnly = true)
    public PlaceOrderResponse getOrder(UUID orderId) {
        Order order = orderRepository.findWithItemsById(orderId)
            .orElseThrow(() -> new IllegalArgumentException("Order not found: " + orderId));
        Payment payment = paymentRepository.findByOrderId(orderId).orElse(null);
        return toResponse(order, payment != null ? payment.getProviderRef() : "", false);
    }

    private PlaceOrderResponse toResponse(Order order, String providerRef, boolean replay) {
        List<OrderItemResponse> itemResponses = order.getItems().stream()
            .sorted(Comparator.comparing(OrderItem::getProductId))
            .map(i -> new OrderItemResponse(i.getProductId(), i.getQuantity(), i.getUnitPriceCents(), i.getLineTotalCents()))
            .toList();
        return new PlaceOrderResponse(
            order.getId(),
            order.getIdempotencyKey(),
            order.getStatus(),
            order.getLockingMode(),
            order.getTotalCents(),
            replay,
            providerRef,
            itemResponses,
            order.getCreatedAt()
        );
    }

    private String hashRequest(PlaceOrderRequest request) {
        String canonical = request.customerEmail() + "|" + request.items().stream()
            .sorted(Comparator.comparing(LineItemRequest::productId))
            .map(i -> i.productId() + ":" + i.quantity())
            .collect(Collectors.joining(","));
        try {
            byte[] digest = MessageDigest.getInstance("SHA-256").digest(canonical.getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(digest);
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException("SHA-256 unavailable", e);
        }
    }
}
