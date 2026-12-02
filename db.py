"""SQLAlchemy ORM models and MySQL session helpers for retail_analytics."""

from __future__ import annotations

import logging
import os
from datetime import datetime
from typing import Optional

from dotenv import load_dotenv
from sqlalchemy import (
    BigInteger,
    Column,
    DateTime,
    Float,
    ForeignKey,
    Index,
    Integer,
    JSON,
    Numeric,
    String,
    create_engine,
    text,
)
from sqlalchemy.engine import Engine
from sqlalchemy.orm import declarative_base, sessionmaker

load_dotenv()

logger = logging.getLogger("db")

DATABASE_URL = os.getenv("DATABASE_URL", "").strip()

Base = declarative_base()


class DatasetRow(Base):
    __tablename__ = "datasets"

    id = Column(String(64), primary_key=True)
    label = Column(String(255), nullable=False)
    filename = Column(String(255), nullable=False)
    period_start = Column(String(32), default="")
    period_end = Column(String(32), default="")
    total_invoices = Column(Integer, default=0)
    cancellations = Column(Integer, default=0)
    cancellation_rate = Column(Float, default=0.0)
    negative_records = Column(Integer, default=0)
    flagged_records = Column(Integer, default=0)
    return_value = Column(Numeric(14, 2), default=0)
    summary_json = Column(JSON, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)


class InvoiceRow(Base):
    __tablename__ = "invoices"

    id = Column(BigInteger().with_variant(Integer, "sqlite"), primary_key=True, autoincrement=True)
    dataset_id = Column(String(64), ForeignKey("datasets.id", ondelete="CASCADE"), nullable=False, index=True)
    invoice_no = Column(String(64), nullable=False)
    invoice_date = Column(String(32), default="")
    country = Column(String(100), default="")
    line_count = Column(Integer, default=0)
    unique_products = Column(Integer, default=0)
    total_abs_quantity = Column(Integer, default=0)
    average_unit_price = Column(Numeric(12, 4), default=0)
    return_value = Column(Numeric(14, 2), default=0)
    is_cancelled = Column(Integer, default=0)
    cancel_probability = Column(Float, default=0.0)
    risk_level = Column(String(16), default="Low")

    __table_args__ = (
        Index("idx_inv_no", "dataset_id", "invoice_no"),
        Index("idx_inv_risk", "dataset_id", "risk_level"),
    )


class FlaggedRecordRow(Base):
    __tablename__ = "flagged_records"

    id = Column(BigInteger().with_variant(Integer, "sqlite"), primary_key=True, autoincrement=True)
    dataset_id = Column(String(64), ForeignKey("datasets.id", ondelete="CASCADE"), nullable=False, index=True)
    invoice_no = Column(String(64), nullable=False)
    invoice_date = Column(String(32), default="")
    stock_code = Column(String(64), default="")
    description = Column(String(255), default="")
    quantity = Column(Integer, default=0)
    unit_price = Column(Numeric(12, 4), default=0)
    customer_id = Column(String(64), default="")
    country = Column(String(100), default="")
    reason = Column(String(64), default="")
    cancel_prob = Column(Float, default=0.0)
    cancel_risk = Column(String(16), default="Unknown")

    __table_args__ = (
        Index("idx_fr_inv", "dataset_id", "invoice_no"),
        Index("idx_fr_cust", "dataset_id", "customer_id"),
        Index("idx_fr_country", "dataset_id", "country"),
        Index("idx_fr_reason", "dataset_id", "reason"),
        Index("idx_fr_date", "dataset_id", "invoice_date"),
    )


class ProductSummaryRow(Base):
    __tablename__ = "product_summaries"

    id = Column(BigInteger().with_variant(Integer, "sqlite"), primary_key=True, autoincrement=True)
    dataset_id = Column(String(64), ForeignKey("datasets.id", ondelete="CASCADE"), nullable=False, index=True)
    description = Column(String(255), nullable=False)
    total_records = Column(Integer, default=0)
    total_quantity = Column(Integer, default=0)
    negative_records = Column(Integer, default=0)
    return_rate = Column(Float, default=0.0)

    __table_args__ = (
        Index("idx_ps_desc", "dataset_id", "description"),
    )


class CustomerSegmentRow(Base):
    __tablename__ = "customer_segments"

    id = Column(BigInteger().with_variant(Integer, "sqlite"), primary_key=True, autoincrement=True)
    dataset_id = Column(String(64), ForeignKey("datasets.id", ondelete="CASCADE"), nullable=False, index=True)
    customer_id = Column(String(64), nullable=False)
    total_invoices = Column(Integer, default=0)
    total_lines = Column(Integer, default=0)
    negative_records = Column(Integer, default=0)
    return_rate = Column(Float, default=0.0)
    total_spending = Column(Numeric(14, 2), default=0)
    segment = Column(String(64), default="Unassigned")
    pc1 = Column(Float, default=0.0)
    pc2 = Column(Float, default=0.0)

    __table_args__ = (
        Index("idx_cs_cust", "dataset_id", "customer_id"),
    )


class PredictionLogRow(Base):
    __tablename__ = "prediction_logs"

    id = Column(BigInteger().with_variant(Integer, "sqlite"), primary_key=True, autoincrement=True)
    model_type = Column(String(32), nullable=False)
    input_json = Column(JSON, nullable=False)
    probability = Column(Float, nullable=False)
    risk_level = Column(String(16), nullable=False)
    flagged = Column(Integer, default=0)
    created_at = Column(DateTime, default=datetime.utcnow)

    __table_args__ = (
        Index("idx_pl_type_date", "model_type", "created_at"),
    )


engine: Optional[Engine] = None
SessionLocal: Optional[sessionmaker] = None


def init_engine(url: Optional[str] = None) -> Optional[Engine]:
    """Initialize SQLAlchemy engine and create tables if DATABASE_URL is configured."""
    global engine, SessionLocal
    db_url = (url or DATABASE_URL or "").strip()
    if not db_url:
        logger.info("DATABASE_URL not set; running in flat-file/in-memory mode.")
        return None

    connect_args = {"check_same_thread": False} if db_url.startswith("sqlite") else {}
    engine = create_engine(
        db_url,
        pool_pre_ping=True,
        pool_recycle=1800,
        connect_args=connect_args,
        future=True,
    )
    SessionLocal = sessionmaker(bind=engine, autoflush=False, autocommit=False, future=True)

    # Ensure MySQL database exists if using mysql+pymysql
    if db_url.startswith("mysql"):
        try:
            with engine.connect() as conn:
                conn.execute(text("SELECT 1"))
        except Exception as exc:
            logger.warning("MySQL connection check failed (%s); falling back if needed.", exc)
            engine = None
            SessionLocal = None
            return None

    Base.metadata.create_all(bind=engine)
    logger.info("Database initialized successfully.")
    return engine


def get_session():
    """Return a new SQLAlchemy Session if database is active, else None."""
    if SessionLocal is None:
        return None
    return SessionLocal()


def log_prediction(model_type: str, input_payload: dict, probability: float, risk_level: str, flagged: bool) -> None:
    """Persist a live prediction audit row if database is active."""
    sess = get_session()
    if sess is None:
        return
    try:
        sess.add(
            PredictionLogRow(
                model_type=model_type,
                input_json=input_payload,
                probability=float(probability),
                risk_level=str(risk_level),
                flagged=1 if flagged else 0,
            )
        )
        sess.commit()
    except Exception as exc:
        logger.warning("Failed to log prediction: %s", exc)
        sess.rollback()
    finally:
        sess.close()


def persist_upload_dataset_to_db(report_id: str, filename: str, summary: dict, dataset: dict) -> None:
    """Persist an uploaded dataset bundle into MySQL tables if database is active."""
    if engine is None:
        return
    try:
        period = dataset.get("period", {})
        flagged = dataset["flagged"]
        invoices = dataset["invoices"]
        products = dataset["products"]
        cust_merged = dataset["cust_merged"]

        summary_meta = {
            "monthly": dataset["monthly"].to_dict("records"),
            "countries": dataset["countries"].to_dict("records"),
            "segment_summary": dataset["segment_summary"].to_dict("records"),
            "segments_meta": dataset.get("segments_meta", {}),
            "anomalies_meta": dataset.get("anomalies_meta", {}),
        }

        with engine.begin() as conn:
            conn.execute(text("DELETE FROM datasets WHERE id = :id"), {"id": report_id})
            conn.execute(
                DatasetRow.__table__.insert().values(
                    id=report_id,
                    label=f"{filename} ({report_id})",
                    filename=filename,
                    period_start=str(period.get("start", "")),
                    period_end=str(period.get("end", "")),
                    total_invoices=int(summary.get("total_invoices", 0)),
                    cancellations=int(summary.get("high_risk_invoices", 0)),
                    cancellation_rate=float(summary.get("high_risk_invoices", 0) / max(1, summary.get("total_invoices", 1))),
                    negative_records=int(summary.get("flagged_rows", 0)),
                    flagged_records=int(len(flagged)),
                    return_value=float(summary.get("return_value", 0.0)),
                    summary_json=summary_meta,
                )
            )

        import pandas as pd
        if not invoices.empty:
            inv_df = pd.DataFrame({
                "dataset_id": report_id,
                "invoice_no": invoices["InvoiceNo"].astype(str).str[:64],
                "invoice_date": invoices.get("InvoiceDate", "").astype(str).str[:32],
                "country": invoices.get("Country", "").astype(str).str[:100],
                "line_count": pd.to_numeric(invoices.get("line_count", 0), errors="coerce").fillna(0).astype(int),
                "unique_products": pd.to_numeric(invoices.get("unique_products", 0), errors="coerce").fillna(0).astype(int),
                "total_abs_quantity": pd.to_numeric(invoices.get("total_abs_quantity", 0), errors="coerce").fillna(0).astype(int),
                "average_unit_price": pd.to_numeric(invoices.get("average_unit_price", 0), errors="coerce").fillna(0.0).astype(float),
                "return_value": pd.to_numeric(invoices.get("return_value", 0), errors="coerce").fillna(0.0).astype(float),
                "is_cancelled": pd.to_numeric(invoices.get("is_cancelled", 0), errors="coerce").fillna(0).astype(int),
                "cancel_probability": pd.to_numeric(invoices.get("cancel_probability", 0), errors="coerce").fillna(0.0).astype(float),
                "risk_level": invoices.get("risk_level", "Low").astype(str).str[:16],
            })
            inv_df.to_sql("invoices", con=engine, if_exists="append", index=False, chunksize=2000, method="multi")

        if not flagged.empty:
            fr_df = pd.DataFrame({
                "dataset_id": report_id,
                "invoice_no": flagged["InvoiceNo"].astype(str).str[:64],
                "invoice_date": flagged["InvoiceDate"].astype(str).str[:32],
                "stock_code": flagged.get("StockCode", "").astype(str).str[:64],
                "description": flagged["Description"].astype(str).str[:255],
                "quantity": pd.to_numeric(flagged["Quantity"], errors="coerce").fillna(0).astype(int),
                "unit_price": pd.to_numeric(flagged["UnitPrice"], errors="coerce").fillna(0.0).astype(float),
                "customer_id": flagged["CustomerID"].astype(str).str[:64],
                "country": flagged["Country"].astype(str).str[:100],
                "reason": flagged["Reason"].astype(str).str[:64],
                "cancel_prob": pd.to_numeric(flagged.get("cancel_prob", 0.0), errors="coerce").fillna(0.0).astype(float),
                "cancel_risk": flagged.get("cancel_risk", "Unknown").astype(str).str[:16],
            })
            fr_df.to_sql("flagged_records", con=engine, if_exists="append", index=False, chunksize=2000, method="multi")

        if not products.empty:
            ps_df = pd.DataFrame({
                "dataset_id": report_id,
                "description": products["Description"].astype(str).str[:255],
                "total_records": pd.to_numeric(products["total_records"], errors="coerce").fillna(0).astype(int),
                "total_quantity": pd.to_numeric(products["total_quantity"], errors="coerce").fillna(0).astype(int),
                "negative_records": pd.to_numeric(products["negative_records"], errors="coerce").fillna(0).astype(int),
                "return_rate": pd.to_numeric(products["return_rate"], errors="coerce").fillna(0.0).astype(float),
            })
            ps_df.to_sql("product_summaries", con=engine, if_exists="append", index=False, chunksize=2000, method="multi")

        if not cust_merged.empty:
            cs_df = pd.DataFrame({
                "dataset_id": report_id,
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
            cs_df.to_sql("customer_segments", con=engine, if_exists="append", index=False, chunksize=2000, method="multi")
    except Exception as exc:
        logger.warning("Failed to persist upload dataset %s to DB: %s", report_id, exc)


def get_db_status() -> dict:
    """Return database connectivity and row counts for each table."""
    if engine is None:
        return {"connected": False, "mode": "flat-file/in-memory", "tables": {}}
    tables = {}
    try:
        with engine.connect() as conn:
            for tbl in ["datasets", "invoices", "flagged_records", "product_summaries", "customer_segments", "prediction_logs"]:
                cnt = conn.execute(text(f"SELECT COUNT(*) FROM {tbl}")).scalar()
                tables[tbl] = int(cnt or 0)
        return {"connected": True, "dialect": engine.dialect.name, "tables": tables}
    except Exception as exc:
        return {"connected": False, "error": str(exc), "tables": {}}


def get_recent_predictions(limit: int = 5) -> list[dict]:
    """Fetch the most recent live prediction audit logs."""
    sess = get_session()
    if sess is None:
        return []
    try:
        rows = (
            sess.query(PredictionLogRow)
            .order_by(PredictionLogRow.id.desc())
            .limit(max(1, min(limit, 20)))
            .all()
        )
        return [
            {
                "id": r.id,
                "model_type": r.model_type,
                "probability": round(float(r.probability), 4),
                "risk_level": r.risk_level,
                "flagged": bool(r.flagged),
                "input": r.input_json or {},
                "created_at": r.created_at.strftime("%H:%M:%S") if r.created_at else "",
            }
            for r in rows
        ]
    except Exception as exc:
        logger.warning("Failed to fetch recent predictions: %s", exc)
        return []
    finally:
        sess.close()
