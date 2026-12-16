import unicodedata
from typing import Any

import numpy as np
import pandas as pd

BINARY_COLUMNS = {
    "garaje",
    "ascensor",
    "balcon",
    "calefaccion",
    "aire_acondicionado",
    "piscina",
    "jardin",
}

BINARY_MAP = {
    "1": 1.0,
    "1.0": 1.0,
    "si": 1.0,
    "yes": 1.0,
    "true": 1.0,
    "verdadero": 1.0,
    "0": 0.0,
    "0.0": 0.0,
    "no": 0.0,
    "false": 0.0,
    "falso": 0.0,
}

ESTADO_MAP = {
    "1": 1.0,
    "malo": 1.0,
    "necesita reforma": 1.0,
    "pobre": 1.0,
    "2": 2.0,
    "regular": 2.0,
    "normal": 2.0,
    "aceptable": 2.0,
    "3": 3.0,
    "bueno": 3.0,
    "bien": 3.0,
    "muy bueno": 3.0,
    "4": 4.0,
    "excelente": 4.0,
    "nuevo": 4.0,
    "optimo": 4.0,
}

ORIENTACION_MAP = {
    "1": 1.0,
    "norte": 1.0,
    "n": 1.0,
    "2": 2.0,
    "sur": 2.0,
    "s": 2.0,
    "3": 3.0,
    "este": 3.0,
    "e": 3.0,
    "4": 4.0,
    "oeste": 4.0,
    "o": 4.0,
    "w": 4.0,
}

ZONA_MAP = {
    "1": 1.0,
    "centro": 1.0,
    "centrica": 1.0,
    "2": 2.0,
    "residencial alta": 2.0,
    "alta": 2.0,
    "premium": 2.0,
    "3": 3.0,
    "residencial media": 3.0,
    "media": 3.0,
    "4": 4.0,
    "periferica": 4.0,
    "periferia": 4.0,
    "baja": 4.0,
    "5": 5.0,
    "rural": 5.0,
    "afueras": 5.0,
}


def strip_accents(text: str) -> str:
    nfkd = unicodedata.normalize("NFKD", text)
    return "".join(ch for ch in nfkd if not unicodedata.combining(ch))


def normalize_token(value: Any) -> str:
    return strip_accents(str(value).strip().lower())


def is_categorical_series(series: pd.Series) -> bool:
    return not pd.api.types.is_numeric_dtype(series)


def semantic_map_for_column(col_name: str) -> dict[str, float] | None:
    low = normalize_token(col_name)
    if low in BINARY_COLUMNS or any(k in low for k in ("garaje", "ascensor", "balcon", "calefaccion", "aire")):
        return BINARY_MAP
    if "estado" in low or "conservacion" in low:
        return ESTADO_MAP
    if "orientacion" in low:
        return ORIENTACION_MAP
    if "zona" in low:
        return ZONA_MAP
    return None


def parse_semantic_value(col_name: str, value: Any) -> float | None:
    if value is None or (isinstance(value, float) and np.isnan(value)):
        return None
    if isinstance(value, (int, float, np.number)) and not isinstance(value, bool):
        return float(value)
    token = normalize_token(value)
    if not token or token in ("nan", "none", "null", "[null]"):
        return None
    smap = semantic_map_for_column(col_name)
    if smap and token in smap:
        return smap[token]
    try:
        return float(token.replace(",", "."))
    except ValueError:
        return None


def encode_column_for_training(series: pd.Series, col_name: str) -> tuple[np.ndarray, dict[str, Any]]:
    smap = semantic_map_for_column(col_name)
    parsed_vals: list[float | None] = [parse_semantic_value(col_name, v) for v in series.tolist()]
    unmapped_tokens: list[str] = []

    for orig, parsed in zip(series.tolist(), parsed_vals):
        if parsed is None:
            tok = normalize_token(orig)
            if tok and tok not in ("nan", "none", "null", "[null]"):
                unmapped_tokens.append(tok)

    if not unmapped_tokens:
        arr = np.array([np.nan if v is None else float(v) for v in parsed_vals], dtype=np.float64)
        valid = arr[~np.isnan(arr)]
        median = float(np.median(valid)) if len(valid) > 0 else 0.0
        arr = np.where(np.isnan(arr), median, arr)
        return arr, {
            "kind": "semantic" if smap else "numeric",
            "median": median,
            "categories": {},
        }

    unique_tokens = sorted(set(unmapped_tokens))
    base_offset = max(smap.values()) + 1.0 if smap else 0.0
    cat_map = {tok: float(base_offset + idx) for idx, tok in enumerate(unique_tokens)}

    out_vals: list[float] = []
    for orig, parsed in zip(series.tolist(), parsed_vals):
        if parsed is not None:
            out_vals.append(float(parsed))
        else:
            tok = normalize_token(orig)
            if tok in cat_map:
                out_vals.append(cat_map[tok])
            else:
                out_vals.append(np.nan)

    arr = np.array(out_vals, dtype=np.float64)
    valid = arr[~np.isnan(arr)]
    median = float(np.median(valid)) if len(valid) > 0 else 0.0
    arr = np.where(np.isnan(arr), median, arr)
    return arr, {
        "kind": "categorical",
        "median": median,
        "categories": cat_map,
    }


def encode_single_value(col_name: str, value: Any, col_meta: dict[str, Any] | None = None) -> float:
    parsed = parse_semantic_value(col_name, value)
    if parsed is not None:
        return float(parsed)
    if col_meta:
        tok = normalize_token(value)
        cats = col_meta.get("categories") or {}
        if tok in cats:
            return float(cats[tok])
        return float(col_meta.get("median", 0.0))
    return 0.0


def normalize_dataframe_numerics(df: pd.DataFrame) -> pd.DataFrame:
    out = df.copy()
    for col in out.columns:
        if is_categorical_series(out[col]):
            arr, meta = encode_column_for_training(out[col], col)
            if meta["kind"] in ("semantic", "numeric"):
                out[col] = arr
    return out