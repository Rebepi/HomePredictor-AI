import warnings

import numpy as np
import pandas as pd
from flask import Blueprint, jsonify
from sklearn.cluster import KMeans
from sklearn.ensemble import RandomForestRegressor
from sklearn.linear_model import LinearRegression
from sklearn.metrics import mean_squared_error, r2_score
from sklearn.model_selection import KFold, cross_val_score
from sklearn.preprocessing import LabelEncoder, StandardScaler

from servicios.almacenamiento import almacenamiento
from servicios.preprocesador import is_categorical_series, normalize_dataframe_numerics

warnings.filterwarnings("ignore", category=FutureWarning)
warnings.filterwarnings("ignore", category=RuntimeWarning)

analisis_bp = Blueprint("analisis", __name__)


@analisis_bp.route("/datasets/<dataset_id>/analisis-radar", methods=["GET"])
def obtener_analisis_radar(dataset_id):
    try:
        df = almacenamiento.load_dataset_df(dataset_id)
        if df is None:
            return jsonify([])

        columnas_numericas = ["area_m2", "habitaciones", "banos", "precio", "ano_construccion"]
        columnas_disponibles = [col for col in columnas_numericas if col in df.columns]
        if len(columnas_disponibles) < 3:
            return jsonify([])

        df_clean = df[columnas_disponibles].dropna()
        if len(df_clean) == 0:
            return jsonify([])

        df_sample = df_clean.head(5)
        scaler = StandardScaler()
        df_normalized = pd.DataFrame(
            scaler.fit_transform(df_sample),
            columns=df_sample.columns,
            index=df_sample.index,
        )
        rango = (df_normalized.max() - df_normalized.min()).replace(0, 1)
        df_normalized = ((df_normalized - df_normalized.min()) / rango * 100).fillna(50)

        datos_radar = []
        for idx, row in df_normalized.iterrows():
            datos_radar.append(
                {
                    "casa": f"Casa {idx + 1}",
                    "metricas": [
                        {"metrica": col.replace("_", " ").title(), "valor": round(float(row[col]), 2)}
                        for col in df_normalized.columns
                    ],
                }
            )
        return jsonify(datos_radar)
    except Exception:
        return jsonify([])


@analisis_bp.route("/datasets/<dataset_id>/sankey-flujo", methods=["GET"])
def obtener_sankey_flujo(dataset_id):
    try:
        df = almacenamiento.load_dataset_df(dataset_id)
        if df is None:
            return jsonify({"nodes": [], "links": []})

        columnas_requeridas = ["area_m2", "habitaciones", "precio"]
        columnas_disponibles = [col for col in columnas_requeridas if col in df.columns]
        if len(columnas_disponibles) < 3:
            return jsonify({"nodes": [], "links": []})

        zona_col = "zona" if "zona" in df.columns else None
        if zona_col:
            columnas_disponibles.append(zona_col)

        df_clean = df[columnas_disponibles].dropna().copy()
        if len(df_clean) == 0:
            return jsonify({"nodes": [], "links": []})

        if zona_col and is_categorical_series(df_clean[zona_col]):
            le = LabelEncoder()
            df_clean[zona_col] = le.fit_transform(df_clean[zona_col].astype(str))

        df_clean["categoria_area"] = pd.cut(df_clean["area_m2"], bins=3, labels=["Pequeno", "Mediano", "Grande"])
        df_clean["categoria_habitaciones"] = pd.cut(
            df_clean["habitaciones"], bins=3, labels=["1-2 Hab", "3-4 Hab", "5+ Hab"]
        )
        df_clean["categoria_precio"] = pd.cut(df_clean["precio"], bins=3, labels=["Economico", "Medio", "Premium"])

        nodes = []
        node_map = {}
        node_id = 0

        for categoria in df_clean["categoria_area"].unique():
            if pd.notna(categoria):
                nodes.append({"id": node_id, "name": f"Area: {categoria}"})
                node_map[f"area_{categoria}"] = node_id
                node_id += 1
        for categoria in df_clean["categoria_habitaciones"].unique():
            if pd.notna(categoria):
                nodes.append({"id": node_id, "name": f"Hab: {categoria}"})
                node_map[f"hab_{categoria}"] = node_id
                node_id += 1
        for categoria in df_clean["categoria_precio"].unique():
            if pd.notna(categoria):
                nodes.append({"id": node_id, "name": f"Precio: {categoria}"})
                node_map[f"precio_{categoria}"] = node_id
                node_id += 1

        links = []
        flujo_area_hab = (
            df_clean.groupby(["categoria_area", "categoria_habitaciones"], observed=True)
            .size()
            .reset_index(name="value")
        )
        for _, row in flujo_area_hab.iterrows():
            if pd.notna(row["categoria_area"]) and pd.notna(row["categoria_habitaciones"]):
                links.append(
                    {
                        "source": node_map[f"area_{row['categoria_area']}"],
                        "target": node_map[f"hab_{row['categoria_habitaciones']}"],
                        "value": int(row["value"]),
                    }
                )

        flujo_hab_precio = (
            df_clean.groupby(["categoria_habitaciones", "categoria_precio"], observed=True)
            .size()
            .reset_index(name="value")
        )
        for _, row in flujo_hab_precio.iterrows():
            if pd.notna(row["categoria_habitaciones"]) and pd.notna(row["categoria_precio"]):
                links.append(
                    {
                        "source": node_map[f"hab_{row['categoria_habitaciones']}"],
                        "target": node_map[f"precio_{row['categoria_precio']}"],
                        "value": int(row["value"]),
                    }
                )

        return jsonify({"nodes": nodes, "links": links})
    except Exception:
        return jsonify({"nodes": [], "links": []})


@analisis_bp.route("/datasets/<dataset_id>/grafico-burbujas", methods=["GET"])
def obtener_grafico_burbujas(dataset_id):
    try:
        df = almacenamiento.load_dataset_df(dataset_id)
        if df is None:
            return jsonify([])

        columnas_requeridas = ["area_m2", "precio"]
        if not all(col in df.columns for col in columnas_requeridas):
            return jsonify([])

        zona_col = None
        for candidate in ("zona", "region", "distrito"):
            if candidate in df.columns:
                zona_col = candidate
                break

        columnas_usar = columnas_requeridas + ([zona_col] if zona_col else [])
        df_clean = df[columnas_usar].dropna().copy()
        if len(df_clean) == 0:
            return jsonify([])

        if zona_col:
            if is_categorical_series(df_clean[zona_col]):
                le = LabelEncoder()
                df_clean["zona_numerica"] = le.fit_transform(df_clean[zona_col].astype(str)) + 1
                df_clean["zona_label"] = df_clean[zona_col].astype(str)
            else:
                df_clean["zona_numerica"] = df_clean[zona_col].astype(int)
                df_clean["zona_label"] = df_clean[zona_col].apply(lambda x: f"Zona {int(x)}")
        else:
            df_clean["zona_numerica"] = 1
            df_clean["zona_label"] = "General"

        return jsonify(
            [
                {
                    "x": round(float(row["area_m2"]), 2),
                    "y": round(float(row["precio"]), 2),
                    "z": int(row["zona_numerica"]),
                    "zona": str(row["zona_label"]),
                }
                for _, row in df_clean.head(100).iterrows()
            ]
        )
    except Exception:
        return jsonify([])


@analisis_bp.route("/datasets/<dataset_id>/analisis-sensibilidad", methods=["GET"])
def obtener_analisis_sensibilidad(dataset_id):
    try:
        df = almacenamiento.load_dataset_df(dataset_id)
        if df is None or "precio" not in df.columns:
            return jsonify([])

        df = normalize_dataframe_numerics(df)
        columnas_numericas = [
            col for col in df.select_dtypes(include=[np.number]).columns.tolist() if col != "precio"
        ]
        if not columnas_numericas:
            return jsonify([])

        df_clean = df[columnas_numericas + ["precio"]].dropna()
        if len(df_clean) < 2:
            return jsonify([])

        sensibilidad = []
        for col in columnas_numericas:
            try:
                correlacion = df_clean[col].corr(df_clean["precio"])
                correlacion = 0.0 if pd.isna(correlacion) else abs(float(correlacion))
                std_val = float(df_clean[col].std())
                mean_val = float(df_clean[col].mean())
                coef_variacion = (std_val / abs(mean_val)) if (std_val != 0 and mean_val != 0) else 0.0
                sensibilidad.append(
                    {
                        "variable": col.replace("_", " ").title(),
                        "impacto_precio": round(correlacion * 100, 2),
                        "volatilidad": round(min(coef_variacion * 100, 100.0), 2),
                        "correlacion": round(correlacion, 3),
                    }
                )
            except Exception:
                continue

        sensibilidad.sort(key=lambda x: x["impacto_precio"], reverse=True)
        return jsonify(sensibilidad[:10])
    except Exception:
        return jsonify([])


@analisis_bp.route("/datasets/<dataset_id>/clustering", methods=["GET"])
def obtener_clustering(dataset_id):
    cached = almacenamiento.get_cached(dataset_id, "clustering")
    if cached is not None:
        return jsonify(cached)
    try:
        df = almacenamiento.load_dataset_df(dataset_id)
        if df is None:
            return jsonify({"clusters": [], "centroides": [], "columnas": []})

        columnas_clustering = ["area_m2", "habitaciones", "precio", "banos"]
        columnas_disponibles = [col for col in columnas_clustering if col in df.columns]
        if len(columnas_disponibles) < 2:
            return jsonify({"clusters": [], "centroides": [], "columnas": []})

        df_clean = df[columnas_disponibles].dropna().copy()
        if len(df_clean) < 10:
            return jsonify({"clusters": [], "centroides": [], "columnas": []})

        scaler = StandardScaler()
        df_scaled = scaler.fit_transform(df_clean)
        n_clusters = min(4, max(2, len(df_clean) // 10))
        kmeans = KMeans(n_clusters=n_clusters, random_state=42, n_init=10)
        df_clean["cluster"] = kmeans.fit_predict(df_scaled)

        colores = ["#0ea5e9", "#8b5cf6", "#ec4899", "#f59e0b", "#10b981"]
        clusters = []
        for i in range(n_clusters):
            cluster_data = df_clean[df_clean["cluster"] == i]
            caracteristicas = {
                col: {
                    "promedio": round(float(cluster_data[col].mean()), 2),
                    "min": round(float(cluster_data[col].min()), 2),
                    "max": round(float(cluster_data[col].max()), 2),
                }
                for col in columnas_disponibles
            }
            clusters.append(
                {
                    "id": i,
                    "nombre": f"Grupo {i + 1}",
                    "cantidad": int(len(cluster_data)),
                    "caracteristicas": caracteristicas,
                    "color": colores[i % len(colores)],
                }
            )

        centroides = scaler.inverse_transform(kmeans.cluster_centers_)
        centroides_data = []
        for i, centroide in enumerate(centroides):
            centroide_dict = {"cluster": f"Grupo {i + 1}"}
            for j, col in enumerate(columnas_disponibles):
                centroide_dict[col] = round(float(centroide[j]), 2)
            centroides_data.append(centroide_dict)

        payload = {
            "clusters": clusters,
            "centroides": centroides_data,
            "columnas": columnas_disponibles,
        }
        almacenamiento.set_cached(dataset_id, "clustering", payload)
        return jsonify(payload)
    except Exception:
        return jsonify({"clusters": [], "centroides": [], "columnas": []})


@analisis_bp.route("/datasets/<dataset_id>/ranking-caracteristicas-zona", methods=["GET"])
def obtener_ranking_caracteristicas_zona(dataset_id):
    cached = almacenamiento.get_cached(dataset_id, "ranking")
    if cached is not None:
        return jsonify(cached)
    try:
        df = almacenamiento.load_dataset_df(dataset_id)
        if df is None or "precio" not in df.columns or "zona" not in df.columns:
            return jsonify([])

        columnas_numericas = [
            col for col in df.select_dtypes(include=[np.number]).columns.tolist() if col not in ("precio", "zona")
        ]
        if not columnas_numericas:
            return jsonify([])

        df_work = df.copy()
        if is_categorical_series(df_work["zona"]):
            unique_zonas = df_work["zona"].dropna().unique()
            zona_mapping = {zona: idx + 1 for idx, zona in enumerate(unique_zonas)}
            df_work["zona_numerica"] = df_work["zona"].map(zona_mapping)
            df_work["zona_label"] = df_work["zona"].astype(str)
        else:
            df_work["zona_numerica"] = df_work["zona"]
            df_work["zona_label"] = df_work["zona"].apply(lambda x: f"Zona {int(x)}")

        df_norm = normalize_dataframe_numerics(df_work.drop(columns=["zona_label"]))
        df_norm["zona_label"] = df_work["zona_label"]
        columnas_numericas = [
            col
            for col in df_norm.select_dtypes(include=[np.number]).columns.tolist()
            if col not in ("precio", "zona", "zona_numerica")
        ]
        if not columnas_numericas:
            return jsonify([])

        df_clean = df_norm[columnas_numericas + ["precio", "zona_numerica", "zona_label"]].dropna()
        if len(df_clean) < 10:
            return jsonify([])

        ranking_zonas = []
        for zona in sorted(df_clean["zona_numerica"].unique()):
            df_zona = df_clean[df_clean["zona_numerica"] == zona]
            if len(df_zona) < 5:
                continue
            try:
                modelo = RandomForestRegressor(n_estimators=50, random_state=42, n_jobs=-1)
                modelo.fit(df_zona[columnas_numericas], df_zona["precio"])
                caracteristicas_zona = [
                    {"caracteristica": col.replace("_", " ").title(), "importancia": round(float(imp * 100), 2)}
                    for col, imp in zip(columnas_numericas, modelo.feature_importances_)
                ]
                caracteristicas_zona.sort(key=lambda x: x["importancia"], reverse=True)
                ranking_zonas.append(
                    {
                        "zona": str(df_zona["zona_label"].iloc[0]),
                        "zona_id": int(zona),
                        "total_propiedades": int(len(df_zona)),
                        "precio_promedio": round(float(df_zona["precio"].mean()), 2),
                        "caracteristicas": caracteristicas_zona[:10],
                    }
                )
            except Exception:
                continue
        almacenamiento.set_cached(dataset_id, "ranking", ranking_zonas)
        return jsonify(ranking_zonas)
    except Exception:
        return jsonify([])


@analisis_bp.route("/datasets/<dataset_id>/validacion-cruzada", methods=["GET"])
def obtener_validacion_cruzada(dataset_id):
    cached = almacenamiento.get_cached(dataset_id, "validacion")
    if cached is not None:
        return jsonify(cached)
    try:
        df = almacenamiento.load_dataset_df(dataset_id)
        if df is None or "precio" not in df.columns:
            return jsonify({"scores": [], "promedio": 0, "desviacion": 0})

        df = normalize_dataframe_numerics(df)
        columnas_numericas = [
            col for col in df.select_dtypes(include=[np.number]).columns.tolist() if col != "precio"
        ]
        if not columnas_numericas:
            return jsonify({"scores": [], "promedio": 0, "desviacion": 0})

        df_clean = df[columnas_numericas + ["precio"]].dropna()
        if len(df_clean) < 10:
            return jsonify({"scores": [], "promedio": 0, "desviacion": 0})

        X = df_clean[columnas_numericas]
        y = df_clean["precio"]
        modelo_rf = RandomForestRegressor(n_estimators=50, random_state=42, n_jobs=-1)
        modelo_lr = LinearRegression()
        kfold = KFold(n_splits=max(2, min(5, len(df_clean) // 10)), shuffle=True, random_state=42)

        scores_rf = cross_val_score(modelo_rf, X, y, cv=kfold, scoring="r2", n_jobs=-1)
        scores_lr = cross_val_score(modelo_lr, X, y, cv=kfold, scoring="r2", n_jobs=-1)
        scores_rf_mse = -cross_val_score(modelo_rf, X, y, cv=kfold, scoring="neg_mean_squared_error", n_jobs=-1)
        scores_lr_mse = -cross_val_score(modelo_lr, X, y, cv=kfold, scoring="neg_mean_squared_error", n_jobs=-1)

        resultados_por_fold = [
            {
                "fold": i + 1,
                "random_forest_r2": round(float(scores_rf[i]), 4),
                "linear_regression_r2": round(float(scores_lr[i]), 4),
                "random_forest_mse": round(float(scores_rf_mse[i]), 2),
                "linear_regression_mse": round(float(scores_lr_mse[i]), 2),
            }
            for i in range(len(scores_rf))
        ]
        payload = {
            "scores_por_fold": resultados_por_fold,
            "random_forest": {
                "r2_promedio": round(float(scores_rf.mean()), 4),
                "r2_desviacion": round(float(scores_rf.std()), 4),
                "mse_promedio": round(float(scores_rf_mse.mean()), 2),
                "mse_desviacion": round(float(scores_rf_mse.std()), 2),
            },
            "linear_regression": {
                "r2_promedio": round(float(scores_lr.mean()), 4),
                "r2_desviacion": round(float(scores_lr.std()), 4),
                "mse_promedio": round(float(scores_lr_mse.mean()), 2),
                "mse_desviacion": round(float(scores_lr_mse.std()), 2),
            },
        }
        almacenamiento.set_cached(dataset_id, "validacion", payload)
        return jsonify(payload)
    except Exception:
        return jsonify({"scores": [], "promedio": 0, "desviacion": 0})


@analisis_bp.route("/datasets/<dataset_id>/analisis-residuales", methods=["GET"])
def obtener_analisis_residuales(dataset_id):
    cached = almacenamiento.get_cached(dataset_id, "residuales")
    if cached is not None:
        return jsonify(cached)
    try:
        df = almacenamiento.load_dataset_df(dataset_id)
        if df is None or "precio" not in df.columns:
            return jsonify({})

        df = normalize_dataframe_numerics(df)
        columnas_numericas = [
            col for col in df.select_dtypes(include=[np.number]).columns.tolist() if col != "precio"
        ]
        if not columnas_numericas:
            return jsonify({})

        df_clean = df[columnas_numericas + ["precio"]].dropna()
        if len(df_clean) < 10:
            return jsonify({})

        X = df_clean[columnas_numericas]
        y = df_clean["precio"]
        modelo = RandomForestRegressor(n_estimators=100, random_state=42, n_jobs=-1)
        modelo.fit(X, y)

        y_pred = modelo.predict(X)
        residuales = y - y_pred
        mse = mean_squared_error(y, y_pred)
        rmse = np.sqrt(mse)
        r2 = r2_score(y, y_pred)
        std_res = float(residuales.std()) or 1.0
        residuales_estandarizados = residuales / std_res

        residuales_sorted = np.sort(residuales_estandarizados)
        teoricos = np.linspace(-3, 3, len(residuales_sorted))
        step = max(1, len(residuales_sorted) // 100)
        qq_data = [
            {"teorico": round(float(teoricos[i]), 3), "observado": round(float(residuales_sorted[i]), 3)}
            for i in range(0, len(residuales_sorted), step)
        ]

        step_scatter = max(1, len(y_pred) // 200)
        scatter_residuales = [
            {"predicho": round(float(y_pred[idx]), 2), "residual": round(float(residuales.iloc[idx]), 2)}
            for idx in range(0, len(y_pred), step_scatter)
        ]

        counts, bin_edges = np.histogram(residuales, bins=15)
        hist_residuales = [
            {"rango": f"{int(bin_edges[i])}", "frecuencia": int(counts[i])} for i in range(len(counts))
        ]

        outliers = []
        for idx, val in enumerate(residuales_estandarizados):
            if abs(val) > 3:
                outliers.append(
                    {
                        "indice": int(idx),
                        "residual": round(float(residuales.iloc[idx]), 2),
                        "residual_estandarizado": round(float(val), 3),
                        "valor_real": round(float(y.iloc[idx]), 2),
                        "valor_predicho": round(float(y_pred[idx]), 2),
                    }
                )

        payload = {
            "metricas": {
                "mse": round(float(mse), 2),
                "rmse": round(float(rmse), 2),
                "r2": round(float(r2), 4),
                "residual_promedio": round(float(residuales.mean()), 2),
                "residual_std": round(float(residuales.std()), 2),
            },
            "qq_plot": qq_data,
            "scatter_residuales": scatter_residuales,
            "histograma_residuales": hist_residuales,
            "outliers": outliers[:20],
            "total_outliers": len(outliers),
        }
        almacenamiento.set_cached(dataset_id, "residuales", payload)
        return jsonify(payload)
    except Exception:
        return jsonify({})


@analisis_bp.route("/datasets/<dataset_id>/multicolinealidad", methods=["GET"])
def obtener_multicolinealidad(dataset_id):
    cached = almacenamiento.get_cached(dataset_id, "multicolinealidad")
    if cached is not None:
        return jsonify(cached)
    try:
        df = almacenamiento.load_dataset_df(dataset_id)
        if df is None:
            return jsonify({})

        df = normalize_dataframe_numerics(df)
        columnas_numericas = df.select_dtypes(include=[np.number]).columns.tolist()
        if len(columnas_numericas) < 2:
            return jsonify({})

        df_clean = df[columnas_numericas].dropna()
        if len(df_clean) < 3:
            return jsonify({})

        matriz_correlacion = df_clean.corr().fillna(0)
        vif_data = []
        for col in columnas_numericas:
            try:
                X_col = df_clean.drop(columns=[col])
                y_col = df_clean[col]
                modelo = LinearRegression()
                modelo.fit(X_col, y_col)
                r2 = r2_score(y_col, modelo.predict(X_col))
                vif = (1 / (1 - r2)) if r2 < 0.9999 else 999.99
                if vif > 10:
                    nivel, color = "Alto", "danger"
                elif vif > 5:
                    nivel, color = "Medio", "warning"
                else:
                    nivel, color = "Bajo", "success"
                vif_data.append(
                    {
                        "variable": col.replace("_", " ").title(),
                        "vif": round(float(min(vif, 999.99)), 2),
                        "nivel": nivel,
                        "color": color,
                    }
                )
            except Exception:
                continue

        vif_data.sort(key=lambda x: x["vif"], reverse=True)
        pares_alta_correlacion = []
        n = len(columnas_numericas)
        for i in range(n):
            for j in range(i + 1, n):
                corr = matriz_correlacion.iloc[i, j]
                if abs(corr) > 0.7:
                    pares_alta_correlacion.append(
                        {
                            "variable1": columnas_numericas[i].replace("_", " ").title(),
                            "variable2": columnas_numericas[j].replace("_", " ").title(),
                            "correlacion": round(float(corr), 3),
                            "abs_correlacion": round(float(abs(corr)), 3),
                        }
                    )
        pares_alta_correlacion.sort(key=lambda x: x["abs_correlacion"], reverse=True)

        matriz_datos = [
            {
                "x": col1.replace("_", " ").title(),
                "y": col2.replace("_", " ").title(),
                "value": round(float(matriz_correlacion.iloc[i, j]), 3),
            }
            for i, col1 in enumerate(columnas_numericas)
            for j, col2 in enumerate(columnas_numericas)
        ]

        payload = {
            "vif": vif_data,
            "pares_alta_correlacion": pares_alta_correlacion[:15],
            "matriz_correlacion": matriz_datos,
            "variables": [col.replace("_", " ").title() for col in columnas_numericas],
            "resumen": {
                "total_variables": len(columnas_numericas),
                "variables_alto_vif": len([v for v in vif_data if v["vif"] > 10]),
                "pares_correlacionados": len(pares_alta_correlacion),
            },
        }
        almacenamiento.set_cached(dataset_id, "multicolinealidad", payload)
        return jsonify(payload)
    except Exception:
        return jsonify({})