"""Idempotent CLI script to seed the default UCI Online Retail dataset into MySQL.

Usage:
    python seed_mysql.py
    python seed_mysql.py --force
"""

from __future__ import annotations

import argparse
import json
import os
import sys
from pathlib import Path
from urllib.parse import urlparse

import joblib
import numpy as np
import pandas as pd
from dotenv import load_dotenv
from sqlalchemy import create_engine, text

from ml_utils import FEATURES, add_derived
from db import (
    Base,
    CustomerSegmentRow,
    DatasetRow,
    FlaggedRecordRow,
    InvoiceRow,
    ProductSummaryRow,
    init_engine,
)

load_dotenv()

BASE_DIR = Path(__file__).resolve().parent
DATA_DIR = BASE_DIR / "data"


def ensure_mysql_database(db_url: str) -> None:
    """Create the target MySQL database if it does not already exist."""
    if not db_url.startswith("mysql"):
        return
    parsed = urlparse(db_url)
    db_name = parsed.path.lstrip("/")
    if not db_name:
        return
    server_url = db_url.rsplit("/", 1)[0] + "/"
    eng = create_engine(server_url, future=True)
    with eng.begin() as conn:
        conn.execute(
            text(
                f"CREATE DATABASE IF NOT EXISTS `{db_name}` "
                "CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci"
            )
        )
    eng.dispose()


def bulk_insert_df(engine, table_name: str, df: pd.DataFrame, chunksize: int = 5000) -> None:
    if df.empty:
        return
    df.to_sql(table_name, con=engine, if_exists="append", index=False, chunksize=chunksize, method="multi")


def seed_default_dataset(force: bool = False) -> None:
    db_url = os.getenv("DATABASE_URL", "").strip()
    if not db_url:
        print("ERROR: DATABASE_URL is not set. Create .env from .env.example first.")
        sys.exit(1)

    ensure_mysql_database(db_url)
    engine = init_engine(db_url)
    if engine is None:
        print("ERROR: Could not connect to MySQL with DATABASE_URL.")
        sys.exit(1)

    Base.metadata.create_all(bind=engine)

    with engine.begin() as conn:
        exists = conn.execute(text("SELECT id FROM datasets WHERE id = 'default'")).fetchone()
        if exists and not force:
            print("Default dataset already seeded in MySQL. Use --force to re-seed.")
            return
        if exists and force:
            conn.execute(text("DELETE FROM datasets WHERE id = 'default'"))
            print("Removed existing 'default' dataset for re-seeding.")

    print("Reading CSV artifacts from data/...")
    flagged = pd.read_csv(DATA_DIR / "flagged_records.csv", dtype={"CustomerID": str, "InvoiceNo": str}).fillna("")
    customers = pd.read_csv(DATA_DIR / "customer_summary.csv", dtype={"CustomerID": str})
    products = pd.read_csv(DATA_DIR / "product_summary.csv").fillna("")
    monthly = pd.read_csv(DATA_DIR / "monthly_returns.csv")
    countries = pd.read_csv(DATA_DIR / "country_returns.csv")
    invoices = pd.read_csv(DATA_DIR / "invoice_data.csv", dtype={"InvoiceNo": str})
    segment_summary = pd.read_csv(DATA_DIR / "segment_summary.csv")
    segment_points = pd.read_csv(DATA_DIR / "customer_segments.csv", dtype={"CustomerID": str})
    anomalies = pd.read_csv(DATA_DIR / "anomalies.csv", dtype={"CustomerID": str}).fillna("")
    model_info = json.loads((DATA_DIR / "model_info.json").read_text(encoding="utf-8"))
    cancel_bundle = joblib.load(DATA_DIR / "cancellation_model.pkl")

    # Pre-score invoices & merge onto flagged_records
    pipeline = cancel_bundle["pipeline"]
    threshold = float(cancel_bundle["threshold"])
    features = cancel_bundle.get("features", FEATURES)
    inv_scored = invoices.copy()
    inv_scored["InvoiceNo"] = inv_scored["InvoiceNo"].astype(str)
    probs = pipeline.predict_proba(add_derived(inv_scored)[features])[:, 1]
    inv_scored["cancel_probability"] = np.round(probs, 4)
    inv_scored["risk_level"] = pd.cut(
        probs,
        bins=[-0.001, threshold * 0.5, threshold, 1.001],
        labels=["Low", "Medium", "High"],
    ).astype(str)

    score_map = inv_scored[["InvoiceNo", "cancel_probability", "risk_level"]].rename(
        columns={"cancel_probability": "cancel_prob", "risk_level": "cancel_risk"}
    ).drop_duplicates(subset=["InvoiceNo"])
    flagged = flagged.merge(score_map, on="InvoiceNo", how="left")
    flagged["cancel_prob"] = flagged["cancel_prob"].fillna(0.0)
    flagged["cancel_risk"] = flagged["cancel_risk"].fillna("Unknown")

    cust_merged = customers.merge(
        segment_points[["CustomerID", "segment", "pc1", "pc2"]],
        on="CustomerID",
        how="left",
    ).fillna({"segment": "Unassigned", "pc1": 0.0, "pc2": 0.0})

    summary_meta = {
        "monthly": monthly.to_dict("records"),
        "countries": countries.to_dict("records"),
        "segment_summary": segment_summary.to_dict("records"),
        "segments_meta": model_info.get("segments", {}),
        "anomalies_meta": model_info.get("anomalies", {}),
        "anomalies_rows": anomalies.head(50).to_dict("records"),
    }

    period = model_info.get("period", {})
    total_inv = int(len(invoices))
    cancellations = int(invoices["is_cancelled"].sum())
    neg_records = int(model_info.get("negative_records", len(flagged)))
    ret_val = float(round(abs(invoices.loc[invoices["is_cancelled"] == 1, "return_value"].sum()), 2)) if "return_value" in invoices.columns else 0.0

    with engine.begin() as conn:
        conn.execute(
            DatasetRow.__table__.insert().values(
                id="default",
                label="UCI Online Retail (Default)",
                filename="Online Retail.csv",
                period_start=str(period.get("start", "")),
                period_end=str(period.get("end", "")),
                total_invoices=total_inv,
                cancellations=cancellations,
                cancellation_rate=round(cancellations / total_inv, 4) if total_inv else 0.0,
                negative_records=neg_records,
                flagged_records=int(len(flagged)),
                return_value=ret_val,
                summary_json=summary_meta,
            )
        )

    # 1. Invoices
    inv_df = pd.DataFrame({
        "dataset_id": "default",
        "invoice_no": inv_scored["InvoiceNo"].astype(str).str[:64],
        "invoice_date": inv_scored["InvoiceDate"].astype(str).str[:32] if "InvoiceDate" in inv_scored else "",
        "country": inv_scored["Country"].astype(str).str[:100] if "Country" in inv_scored else "",
        "line_count": inv_scored.get("line_count", 0).astype(int),
        "unique_products": inv_scored.get("unique_products", 0).astype(int),
        "total_abs_quantity": inv_scored.get("total_abs_quantity", 0).astype(int),
        "average_unit_price": inv_scored.get("average_unit_price", 0.0).astype(float),
        "return_value": inv_scored.get("return_value", 0.0).astype(float) if "return_value" in inv_scored else 0.0,
        "is_cancelled": inv_scored.get("is_cancelled", 0).astype(int),
        "cancel_probability": inv_scored["cancel_probability"].astype(float),
        "risk_level": inv_scored["risk_level"].astype(str).str[:16],
    })
    print(f"Inserting {len(inv_df)} invoices...")
    bulk_insert_df(engine, "invoices", inv_df)

    # 2. Flagged records
    fr_df = pd.DataFrame({
        "dataset_id": "default",
        "invoice_no": flagged["InvoiceNo"].astype(str).str[:64],
        "invoice_date": flagged["InvoiceDate"].astype(str).str[:32],
        "stock_code": flagged["StockCode"].astype(str).str[:64] if "StockCode" in flagged else "",
        "description": flagged["Description"].astype(str).str[:255],
        "quantity": pd.to_numeric(flagged["Quantity"], errors="coerce").fillna(0).astype(int),
        "unit_price": pd.to_numeric(flagged["UnitPrice"], errors="coerce").fillna(0.0).astype(float),
        "customer_id": flagged["CustomerID"].astype(str).str[:64],
        "country": flagged["Country"].astype(str).str[:100],
        "reason": flagged["Reason"].astype(str).str[:64],
        "cancel_prob": flagged["cancel_prob"].astype(float),
        "cancel_risk": flagged["cancel_risk"].astype(str).str[:16],
    })
    print(f"Inserting {len(fr_df)} flagged records...")
    bulk_insert_df(engine, "flagged_records", fr_df)

    # 3. Product summaries
    ps_df = pd.DataFrame({
        "dataset_id": "default",
        "description": products["Description"].astype(str).str[:255],
        "total_records": pd.to_numeric(products["total_records"], errors="coerce").fillna(0).astype(int),
        "total_quantity": pd.to_numeric(products["total_quantity"], errors="coerce").fillna(0).astype(int),
        "negative_records": pd.to_numeric(products["negative_records"], errors="coerce").fillna(0).astype(int),
        "return_rate": pd.to_numeric(products["return_rate"], errors="coerce").fillna(0.0).astype(float),
    })
    print(f"Inserting {len(ps_df)} product summaries...")
    bulk_insert_df(engine, "product_summaries", ps_df)

    # 4. Customer segments
    cs_df = pd.DataFrame({
        "dataset_id": "default",
        "customer_id": cust_merged["CustomerID"].astype(str).str[:64],
        "total_invoices": pd.to_numeric(cust_merged["total_invoices"], errors="coerce").fillna(0).astype(int),
        "total_lines": pd.to_numeric(cust_merged["total_lines"], errors="coerce").fillna(0).astype(int),
        "negative_records": pd.to_numeric(cust_merged["negative_records"], errors="coerce").fillna(0).astype(int),
        "return_rate": pd.to_numeric(cust_merged["return_rate"], errors="coerce").fillna(0.0).astype(float),
        "total_spending": pd.to_numeric(cust_merged["total_spending"], errors="coerce").fillna(0.0).astype(float),
        "segment": cust_merged["segment"].astype(str).str[:64],
        "pc1": pd.to_numeric(cust_merged["pc1"], errors="coerce").fillna(0.0).astype(float),
        "pc2": pd.to_numeric(cust_merged["pc2"], errors="coerce").fillna(0.0).astype(float),
    })
    print(f"Inserting {len(cs_df)} customer segments...")
    bulk_insert_df(engine, "customer_segments", cs_df)

    print("MySQL seeding complete!")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Seed retail_analytics MySQL database")
    parser.add_argument("--force", action="store_true", help="Delete and re-seed default dataset")
    args = parser.parse_args()
    seed_default_dataset(force=args.force)
