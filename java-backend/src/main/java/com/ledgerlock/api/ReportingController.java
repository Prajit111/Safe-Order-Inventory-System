package com.ledgerlock.api;

import com.ledgerlock.repository.ReportingDao;
import com.ledgerlock.repository.ReportingDao.FailedOrderRow;
import com.ledgerlock.repository.ReportingDao.LowStockRow;
import com.ledgerlock.repository.ReportingDao.OrderTotalsRow;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import java.util.List;

@RestController
@RequestMapping("/api/reports")
public class ReportingController {

    private final ReportingDao reportingDao;

    public ReportingController(ReportingDao reportingDao) {
        this.reportingDao = reportingDao;
    }

    @GetMapping("/low-stock")
    public List<LowStockRow> lowStock() {
        return reportingDao.findLowStockProducts();
    }

    @GetMapping("/order-totals")
    public List<OrderTotalsRow> orderTotals() {
        return reportingDao.summarizeOrderTotals();
    }

    @GetMapping("/failed-orders")
    public List<FailedOrderRow> failedOrders() {
        return reportingDao.findFailedOrders();
    }
}
