-- V2__seed_catalog.sql
-- Idempotent seed catalog for local development and integration smoke tests

INSERT INTO products (id, sku, name, category, price_cents, active)
VALUES
    ('11111111-1111-1111-1111-111111111101', 'NVME-4TB-GEN5', 'Enterprise NVMe U.3 4TB Gen5 SSD', 'Storage', 64900, TRUE),
    ('11111111-1111-1111-1111-111111111102', 'NIC-100G-QSFP', 'Dual-Port 100GbE QSFP28 SmartNIC', 'Networking', 89900, TRUE),
    ('11111111-1111-1111-1111-111111111103', 'RAM-128G-ECC',  '128GB DDR5-5600 RDIMM ECC Memory', 'Compute', 42500, TRUE),
    ('11111111-1111-1111-1111-111111111104', 'GPU-H200-SXM',  'Tensor Accelerator Module 141GB HBM3e', 'Accelerators', 325000, TRUE),
    ('11111111-1111-1111-1111-111111111105', 'PSU-1600W-TI',  '1600W Titanium Redundant Server PSU', 'Power', 31500, TRUE),
    ('11111111-1111-1111-1111-111111111106', 'BMC-TPM-20',    'Hardware Root-of-Trust TPM 2.0 Module', 'Security', 8500, TRUE)
ON CONFLICT (sku) DO NOTHING;

INSERT INTO inventory (product_id, available_qty, reserved_qty, reorder_threshold, version)
VALUES
    ('11111111-1111-1111-1111-111111111101', 12, 0, 5, 0),
    ('11111111-1111-1111-1111-111111111102', 4,  0, 5, 0),
    ('11111111-1111-1111-1111-111111111103', 18, 0, 6, 0),
    ('11111111-1111-1111-1111-111111111104', 1,  0, 2, 0),
    ('11111111-1111-1111-1111-111111111105', 9,  0, 4, 0),
    ('11111111-1111-1111-1111-111111111106', 2,  0, 5, 0)
ON CONFLICT (product_id) DO NOTHING;
