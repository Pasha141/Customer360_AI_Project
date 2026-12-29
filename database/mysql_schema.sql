-- Customer360 AI — MySQL 8 Relational Schema (InnoDB / UTF8MB4)
-- Compatible with local SQLite mode via database/mysql_compat.py

CREATE TABLE IF NOT EXISTS dataset_imports (
    dataset_id VARCHAR(128) PRIMARY KEY,
    source_name VARCHAR(255) NOT NULL,
    original_rows INT NOT NULL CHECK (original_rows >= 0),
    cleaned_rows INT NOT NULL CHECK (cleaned_rows >= 0),
    column_mapping_json JSON NOT NULL,
    currency_code VARCHAR(16),
    currency_symbol VARCHAR(16) NOT NULL DEFAULT '',
    currency_status VARCHAR(32) NOT NULL DEFAULT 'unset',
    processing_status VARCHAR(32) NOT NULL DEFAULT 'cleaned',
    quality_report_json JSON NOT NULL,
    imported_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS transactions (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    dataset_id VARCHAR(128) NOT NULL,
    customer_id VARCHAR(128) NOT NULL,
    invoice_no VARCHAR(128) NOT NULL,
    invoice_date VARCHAR(32) NOT NULL,
    quantity DOUBLE NOT NULL,
    unit_price DOUBLE NOT NULL,
    stock_code VARCHAR(128),
    description VARCHAR(512),
    category VARCHAR(128),
    city VARCHAR(128),
    state VARCHAR(128),
    country VARCHAR(128),
    payment_method VARCHAR(64),
    discount DOUBLE DEFAULT 0.0,
    currency VARCHAR(16),
    is_cancelled TINYINT(1) NOT NULL DEFAULT 0,
    is_return TINYINT(1) NOT NULL DEFAULT 0,
    line_total DOUBLE NOT NULL,
    INDEX idx_tx_dataset_customer (dataset_id, customer_id),
    INDEX idx_tx_dataset_date (dataset_id, invoice_date),
    INDEX idx_tx_dataset_category (dataset_id, category),
    CONSTRAINT fk_tx_dataset
        FOREIGN KEY (dataset_id) REFERENCES dataset_imports(dataset_id)
        ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS rfm_snapshots (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    dataset_id VARCHAR(128) NOT NULL,
    analysis_date VARCHAR(32) NOT NULL,
    scoring_method VARCHAR(32) NOT NULL,
    customer_id VARCHAR(128) NOT NULL,
    recency INT NOT NULL CHECK (recency >= 0),
    frequency INT NOT NULL CHECK (frequency >= 1),
    monetary DOUBLE NOT NULL,
    r_score TINYINT NOT NULL CHECK (r_score BETWEEN 1 AND 5),
    f_score TINYINT NOT NULL CHECK (f_score BETWEEN 1 AND 5),
    m_score TINYINT NOT NULL CHECK (m_score BETWEEN 1 AND 5),
    rfm_score TINYINT NOT NULL CHECK (rfm_score BETWEEN 3 AND 15),
    rfm_code VARCHAR(8) NOT NULL,
    segment VARCHAR(64) NOT NULL,
    segment_label VARCHAR(128) NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uq_rfm_snapshot (dataset_id, analysis_date, scoring_method, customer_id),
    INDEX idx_rfm_lookup (dataset_id, analysis_date, scoring_method),
    CONSTRAINT fk_rfm_dataset
        FOREIGN KEY (dataset_id) REFERENCES dataset_imports(dataset_id)
        ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS predictive_scores (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    dataset_id VARCHAR(128) NOT NULL,
    customer_id VARCHAR(128) NOT NULL,
    model_name VARCHAR(128) NOT NULL,
    cutoff_date VARCHAR(32) NOT NULL,
    churn_probability DOUBLE NOT NULL,
    churn_risk_tier VARCHAR(32) NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uq_pred_customer (dataset_id, customer_id),
    CONSTRAINT fk_pred_dataset
        FOREIGN KEY (dataset_id) REFERENCES dataset_imports(dataset_id)
        ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS analysis_history (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    dataset_id VARCHAR(128),
    analysis_type VARCHAR(64) NOT NULL,
    source_name VARCHAR(255) NOT NULL,
    record_count INT NOT NULL CHECK (record_count >= 0),
    analysis_date VARCHAR(32),
    scoring_method VARCHAR(32),
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_ah_dataset
        FOREIGN KEY (dataset_id) REFERENCES dataset_imports(dataset_id)
        ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS report_history (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    dataset_id VARCHAR(128),
    report_type VARCHAR(128) NOT NULL,
    export_format VARCHAR(32) NOT NULL,
    row_count INT NOT NULL CHECK (row_count >= 0),
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_rh_dataset
        FOREIGN KEY (dataset_id) REFERENCES dataset_imports(dataset_id)
        ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS app_settings (
    `key` VARCHAR(128) PRIMARY KEY,
    `value` TEXT NOT NULL,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
