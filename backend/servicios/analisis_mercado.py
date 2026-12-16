from typing import Any, Dict, List, Tuple

import numpy as np
import pandas as pd

from servicios.preprocesador import parse_semantic_value


class ServicioAnalisisMercado:
    @staticmethod
    def segmentar_mercado(df: pd.DataFrame) -> Tuple[pd.DataFrame, Dict[str, Any]]:
        if "precio" not in df.columns:
            return df, {}

        df_clean = df.copy()
        df_clean["precio"] = pd.to_numeric(df_clean["precio"], errors="coerce")
        df_clean = df_clean[df_clean["precio"].notna()]
        if len(df_clean) == 0:
            return df, {}

        q33 = df_clean["precio"].quantile(0.33)
        q66 = df_clean["precio"].quantile(0.66)

        def clasificar_segmento(precio):
            if precio <= q33:
                return "economico"
            if precio <= q66:
                return "medio"
            return "lujo"

        df_clean["segmento_mercado"] = df_clean["precio"].apply(clasificar_segmento)

        segmentos_stats: Dict[str, Any] = {}
        for segmento in ["economico", "medio", "lujo"]:
            seg_data = df_clean[df_clean["segmento_mercado"] == segmento]
            if len(seg_data) > 0:
                segmentos_stats[segmento] = {
                    "cantidad": int(len(seg_data)),
                    "precio_promedio": round(float(seg_data["precio"].mean()), 2),
                    "precio_min": round(float(seg_data["precio"].min()), 2),
                    "precio_max": round(float(seg_data["precio"].max()), 2),
                    "porcentaje": round(len(seg_data) / len(df_clean) * 100, 2),
                }

        if "area_m2" in df_clean.columns:
            df_clean["area_m2"] = pd.to_numeric(df_clean["area_m2"], errors="coerce")
            for segmento in segmentos_stats:
                seg_data = df_clean[df_clean["segmento_mercado"] == segmento]
                if len(seg_data) > 0 and seg_data["area_m2"].notna().any():
                    segmentos_stats[segmento]["area_promedio"] = round(float(seg_data["area_m2"].mean()), 2)

        return df_clean, segmentos_stats

    @staticmethod
    def detectar_anomalias_precios(df: pd.DataFrame) -> Tuple[List[Dict[str, Any]], Dict[str, int]]:
        if "precio" not in df.columns:
            return [], {"gangas": 0, "sobrevaloradas": 0, "normales": 0}

        columnas_usar = ["precio"] + [c for c in ("area_m2", "habitaciones", "banos") if c in df.columns]
        df_clean = df[columnas_usar].copy()
        for col in columnas_usar:
            df_clean[col] = pd.to_numeric(df_clean[col], errors="coerce")
        df_clean = df_clean.dropna()

        if len(df_clean) < 10:
            return [], {"gangas": 0, "sobrevaloradas": 0, "normales": 0}

        precio_medio = float(df_clean["precio"].median())
        precio_std = float(df_clean["precio"].std())
        if precio_std <= 0 or precio_medio <= 0:
            return [], {"gangas": 0, "sobrevaloradas": 0, "normales": int(len(df_clean))}

        limite_inferior = precio_medio - 1.5 * precio_std
        limite_superior = precio_medio + 1.5 * precio_std

        anomalias_detectadas = []
        conteo = {"gangas": 0, "sobrevaloradas": 0, "normales": 0}

        for idx, row in df_clean.iterrows():
            precio = float(row["precio"])
            if precio < limite_inferior:
                conteo["gangas"] += 1
                info = {
                    "indice": int(idx),
                    "precio": round(precio, 2),
                    "tipo": "ganga",
                    "score": round((precio_medio - precio) / precio_std, 4),
                    "desviacion_media": round((precio_medio - precio) / precio_medio * 100, 2),
                }
                for col in columnas_usar:
                    if col != "precio":
                        info[col] = round(float(row[col]), 2)
                anomalias_detectadas.append(info)
            elif precio > limite_superior:
                conteo["sobrevaloradas"] += 1
                info = {
                    "indice": int(idx),
                    "precio": round(precio, 2),
                    "tipo": "sobrevalorada",
                    "score": round((precio - precio_medio) / precio_std, 4),
                    "desviacion_media": round((precio - precio_medio) / precio_medio * 100, 2),
                }
                for col in columnas_usar:
                    if col != "precio":
                        info[col] = round(float(row[col]), 2)
                anomalias_detectadas.append(info)
            else:
                conteo["normales"] += 1

        anomalias_detectadas.sort(key=lambda x: abs(x["desviacion_media"]), reverse=True)
        return anomalias_detectadas[:50], conteo

    @staticmethod
    def calcular_score_inversion(df: pd.DataFrame) -> List[Dict[str, Any]]:
        if "precio" not in df.columns:
            return []

        try:
            df_clean = df.copy()
            df_clean["precio"] = pd.to_numeric(df_clean["precio"], errors="coerce")
            df_clean = df_clean[df_clean["precio"].notna()].copy()
            if len(df_clean) == 0:
                return []

            df_clean["score_inversion"] = 45.0

            if "zona" in df_clean.columns:
                df_clean["zona_num"] = df_clean["zona"].apply(lambda v: parse_semantic_value("zona", v))
                zona_valida = df_clean["zona_num"].notna()
                if zona_valida.sum() > 0:
                    zona_promedio = df_clean[zona_valida].groupby("zona_num")["precio"].transform("mean")
                    precio_median = float(df_clean["precio"].median())
                    df_clean.loc[zona_valida, "zona_premium"] = (zona_promedio >= precio_median).astype(float)
                    df_clean["score_inversion"] += df_clean.get("zona_premium", 0.0).fillna(0.0) * 14.0

            if "ano_construccion" in df_clean.columns:
                df_clean["ano_construccion"] = pd.to_numeric(df_clean["ano_construccion"], errors="coerce")
                ano_valido = df_clean["ano_construccion"].notna()
                if ano_valido.sum() > 0:
                    antig = 2026 - df_clean.loc[ano_valido, "ano_construccion"]
                    df_clean.loc[ano_valido, "score_antig"] = antig.apply(
                        lambda x: 18.0 if x < 5 else (14.0 if x < 10 else (9.0 if x < 20 else 4.0))
                    )
                    df_clean["score_inversion"] += df_clean.get("score_antig", 0.0).fillna(0.0)

            if "estado_conservacion" in df_clean.columns:
                df_clean["estado_num"] = df_clean["estado_conservacion"].apply(
                    lambda v: parse_semantic_value("estado_conservacion", v)
                )
                estado_valido = df_clean["estado_num"].notna()
                if estado_valido.sum() > 0:
                    df_clean.loc[estado_valido, "score_estado"] = df_clean.loc[estado_valido, "estado_num"] * 4.0
                    df_clean["score_inversion"] += df_clean.get("score_estado", 0.0).fillna(0.0)

            if "area_m2" in df_clean.columns:
                df_clean["area_m2"] = pd.to_numeric(df_clean["area_m2"], errors="coerce")
                area_valida = df_clean["area_m2"].notna() & (df_clean["area_m2"] > 0)
                if area_valida.sum() > 0:
                    precio_m2 = df_clean.loc[area_valida, "precio"] / df_clean.loc[area_valida, "area_m2"]
                    percentil = precio_m2.rank(pct=True)
                    df_clean.loc[area_valida, "score_precio"] = (1.0 - percentil) * 18.0
                    df_clean["score_inversion"] += df_clean.get("score_precio", 0.0).fillna(0.0)

            for amenidad in ("garaje", "ascensor", "balcon", "piscina", "jardin"):
                if amenidad in df_clean.columns:
                    vals = df_clean[amenidad].apply(lambda v: parse_semantic_value(amenidad, v)).fillna(0.0)
                    df_clean["score_inversion"] += vals * 2.0

            if "distancia_centro_km" in df_clean.columns:
                df_clean["distancia_centro_km"] = pd.to_numeric(df_clean["distancia_centro_km"], errors="coerce")
                dist_valida = df_clean["distancia_centro_km"].notna()
                if dist_valida.sum() > 0:
                    df_clean.loc[dist_valida, "score_ubic"] = df_clean.loc[dist_valida, "distancia_centro_km"].apply(
                        lambda x: 10.0 if x < 3 else (7.0 if x < 7 else (4.0 if x < 15 else 2.0))
                    )
                    df_clean["score_inversion"] += df_clean.get("score_ubic", 0.0).fillna(0.0)

            df_clean["score_inversion"] = df_clean["score_inversion"].clip(0, 100)

            def clasificar_potencial(score: float) -> str:
                if score >= 80:
                    return "Excelente"
                if score >= 65:
                    return "Muy Bueno"
                if score >= 50:
                    return "Bueno"
                if score >= 35:
                    return "Regular"
                return "Bajo"

            resultados = []
            for idx, row in df_clean.iterrows():
                score = round(float(row["score_inversion"]), 2)
                item: Dict[str, Any] = {
                    "indice": int(idx),
                    "precio": round(float(row["precio"]), 2),
                    "score_inversion": score,
                    "potencial": clasificar_potencial(score),
                }
                if "area_m2" in row.index and pd.notna(row.get("area_m2")):
                    item["area_m2"] = round(float(row["area_m2"]), 2)
                if "zona" in row.index and pd.notna(row.get("zona")):
                    item["zona"] = str(row["zona"])
                if "ano_construccion" in row.index and pd.notna(row.get("ano_construccion")):
                    item["ano_construccion"] = int(float(row["ano_construccion"]))
                resultados.append(item)

            resultados.sort(key=lambda x: x["score_inversion"], reverse=True)
            return resultados
        except Exception:
            return []