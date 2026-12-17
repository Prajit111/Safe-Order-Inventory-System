package com.ledgerlock.service;

import com.ledgerlock.domain.LockingMode;
import com.ledgerlock.domain.Order;
import com.ledgerlock.domain.OrderStatus;
import com.ledgerlock.domain.Payment;
import com.ledgerlock.domain.PaymentStatus;
import com.ledgerlock.repository.OrderRepository;
import com.ledgerlock.repository.PaymentRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import java.util.UUID;

@Service
public class OrderAuditService {

    private final OrderRepository orderRepository;
    private final PaymentRepository paymentRepository;

    public OrderAuditService(OrderRepository orderRepository, PaymentRepository paymentRepository) {
        this.orderRepository = orderRepository;
        this.paymentRepository = paymentRepository;
    }

    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public void recordFailedOrder(
        String customerEmail,
        String idempotencyKey,
        String requestHash,
        LockingMode lockingMode,
        long totalCents,
        String failureReason,
        String paymentFailureCode
    ) {
        if (orderRepository.findByIdempotencyKey(idempotencyKey).isPresent()) {
            return;
        }
        UUID orderId = UUID.randomUUID();
        Order failedOrder = new Order(
            orderId,
            customerEmail,
            idempotencyKey,
            requestHash,
            OrderStatus.FAILED,
            lockingMode,
            totalCents,
            failureReason
        );
        orderRepository.save(failedOrder);

        Payment failedPayment = new Payment(
            UUID.randomUUID(),
            orderId,
            totalCents,
            PaymentStatus.FAILED,
            "pay_fail_" + orderId.toString().substring(0, 8),
            paymentFailureCode
        );
        paymentRepository.save(failedPayment);
    }
}
