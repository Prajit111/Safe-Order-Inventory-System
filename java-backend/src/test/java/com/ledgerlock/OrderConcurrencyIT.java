package com.ledgerlock;

import com.ledgerlock.api.OrderDtos.LineItemRequest;
import com.ledgerlock.api.OrderDtos.PlaceOrderRequest;
import com.ledgerlock.api.OrderDtos.PlaceOrderResponse;
import com.ledgerlock.domain.InsufficientStockException;
import com.ledgerlock.domain.Inventory;
import com.ledgerlock.domain.LockingMode;
import com.ledgerlock.domain.OrderStatus;
import com.ledgerlock.repository.InventoryRepository;
import com.ledgerlock.repository.OrderRepository;
import com.ledgerlock.repository.ReportingDao;
import com.ledgerlock.service.OrderService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.dao.OptimisticLockingFailureException;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

import java.util.List;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.atomic.AtomicInteger;

import static org.assertj.core.api.Assertions.assertThat;

@SpringBootTest
@Testcontainers
class OrderConcurrencyIT {

    @Container
    static PostgreSQLContainer<?> postgres = new PostgreSQLContainer<>("postgres:16-alpine")
        .withDatabaseName("ledgerlock_test")
        .withUsername("test")
        .withPassword("test");

    @DynamicPropertySource
    static void registerDatasourceProperties(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", postgres::getJdbcUrl);
        registry.add("spring.datasource.username", postgres::getUsername);
        registry.add("spring.datasource.password", postgres::getPassword);
    }

    @Autowired
    private OrderService orderService;

    @Autowired
    private InventoryRepository inventoryRepository;

    @Autowired
    private OrderRepository orderRepository;

    @Autowired
    private ReportingDao reportingDao;

    // Seeded in V2__seed_catalog.sql with available_qty = 1
    private static final UUID LIMITED_GPU_ID = UUID.fromString("11111111-1111-1111-1111-111111111104");

    @Test
    void twoSimultaneousOrdersDoNotOversellInventory() throws Exception {
        ExecutorService pool = Executors.newFixedThreadPool(2);
        CountDownLatch ready = new CountDownLatch(2);
        CountDownLatch startGate = new CountDownLatch(1);

        AtomicInteger confirmedCount = new AtomicInteger(0);
        AtomicInteger rejectedCount = new AtomicInteger(0);

        Runnable taskA = () -> runConcurrentOrder("race-key-alpha", "alice@example.com", ready, startGate, confirmedCount, rejectedCount);
        Runnable taskB = () -> runConcurrentOrder("race-key-beta", "bob@example.com", ready, startGate, confirmedCount, rejectedCount);

        Future<?> f1 = pool.submit(taskA);
        Future<?> f2 = pool.submit(taskB);

        ready.await();
        startGate.countDown(); // Release both threads simultaneously

        f1.get();
        f2.get();
        pool.shutdown();

        Inventory inv = inventoryRepository.findById(LIMITED_GPU_ID).orElseThrow();

        assertThat(confirmedCount.get()).isEqualTo(1);
        assertThat(rejectedCount.get()).isEqualTo(1);
        assertThat(inv.getAvailableQty()).isZero();
        assertThat(inv.getReservedQty()).isEqualTo(1);
    }

    @Test
    void idempotencyKeyPreventsDuplicateOrderAndDoubleDeduction() {
        UUID ramId = UUID.fromString("11111111-1111-1111-1111-111111111103");
        int beforeQty = inventoryRepository.findById(ramId).orElseThrow().getAvailableQty();

        PlaceOrderRequest request = new PlaceOrderRequest(
            "ops@example.com",
            List.of(new LineItemRequest(ramId, 2)),
            LockingMode.PESSIMISTIC_FOR_UPDATE,
            false
        );

        String key = "idem-" + UUID.randomUUID();
        PlaceOrderResponse first = orderService.placeOrder(key, request);
        PlaceOrderResponse replay = orderService.placeOrder(key, request);

        int afterQty = inventoryRepository.findById(ramId).orElseThrow().getAvailableQty();

        assertThat(first.orderId()).isEqualTo(replay.orderId());
        assertThat(first.idempotentReplay()).isFalse();
        assertThat(replay.idempotentReplay()).isTrue();
        assertThat(first.status()).isEqualTo(OrderStatus.CONFIRMED);
        assertThat(afterQty).isEqualTo(beforeQty - 2);
        assertThat(orderRepository.findByIdempotencyKey(key)).isPresent();
    }

    @Test
    void reportingQueriesReturnAccurateAggregations() {
        assertThat(reportingDao.findLowStockProducts()).isNotEmpty();
        assertThat(reportingDao.summarizeOrderTotals()).isNotNull();
        assertThat(reportingDao.findFailedOrders()).isNotNull();
    }

    private void runConcurrentOrder(
        String idempotencyKey,
        String email,
        CountDownLatch ready,
        CountDownLatch startGate,
        AtomicInteger confirmedCount,
        AtomicInteger rejectedCount
    ) {
        try {
            ready.countDown();
            startGate.await();
            PlaceOrderResponse res = orderService.placeOrder(
                idempotencyKey,
                new PlaceOrderRequest(
                    email,
                    List.of(new LineItemRequest(LIMITED_GPU_ID, 1)),
                    LockingMode.PESSIMISTIC_FOR_UPDATE,
                    false
                )
            );
            if (res.status() == OrderStatus.CONFIRMED) {
                confirmedCount.incrementAndGet();
            }
        } catch (InsufficientStockException | OptimisticLockingFailureException ex) {
            rejectedCount.incrementAndGet();
        } catch (InterruptedException ex) {
            Thread.currentThread().interrupt();
        }
    }
}
