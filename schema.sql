CREATE DATABASE IF NOT EXISTS retail_analytics
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE retail_analytics;

CREATE TABLE IF NOT EXISTS datasets (
    id VARCHAR(64) PRIMARY KEY,
    label VARCHAR(255) NOT NULL,
    filename VARCHAR(255) NOT NULL,
    period_start VARCHAR(32) DEFAULT '',
    period_end VARCHAR(32) DEFAULT '',
    total_invoices INT DEFAULT 0,
    cancellations INT DEFAULT 0,
    cancellation_rate DOUBLE DEFAULT 0.0,
    negative_records INT DEFAULT 0,
    flagged_records INT DEFAULT 0,
    return_value DECIMAL(14, 2) DEFAULT 0.00,
    summary_json JSON NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS invoices (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    dataset_id VARCHAR(64) NOT NULL,
    invoice_no VARCHAR(64) NOT NULL,
    invoice_date VARCHAR(32) DEFAULT '',
    country VARCHAR(100) DEFAULT '',
    line_count INT DEFAULT 0,
    unique_products INT DEFAULT 0,
    total_abs_quantity INT DEFAULT 0,
    average_unit_price DECIMAL(12, 4) DEFAULT 0.0000,
    return_value DECIMAL(14, 2) DEFAULT 0.00,
    is_cancelled TINYINT(1) DEFAULT 0,
    cancel_probability DOUBLE DEFAULT 0.0,
    risk_level VARCHAR(16) DEFAULT 'Low',
    INDEX idx_inv_ds (dataset_id),
    INDEX idx_inv_no (dataset_id, invoice_no),
    INDEX idx_inv_risk (dataset_id, risk_level),
    CONSTRAINT fk_inv_dataset FOREIGN KEY (dataset_id) REFERENCES datasets(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS flagged_records (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    dataset_id VARCHAR(64) NOT NULL,
    invoice_no VARCHAR(64) NOT NULL,
    invoice_date VARCHAR(32) DEFAULT '',
    stock_code VARCHAR(64) DEFAULT '',
    description VARCHAR(255) DEFAULT '',
    quantity INT DEFAULT 0,
    unit_price DECIMAL(12, 4) DEFAULT 0.0000,
    customer_id VARCHAR(64) DEFAULT '',
    country VARCHAR(100) DEFAULT '',
    reason VARCHAR(64) DEFAULT '',
    cancel_prob DOUBLE DEFAULT 0.0,
    cancel_risk VARCHAR(16) DEFAULT 'Unknown',
    INDEX idx_fr_ds (dataset_id),
    INDEX idx_fr_inv (dataset_id, invoice_no),
    INDEX idx_fr_cust (dataset_id, customer_id),
    INDEX idx_fr_country (dataset_id, country),
    INDEX idx_fr_reason (dataset_id, reason),
    INDEX idx_fr_date (dataset_id, invoice_date),
    CONSTRAINT fk_fr_dataset FOREIGN KEY (dataset_id) REFERENCES datasets(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS product_summaries (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    dataset_id VARCHAR(64) NOT NULL,
    description VARCHAR(255) NOT NULL,
    total_records INT DEFAULT 0,
    total_quantity INT DEFAULT 0,
    negative_records INT DEFAULT 0,
    return_rate DOUBLE DEFAULT 0.0,
    INDEX idx_ps_ds (dataset_id),
    INDEX idx_ps_desc (dataset_id, description(120)),
    CONSTRAINT fk_ps_dataset FOREIGN KEY (dataset_id) REFERENCES datasets(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS customer_segments (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    dataset_id VARCHAR(64) NOT NULL,
    customer_id VARCHAR(64) NOT NULL,
    total_invoices INT DEFAULT 0,
    total_lines INT DEFAULT 0,
    negative_records INT DEFAULT 0,
    return_rate DOUBLE DEFAULT 0.0,
    total_spending DECIMAL(14, 2) DEFAULT 0.00,
    segment VARCHAR(64) DEFAULT 'Unassigned',
    pc1 DOUBLE DEFAULT 0.0,
    pc2 DOUBLE DEFAULT 0.0,
    INDEX idx_cs_ds (dataset_id),
    INDEX idx_cs_cust (dataset_id, customer_id),
    CONSTRAINT fk_cs_dataset FOREIGN KEY (dataset_id) REFERENCES datasets(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS prediction_logs (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    model_type VARCHAR(32) NOT NULL,
    input_json JSON NOT NULL,
    probability DOUBLE NOT NULL,
    risk_level VARCHAR(16) NOT NULL,
    flagged TINYINT(1) DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_pl_type_date (model_type, created_at)
);

CREATE TABLE IF NOT EXISTS users (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    username VARCHAR(64) NOT NULL UNIQUE,
    email VARCHAR(120) NOT NULL UNIQUE,
    password_hash VARCHAR(255) NOT NULL,
    role VARCHAR(32) NOT NULL DEFAULT 'Viewer',
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS record_reviews (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    dataset_id VARCHAR(64) NOT NULL,
    invoice_no VARCHAR(64) NOT NULL,
    stock_code VARCHAR(64) DEFAULT '',
    status VARCHAR(32) NOT NULL DEFAULT 'Pending',
    updated_by VARCHAR(64) DEFAULT '',
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uq_rr_item (dataset_id, invoice_no, stock_code)
);
