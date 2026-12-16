import base64
import hashlib
import hmac
import json
import pickle
import secrets
import shutil
import sqlite3
import threading
import uuid
from datetime import datetime, timedelta
from io import StringIO
from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd

from config import Config


def hash_password(password: str, salt: str | None = None) -> str:
    salt_hex = salt or secrets.token_hex(16)
    derived = hashlib.pbkdf2_hmac(
        "sha256",
        password.encode("utf-8"),
        salt_hex.encode("utf-8"),
        120000,
    ).hex()
    return f"pbkdf2_sha256${salt_hex}${derived}"


def verify_password(password: str, stored_hash: str) -> bool:
    parts = stored_hash.split("$")
    if len(parts) != 3 or parts[0] != "pbkdf2_sha256":
        return False
    expected = hash_password(password, parts[1])
    return hmac.compare_digest(expected, stored_hash)


class AlmacenamientoLocal:
    def __init__(self, db_path: str | None = None, datasets_dir: str | None = None) -> None:
        self.db_path = Path(db_path or Config.DATABASE_PATH)
        self.datasets_dir = Path(datasets_dir or Config.DATASETS_DIR)
        self._lock = threading.Lock()
        self._cache_lock = threading.Lock()
        self._initialized = False
        self._df_cache: dict[str, tuple[float, pd.DataFrame]] = {}
        self._analytics_cache: dict[tuple[str, str], Any] = {}

    def get_cached(self, dataset_id: str, key: str) -> Any | None:
        with self._cache_lock:
            return self._analytics_cache.get((dataset_id, key))

    def set_cached(self, dataset_id: str, key: str, value: Any) -> None:
        with self._cache_lock:
            if len(self._analytics_cache) > 128:
                self._analytics_cache.clear()
            self._analytics_cache[(dataset_id, key)] = value

    def invalidate_dataset_cache(self, dataset_id: str) -> None:
        with self._cache_lock:
            self._df_cache.pop(dataset_id, None)
            stale = [k for k in self._analytics_cache if k[0] == dataset_id]
            for k in stale:
                self._analytics_cache.pop(k, None)

    def _connect(self) -> sqlite3.Connection:
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        self.datasets_dir.mkdir(parents=True, exist_ok=True)
        conn = sqlite3.connect(self.db_path, check_same_thread=False)
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA journal_mode=WAL")
        return conn

    def _ensure_initialized(self, conn: sqlite3.Connection) -> None:
        if self._initialized:
            return
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS usuarios (
                id TEXT PRIMARY KEY,
                nombre TEXT NOT NULL,
                email TEXT NOT NULL UNIQUE,
                password_hash TEXT NOT NULL,
                rol TEXT NOT NULL DEFAULT 'analista',
                face_embedding_json TEXT,
                face_enrolled INTEGER NOT NULL DEFAULT 0,
                created_at TEXT NOT NULL
            )
            """
        )
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS sesiones (
                token TEXT PRIMARY KEY,
                usuario_id TEXT NOT NULL,
                expires_at TEXT NOT NULL,
                created_at TEXT NOT NULL
            )
            """
        )
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS datasets (
                id TEXT PRIMARY KEY,
                nombre TEXT NOT NULL,
                archivo_ruta TEXT NOT NULL,
                archivo_url TEXT NOT NULL,
                filas INTEGER NOT NULL,
                columnas INTEGER NOT NULL,
                usuario_id TEXT NOT NULL,
                es_limpio INTEGER NOT NULL DEFAULT 0,
                dataset_original_id TEXT,
                fecha_subida TEXT NOT NULL
            )
            """
        )
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS experimentos (
                id TEXT PRIMARY KEY,
                nombre TEXT NOT NULL,
                dataset_id TEXT NOT NULL,
                configuracion_json TEXT NOT NULL,
                estado TEXT NOT NULL,
                fecha_creacion TEXT NOT NULL,
                metricas_json TEXT NOT NULL DEFAULT '{}',
                metricas_por_epoca_json TEXT NOT NULL DEFAULT '[]',
                matriz_confusion_json TEXT,
                curva_roc_json TEXT,
                importancia_features_json TEXT,
                distribucion_errores_json TEXT,
                predicciones_vs_reales_json TEXT,
                tiempo_por_epoca_json TEXT,
                columnas_entrada_json TEXT NOT NULL DEFAULT '[]',
                columna_objetivo TEXT,
                modelo_serializado TEXT,
                scaler_serializado TEXT,
                error TEXT
            )
            """
        )
        conn.execute("CREATE INDEX IF NOT EXISTS idx_datasets_fecha ON datasets(fecha_subida)")
        conn.execute("CREATE INDEX IF NOT EXISTS idx_experimentos_fecha ON experimentos(fecha_creacion)")
        conn.execute("CREATE INDEX IF NOT EXISTS idx_sesiones_usuario ON sesiones(usuario_id)")
        conn.commit()
        self._initialized = True
        self._seed_defaults_locked(conn)

    def _seed_defaults_locked(self, conn: sqlite3.Connection) -> None:
        now = datetime.now().isoformat()
        existing_user = conn.execute(
            "SELECT id FROM usuarios WHERE email = ?",
            ("demo@homepredictor.ai",),
        ).fetchone()
        if existing_user:
            demo_user_id = str(existing_user["id"])
        else:
            demo_user_id = str(uuid.uuid4())
            conn.execute(
                """
                INSERT INTO usuarios (id, nombre, email, password_hash, rol, face_enrolled, created_at)
                VALUES (?, ?, ?, ?, ?, 0, ?)
                """,
                (
                    demo_user_id,
                    "Renzo Bendezu",
                    "demo@homepredictor.ai",
                    hash_password("Demo1234!"),
                    "Especialista ML",
                    now,
                ),
            )

        ds_row = conn.execute("SELECT id, archivo_ruta FROM datasets ORDER BY fecha_subida ASC LIMIT 1").fetchone()
        seed_csv = Path(Config.SEED_CSV_PATH)
        seeded_ds_id: str | None = str(ds_row["id"]) if ds_row else None
        seeded_path: Path | None = Path(str(ds_row["archivo_ruta"])) if ds_row else None

        if ds_row is None and seed_csv.exists():
            seeded_ds_id = str(uuid.uuid4())
            seeded_path = self.datasets_dir / f"{seeded_ds_id}_casas_nuevo.csv"
            shutil.copy2(seed_csv, seeded_path)
            df = pd.read_csv(seeded_path)
            conn.execute(
                """
                INSERT INTO datasets (
                    id, nombre, archivo_ruta, archivo_url, filas, columnas,
                    usuario_id, es_limpio, dataset_original_id, fecha_subida
                ) VALUES (?, ?, ?, ?, ?, ?, ?, 0, NULL, ?)
                """,
                (
                    seeded_ds_id,
                    "casas_nuevo.csv",
                    str(seeded_path),
                    f"/api/datasets/{seeded_ds_id}/archivo",
                    len(df),
                    len(df.columns),
                    demo_user_id,
                    now,
                ),
            )

        exp_count = conn.execute("SELECT COUNT(*) AS cnt FROM experimentos").fetchone()["cnt"]
        if exp_count == 0 and seeded_ds_id and seeded_path and seeded_path.exists():
            self._seed_baseline_model_locked(conn, seeded_ds_id, seeded_path, now)

        conn.commit()

    def _seed_baseline_model_locked(
        self,
        conn: sqlite3.Connection,
        dataset_id: str,
        csv_path: Path,
        now: str,
    ) -> None:
        try:
            df = pd.read_csv(csv_path)
            if "precio" not in df.columns:
                return
            feature_cols = [c for c in df.columns.tolist() if c != "precio"]
            if len(feature_cols) < 2 or len(df) < 20:
                return

            from modelos.entrenamiento import GestorEntrenamiento

            config = {
                "dataset_id": dataset_id,
                "columnas_entrada": feature_cols,
                "columna_objetivo": "precio",
                "tipo_modelo": "regresion",
                "tasa_aprendizaje": 0.001,
                "epocas": 50,
                "tamano_lote": 32,
                "validacion_split": 0.2,
            }
            gestor = GestorEntrenamiento(config)
            metricas, metricas_epoca = gestor.ejecutar(df)
            modelo_b64 = base64.b64encode(pickle.dumps(gestor.modelo)).decode("utf-8")
            scaler_b64 = base64.b64encode(pickle.dumps(gestor.export_preprocessor())).decode("utf-8")
            exp_id = str(uuid.uuid4())

            conn.execute(
                """
                INSERT INTO experimentos (
                    id, nombre, dataset_id, configuracion_json, estado, fecha_creacion,
                    metricas_json, metricas_por_epoca_json, importancia_features_json,
                    distribucion_errores_json, predicciones_vs_reales_json, tiempo_por_epoca_json,
                    columnas_entrada_json, columna_objetivo, modelo_serializado, scaler_serializado
                ) VALUES (?, ?, ?, ?, 'completado', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    exp_id,
                    "RandomForest_Base_Inmobiliario",
                    dataset_id,
                    json.dumps(config),
                    now,
                    json.dumps(metricas),
                    json.dumps(metricas_epoca or []),
                    json.dumps(gestor.importancia_features) if gestor.importancia_features else None,
                    json.dumps(gestor.distribucion_errores) if gestor.distribucion_errores else None,
                    json.dumps(gestor.predicciones_vs_reales) if gestor.predicciones_vs_reales else None,
                    json.dumps(gestor.tiempo_por_epoca) if gestor.tiempo_por_epoca else None,
                    json.dumps(feature_cols),
                    "precio",
                    modelo_b64,
                    scaler_b64,
                ),
            )
        except Exception:
            pass

    def _user_row_to_dict(self, row: sqlite3.Row, include_embedding: bool = False) -> dict[str, Any]:
        out = {
            "id": str(row["id"]),
            "nombre": str(row["nombre"]),
            "email": str(row["email"]),
            "rol": str(row["rol"]),
            "face_enrolled": bool(row["face_enrolled"]),
            "created_at": str(row["created_at"]),
        }
        if include_embedding:
            out["face_embedding"] = (
                json.loads(row["face_embedding_json"]) if row["face_embedding_json"] else None
            )
        return out

    def create_user(
        self,
        nombre: str,
        email: str,
        password: str,
        face_embedding: list[float] | None = None,
    ) -> dict[str, Any]:
        clean_email = email.strip().lower()
        clean_name = " ".join(nombre.strip().split())
        user_id = str(uuid.uuid4())
        now = datetime.now().isoformat()
        emb_json = json.dumps(face_embedding) if face_embedding is not None else None
        enrolled = 1 if face_embedding is not None else 0
        with self._lock, self._connect() as conn:
            self._ensure_initialized(conn)
            exists = conn.execute("SELECT id FROM usuarios WHERE email = ?", (clean_email,)).fetchone()
            if exists:
                raise ValueError("El correo ya esta registrado")
            conn.execute(
                """
                INSERT INTO usuarios (id, nombre, email, password_hash, rol, face_embedding_json, face_enrolled, created_at)
                VALUES (?, ?, ?, ?, 'Especialista ML', ?, ?, ?)
                """,
                (user_id, clean_name, clean_email, hash_password(password), emb_json, enrolled, now),
            )
            conn.commit()
            row = conn.execute("SELECT * FROM usuarios WHERE id = ?", (user_id,)).fetchone()
        return self._user_row_to_dict(row)

    def authenticate_password(self, email: str, password: str) -> dict[str, Any] | None:
        clean_email = email.strip().lower()
        with self._lock, self._connect() as conn:
            self._ensure_initialized(conn)
            row = conn.execute("SELECT * FROM usuarios WHERE email = ?", (clean_email,)).fetchone()
        if not row or not verify_password(password, str(row["password_hash"])):
            return None
        return self._user_row_to_dict(row)

    def update_user_face(self, user_id: str, embedding: list[float]) -> dict[str, Any] | None:
        with self._lock, self._connect() as conn:
            self._ensure_initialized(conn)
            conn.execute(
                "UPDATE usuarios SET face_embedding_json = ?, face_enrolled = 1 WHERE id = ?",
                (json.dumps(embedding), user_id),
            )
            conn.commit()
            row = conn.execute("SELECT * FROM usuarios WHERE id = ?", (user_id,)).fetchone()
        return self._user_row_to_dict(row) if row else None

    def list_enrolled_face_users(self) -> list[dict[str, Any]]:
        with self._lock, self._connect() as conn:
            self._ensure_initialized(conn)
            rows = conn.execute(
                "SELECT * FROM usuarios WHERE face_enrolled = 1 AND face_embedding_json IS NOT NULL"
            ).fetchall()
        return [self._user_row_to_dict(r, include_embedding=True) for r in rows]

    def create_session(self, user_id: str) -> str:
        token = secrets.token_urlsafe(32)
        now = datetime.now()
        expires = now + timedelta(hours=Config.SESSION_TTL_HOURS)
        with self._lock, self._connect() as conn:
            self._ensure_initialized(conn)
            conn.execute(
                "INSERT INTO sesiones (token, usuario_id, expires_at, created_at) VALUES (?, ?, ?, ?)",
                (token, user_id, expires.isoformat(), now.isoformat()),
            )
            conn.commit()
        return token

    def get_user_by_token(self, token: str) -> dict[str, Any] | None:
        if not token:
            return None
        with self._lock, self._connect() as conn:
            self._ensure_initialized(conn)
            row = conn.execute(
                """
                SELECT u.*, s.expires_at
                FROM sesiones s
                JOIN usuarios u ON u.id = s.usuario_id
                WHERE s.token = ?
                """,
                (token,),
            ).fetchone()
            if not row:
                return None
            if datetime.fromisoformat(str(row["expires_at"])) < datetime.now():
                conn.execute("DELETE FROM sesiones WHERE token = ?", (token,))
                conn.commit()
                return None
            return self._user_row_to_dict(row)

    def revoke_session(self, token: str) -> None:
        if not token:
            return
        with self._lock, self._connect() as conn:
            self._ensure_initialized(conn)
            conn.execute("DELETE FROM sesiones WHERE token = ?", (token,))
            conn.commit()

    def _dataset_row_to_dict(self, row: sqlite3.Row) -> dict[str, Any]:
        return {
            "id": str(row["id"]),
            "nombre": str(row["nombre"]),
            "archivo_ruta": str(row["archivo_ruta"]),
            "archivo_url": str(row["archivo_url"]),
            "filas": int(row["filas"]),
            "columnas": int(row["columnas"]),
            "usuario_id": str(row["usuario_id"]),
            "es_limpio": bool(row["es_limpio"]),
            "dataset_original_id": row["dataset_original_id"],
            "fecha_subida": str(row["fecha_subida"]),
        }

    def list_datasets(self) -> list[dict[str, Any]]:
        with self._lock, self._connect() as conn:
            self._ensure_initialized(conn)
            rows = conn.execute("SELECT * FROM datasets ORDER BY fecha_subida DESC").fetchall()
        return [self._dataset_row_to_dict(r) for r in rows]

    def get_dataset(self, dataset_id: str) -> dict[str, Any] | None:
        with self._lock, self._connect() as conn:
            self._ensure_initialized(conn)
            row = conn.execute("SELECT * FROM datasets WHERE id = ?", (dataset_id,)).fetchone()
        return self._dataset_row_to_dict(row) if row else None

    def save_dataset_csv(
        self,
        nombre: str,
        csv_content: str,
        usuario_id: str = "demo-user",
        es_limpio: bool = False,
        dataset_original_id: str | None = None,
    ) -> dict[str, Any]:
        df = pd.read_csv(StringIO(csv_content))
        ds_id = str(uuid.uuid4())
        safe_name = Path(nombre).name.replace(" ", "_")
        if not safe_name.lower().endswith(".csv"):
            safe_name = f"{safe_name}.csv"
        dest = self.datasets_dir / f"{ds_id}_{safe_name}"
        dest.parent.mkdir(parents=True, exist_ok=True)
        dest.write_text(csv_content, encoding="utf-8")
        now = datetime.now().isoformat()
        archivo_url = f"/api/datasets/{ds_id}/archivo"
        with self._lock, self._connect() as conn:
            self._ensure_initialized(conn)
            conn.execute(
                """
                INSERT INTO datasets (
                    id, nombre, archivo_ruta, archivo_url, filas, columnas,
                    usuario_id, es_limpio, dataset_original_id, fecha_subida
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    ds_id,
                    nombre,
                    str(dest),
                    archivo_url,
                    len(df),
                    len(df.columns),
                    usuario_id,
                    1 if es_limpio else 0,
                    dataset_original_id,
                    now,
                ),
            )
            conn.commit()
            row = conn.execute("SELECT * FROM datasets WHERE id = ?", (ds_id,)).fetchone()
        with self._cache_lock:
            self._df_cache[ds_id] = (dest.stat().st_mtime, df)
        return self._dataset_row_to_dict(row)

    def load_dataset_df(self, dataset_id: str) -> pd.DataFrame | None:
        ds = self.get_dataset(dataset_id)
        if not ds:
            return None
        path = Path(ds["archivo_ruta"])
        if not path.exists():
            return None
        mtime = path.stat().st_mtime
        with self._cache_lock:
            cached = self._df_cache.get(dataset_id)
            if cached and cached[0] == mtime:
                return cached[1].copy()
        df = pd.read_csv(path)
        with self._cache_lock:
            if len(self._df_cache) > 16:
                self._df_cache.clear()
            self._df_cache[dataset_id] = (mtime, df)
        return df.copy()

    def delete_dataset(self, dataset_id: str) -> bool:
        self.invalidate_dataset_cache(dataset_id)
        with self._lock, self._connect() as conn:
            self._ensure_initialized(conn)
            row = conn.execute("SELECT archivo_ruta FROM datasets WHERE id = ?", (dataset_id,)).fetchone()
            if not row:
                return False
            file_path = Path(str(row["archivo_ruta"]))
            if file_path.exists():
                try:
                    file_path.unlink()
                except OSError:
                    pass
            conn.execute("DELETE FROM experimentos WHERE dataset_id = ?", (dataset_id,))
            conn.execute("DELETE FROM datasets WHERE id = ?", (dataset_id,))
            conn.commit()
            return True

    def _exp_row_to_dict(self, row: sqlite3.Row, include_blobs: bool = False) -> dict[str, Any]:
        out: dict[str, Any] = {
            "id": str(row["id"]),
            "nombre": str(row["nombre"]),
            "dataset_id": str(row["dataset_id"]),
            "configuracion": json.loads(row["configuracion_json"]),
            "estado": str(row["estado"]),
            "fecha_creacion": str(row["fecha_creacion"]),
            "metricas": json.loads(row["metricas_json"]) if row["metricas_json"] else {},
            "metricas_por_epoca": json.loads(row["metricas_por_epoca_json"]) if row["metricas_por_epoca_json"] else [],
            "columnas_entrada": json.loads(row["columnas_entrada_json"]) if row["columnas_entrada_json"] else [],
            "columna_objetivo": row["columna_objetivo"],
        }
        if row["matriz_confusion_json"]:
            out["matriz_confusion"] = json.loads(row["matriz_confusion_json"])
        if row["curva_roc_json"]:
            out["curva_roc"] = json.loads(row["curva_roc_json"])
        if row["importancia_features_json"]:
            out["importancia_features"] = json.loads(row["importancia_features_json"])
        if row["distribucion_errores_json"]:
            out["distribucion_errores"] = json.loads(row["distribucion_errores_json"])
        if row["predicciones_vs_reales_json"]:
            out["predicciones_vs_reales"] = json.loads(row["predicciones_vs_reales_json"])
        if row["tiempo_por_epoca_json"]:
            out["tiempo_por_epoca"] = json.loads(row["tiempo_por_epoca_json"])
        if row["error"]:
            out["error"] = str(row["error"])
        if include_blobs:
            out["modelo_serializado"] = row["modelo_serializado"]
            out["scaler_serializado"] = row["scaler_serializado"]
        return out

    def create_experimento(self, payload: dict[str, Any]) -> dict[str, Any]:
        with self._lock, self._connect() as conn:
            self._ensure_initialized(conn)
            conn.execute(
                """
                INSERT INTO experimentos (
                    id, nombre, dataset_id, configuracion_json, estado, fecha_creacion,
                    metricas_json, metricas_por_epoca_json, columnas_entrada_json, columna_objetivo
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    payload["id"],
                    payload["nombre"],
                    payload["dataset_id"],
                    json.dumps(payload["configuracion"]),
                    payload["estado"],
                    payload["fecha_creacion"],
                    json.dumps(payload.get("metricas", {})),
                    json.dumps(payload.get("metricas_por_epoca", [])),
                    json.dumps(payload.get("columnas_entrada", [])),
                    payload.get("columna_objetivo"),
                ),
            )
            conn.commit()
            row = conn.execute("SELECT * FROM experimentos WHERE id = ?", (payload["id"],)).fetchone()
        return self._exp_row_to_dict(row)

    def update_experimento(self, exp_id: str, updates: dict[str, Any]) -> dict[str, Any] | None:
        col_map = {
            "estado": ("estado", False),
            "metricas": ("metricas_json", True),
            "metricas_por_epoca": ("metricas_por_epoca_json", True),
            "matriz_confusion": ("matriz_confusion_json", True),
            "curva_roc": ("curva_roc_json", True),
            "importancia_features": ("importancia_features_json", True),
            "distribucion_errores": ("distribucion_errores_json", True),
            "predicciones_vs_reales": ("predicciones_vs_reales_json", True),
            "tiempo_por_epoca": ("tiempo_por_epoca_json", True),
            "modelo_serializado": ("modelo_serializado", False),
            "scaler_serializado": ("scaler_serializado", False),
            "error": ("error", False),
        }
        sets: list[str] = []
        vals: list[Any] = []
        for key, (col, is_json) in col_map.items():
            if key in updates:
                sets.append(f"{col} = ?")
                vals.append(json.dumps(updates[key]) if is_json else updates[key])
        if not sets:
            return self.get_experimento(exp_id)
        vals.append(exp_id)
        with self._lock, self._connect() as conn:
            self._ensure_initialized(conn)
            conn.execute(f"UPDATE experimentos SET {', '.join(sets)} WHERE id = ?", vals)
            conn.commit()
            row = conn.execute("SELECT * FROM experimentos WHERE id = ?", (exp_id,)).fetchone()
        return self._exp_row_to_dict(row) if row else None

    def list_experimentos(
        self,
        estado: str | None = None,
        limit: int | None = None,
        include_blobs: bool = False,
    ) -> list[dict[str, Any]]:
        query = "SELECT * FROM experimentos"
        params: list[Any] = []
        if estado:
            query += " WHERE estado = ?"
            params.append(estado)
        query += " ORDER BY fecha_creacion DESC"
        if limit:
            query += " LIMIT ?"
            params.append(limit)
        with self._lock, self._connect() as conn:
            self._ensure_initialized(conn)
            rows = conn.execute(query, params).fetchall()
        return [self._exp_row_to_dict(r, include_blobs=include_blobs) for r in rows]

    def get_experimento(self, exp_id: str, include_blobs: bool = False) -> dict[str, Any] | None:
        with self._lock, self._connect() as conn:
            self._ensure_initialized(conn)
            row = conn.execute("SELECT * FROM experimentos WHERE id = ?", (exp_id,)).fetchone()
        return self._exp_row_to_dict(row, include_blobs=include_blobs) if row else None

    def delete_experimento(self, exp_id: str) -> bool:
        with self._lock, self._connect() as conn:
            self._ensure_initialized(conn)
            cur = conn.execute("DELETE FROM experimentos WHERE id = ?", (exp_id,))
            conn.commit()
            return cur.rowcount > 0

    def get_dashboard_stats(self) -> dict[str, Any]:
        with self._lock, self._connect() as conn:
            self._ensure_initialized(conn)
            total_datasets = conn.execute("SELECT COUNT(*) AS cnt FROM datasets").fetchone()["cnt"]
            total_exp = conn.execute("SELECT COUNT(*) AS cnt FROM experimentos").fetchone()["cnt"]
            activos = conn.execute(
                "SELECT COUNT(*) AS cnt FROM experimentos WHERE estado = 'entrenando'"
            ).fetchone()["cnt"]
            last_row = conn.execute(
                "SELECT fecha_creacion FROM experimentos ORDER BY fecha_creacion DESC LIMIT 1"
            ).fetchone()
            enrolled = conn.execute(
                "SELECT COUNT(*) AS cnt FROM usuarios WHERE face_enrolled = 1"
            ).fetchone()["cnt"]
        return {
            "total_datasets": int(total_datasets),
            "total_experimentos": int(total_exp),
            "experimentos_activos": int(activos),
            "ultimo_entrenamiento": str(last_row["fecha_creacion"]) if last_row else None,
            "rostros_registrados": int(enrolled),
        }

    def get_dashboard_overview(self) -> dict[str, Any]:
        stats = self.get_dashboard_stats()
        datasets = self.list_datasets()
        experimentos = self.list_experimentos(limit=6)
        completados = self.list_experimentos(estado="completado")

        mejor_modelo = None
        best_score = -999.0
        for exp in completados:
            m = exp.get("metricas") or {}
            score = float(m.get("r2_score", m.get("precision", 0.0)))
            if mejor_modelo is None or score > best_score:
                best_score = score
                mejor_modelo = {
                    "id": exp["id"],
                    "nombre": exp["nombre"],
                    "score": round(max(0.0, min(1.0, score)) * 100, 1),
                    "tipo_modelo": (exp.get("configuracion") or {}).get("tipo_modelo", "regresion"),
                    "columnas_entrada": exp.get("columnas_entrada") or [],
                    "importancia_features": (exp.get("importancia_features") or [])[:6],
                }

        mercado_resumen: dict[str, Any] = {
            "total_propiedades": 0,
            "precio_promedio": 0,
            "precio_min": 0,
            "precio_max": 0,
            "area_promedio": 0,
            "precio_m2_promedio": 0,
            "dataset_id": None,
            "dataset_nombre": None,
        }
        precios_por_zona: list[dict[str, Any]] = []
        distribucion_precios: list[dict[str, Any]] = []

        if datasets:
            principal = datasets[0]
            df = self.load_dataset_df(principal["id"])
            if df is not None and len(df) > 0:
                mercado_resumen["dataset_id"] = principal["id"]
                mercado_resumen["dataset_nombre"] = principal["nombre"]
                mercado_resumen["total_propiedades"] = int(len(df))
                if "precio" in df.columns:
                    precios = df["precio"].dropna()
                    if len(precios) > 0:
                        mercado_resumen["precio_promedio"] = round(float(precios.mean()), 2)
                        mercado_resumen["precio_min"] = round(float(precios.min()), 2)
                        mercado_resumen["precio_max"] = round(float(precios.max()), 2)
                        min_p, max_p = float(precios.min()), float(precios.max())
                        bins = 8
                        step = (max_p - min_p) / bins if max_p > min_p else 1.0
                        for i in range(bins):
                            ini = min_p + i * step
                            fin = ini + step
                            cnt = int(
                                len(precios[(precios >= ini) & (precios <= fin if i == bins - 1 else precios < fin)])
                            )
                            distribucion_precios.append(
                                {"rango": f"S/ {int(ini / 1000)}k", "cantidad": cnt}
                            )
                if "area_m2" in df.columns:
                    areas = df["area_m2"].dropna()
                    if len(areas) > 0:
                        mercado_resumen["area_promedio"] = round(float(areas.mean()), 1)
                if "precio" in df.columns and "area_m2" in df.columns:
                    valid = df[["precio", "area_m2"]].dropna()
                    valid = valid[valid["area_m2"] > 0]
                    if len(valid) > 0:
                        mercado_resumen["precio_m2_promedio"] = round(
                            float((valid["precio"] / valid["area_m2"]).mean()), 2
                        )
                if "zona" in df.columns and "precio" in df.columns:
                    zdf = df[["zona", "precio"]].dropna()
                    if len(zdf) > 0:
                        grouped = zdf.groupby("zona")["precio"].agg(["mean", "count"]).reset_index()
                        grouped = grouped.sort_values("zona")
                        for _, row in grouped.iterrows():
                            z_val = row["zona"]
                            label = f"Zona {int(z_val)}" if isinstance(z_val, (int, float, np.number)) else str(z_val)
                            precios_por_zona.append(
                                {
                                    "zona": label,
                                    "precio_promedio": round(float(row["mean"]), 0),
                                    "propiedades": int(row["count"]),
                                }
                            )

        return {
            "estadisticas": stats,
            "mercado": mercado_resumen,
            "precios_por_zona": precios_por_zona,
            "distribucion_precios": distribucion_precios,
            "mejor_modelo": mejor_modelo,
            "experimentos_recientes": experimentos,
        }


almacenamiento = AlmacenamientoLocal()