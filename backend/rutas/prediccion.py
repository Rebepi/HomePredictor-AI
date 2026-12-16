import base64
import pickle

import numpy as np
import pandas as pd
import torch
from flask import Blueprint, jsonify, request

from modelos.entrenamiento import RedNeuronal
from servicios.almacenamiento import almacenamiento
from servicios.preprocesador import encode_single_value, parse_semantic_value

prediccion_bp = Blueprint("prediccion", __name__)


@prediccion_bp.route("/prediccion", methods=["POST"])
def realizar_prediccion():
    try:
        datos_request = request.get_json(silent=True) or {}
        experimento_id = datos_request.get("experimento_id")
        datos_entrada = datos_request.get("datos")

        if not experimento_id or not datos_entrada:
            return jsonify({"error": "experimento_id y datos son requeridos"}), 400

        exp_data = almacenamiento.get_experimento(str(experimento_id), include_blobs=True)
        if not exp_data:
            return jsonify({"error": "Experimento no encontrado"}), 404

        if exp_data.get("estado") != "completado":
            return jsonify({"error": "El modelo no ha completado el entrenamiento"}), 400

        configuracion = exp_data.get("configuracion", {})
        columnas_entrada = configuracion.get("columnas_entrada", [])
        if not columnas_entrada:
            return jsonify({"error": "No se encontraron columnas de entrada en la configuracion"}), 400

        modelo_data = exp_data.get("modelo_serializado")
        scaler_data = exp_data.get("scaler_serializado")
        if not modelo_data or not scaler_data:
            return jsonify({"error": "Modelo no encontrado en el experimento"}), 400

        loaded_scaler = pickle.loads(base64.b64decode(scaler_data))
        if isinstance(loaded_scaler, dict) and "scaler" in loaded_scaler:
            scaler = loaded_scaler["scaler"]
            y_scaler = loaded_scaler.get("y_scaler")
            feature_encoders = loaded_scaler.get("feature_encoders") or {}
        else:
            scaler = loaded_scaler
            y_scaler = None
            feature_encoders = {}

        df_train = almacenamiento.load_dataset_df(str(configuracion["dataset_id"]))
        autocompletar = bool(datos_request.get("autocompletar_faltantes", False))

        valores_vector = []
        for columna in columnas_entrada:
            col_meta = feature_encoders.get(columna)
            valor = datos_entrada.get(columna)
            if valor is None or valor == "":
                if autocompletar:
                    if col_meta and "median" in col_meta:
                        valores_vector.append(float(col_meta["median"]))
                    elif df_train is not None and columna in df_train.columns:
                        parsed_series = df_train[columna].apply(lambda v: parse_semantic_value(columna, v)).dropna()
                        valores_vector.append(float(parsed_series.median()) if len(parsed_series) > 0 else 1.0)
                    else:
                        valores_vector.append(1.0)
                else:
                    return jsonify({"error": f"Falta el valor para la columna: {columna}"}), 400
            else:
                valores_vector.append(encode_single_value(columna, valor, col_meta))

        X_arr = np.array([valores_vector], dtype=np.float64)
        X_scaled = scaler.transform(X_arr)

        tipo_modelo = configuracion.get("tipo_modelo", "regresion")
        if tipo_modelo == "red_neuronal":
            modelo_state = pickle.loads(base64.b64decode(modelo_data))
            entrada_dim = X_scaled.shape[1]
            salida_dim = int(modelo_state.get("output_dim", 1))
            modelo = RedNeuronal(entrada_dim, salida_dim)
            modelo.load_state_dict(modelo_state["state_dict"])
            modelo.eval()
            with torch.no_grad():
                salida = modelo(torch.FloatTensor(X_scaled))
                if salida.shape[1] > 1:
                    _, prediccion = torch.max(salida, 1)
                    precio_predicho = float(prediccion.numpy()[0])
                else:
                    raw_pred = salida.numpy().reshape(-1, 1)
                    if y_scaler is not None:
                        precio_predicho = float(y_scaler.inverse_transform(raw_pred)[0][0])
                    else:
                        precio_predicho = float(raw_pred[0][0])
        else:
            modelo = pickle.loads(base64.b64decode(modelo_data))
            precio_predicho = float(modelo.predict(X_scaled)[0])

        precio_predicho = max(0.0, precio_predicho)
        precio_seguro = max(precio_predicho, 1.0)

        area_m2 = parse_semantic_value("area_m2", datos_entrada.get("area_m2")) or 100.0
        habitaciones = parse_semantic_value("habitaciones", datos_entrada.get("habitaciones")) or 3.0
        ano_construccion = parse_semantic_value("ano_construccion", datos_entrada.get("ano_construccion")) or 2015.0
        zona = parse_semantic_value("zona", datos_entrada.get("zona")) or 2.0
        estado_conservacion = parse_semantic_value("estado_conservacion", datos_entrada.get("estado_conservacion")) or 3.0

        antiguedad = max(0.0, 2026.0 - ano_construccion)
        tiempo_vida_estimado = int(100 + estado_conservacion * 10 - antiguedad * 0.8)
        tiempo_vida_estimado = max(30, min(150, tiempo_vida_estimado))

        if zona in (1.0, 2.0):
            tendencia = "subida"
        elif zona >= 4.0:
            tendencia = "bajada"
        else:
            tendencia = "estable"

        metricas = exp_data.get("metricas", {})
        if "r2_score" in metricas:
            confianza = min(98.0, max(65.0, float(metricas["r2_score"]) * 100.0))
        elif "precision" in metricas:
            confianza = min(98.0, max(65.0, float(metricas["precision"]) * 100.0))
        else:
            confianza = 85.0

        importancia_features = exp_data.get("importancia_features", [])
        if importancia_features:
            factores = [
                {"nombre": f["feature"], "impacto": round(float(f["importancia"]) * 100.0, 2)}
                for f in importancia_features[:5]
            ]
        else:
            factores = [
                {"nombre": "Area", "impacto": 25.0},
                {"nombre": "Zona", "impacto": 20.0},
                {"nombre": "Habitaciones", "impacto": 15.0},
                {"nombre": "Estado", "impacto": 15.0},
                {"nombre": "Antiguedad", "impacto": 10.0},
            ]

        demanda_score = 50.0
        if zona in (1.0, 2.0):
            demanda_score += 25.0
        if 80.0 < area_m2 < 160.0:
            demanda_score += 15.0
        if 2.0 <= habitaciones <= 4.0:
            demanda_score += 10.0
        demanda_score = min(100.0, demanda_score)

        if demanda_score >= 80:
            nivel_demanda, tiempo_venta_min, tiempo_venta_max = "Alta", 15, 30
        elif demanda_score >= 60:
            nivel_demanda, tiempo_venta_min, tiempo_venta_max = "Media-Alta", 30, 60
        elif demanda_score >= 40:
            nivel_demanda, tiempo_venta_min, tiempo_venta_max = "Media", 60, 90
        else:
            nivel_demanda, tiempo_venta_min, tiempo_venta_max = "Baja", 90, 180

        if zona in (1.0, 2.0):
            tasa_revalorizacion_anual = 0.05
        elif zona == 3.0:
            tasa_revalorizacion_anual = 0.04
        elif zona == 4.0:
            tasa_revalorizacion_anual = 0.02
        else:
            tasa_revalorizacion_anual = 0.01

        revalorizacion_1_ano = precio_predicho * (1 + tasa_revalorizacion_anual)
        revalorizacion_3_anos = precio_predicho * ((1 + tasa_revalorizacion_anual) ** 3)
        revalorizacion_5_anos = precio_predicho * ((1 + tasa_revalorizacion_anual) ** 5)
        revalorizacion_10_anos = precio_predicho * ((1 + tasa_revalorizacion_anual) ** 10)

        precio_alquiler_base = precio_seguro * 0.004
        if zona in (1.0, 2.0):
            precio_alquiler_base *= 1.3
        elif zona == 3.0:
            precio_alquiler_base *= 1.1
        elif zona == 4.0:
            precio_alquiler_base *= 0.9
        else:
            precio_alquiler_base *= 0.7

        if habitaciones <= 1:
            precio_alquiler_base *= 0.8
        elif habitaciones == 3:
            precio_alquiler_base *= 1.2
        elif habitaciones >= 4:
            precio_alquiler_base *= 1.4

        ingreso_mensual = precio_alquiler_base
        ingreso_anual = ingreso_mensual * 12
        roi_anual = (ingreso_anual / precio_seguro) * 100
        gastos_anuales = ingreso_anual * 0.25
        ingreso_neto_anual = ingreso_anual - gastos_anuales
        anos_recuperacion = (precio_seguro / ingreso_neto_anual) if ingreso_neto_anual > 0 else 999

        score_riesgo = 50.0
        if zona in (1.0, 2.0):
            score_riesgo -= 15
        elif zona >= 4.0:
            score_riesgo += 15
        if antiguedad > 30:
            score_riesgo += 15
        elif antiguedad < 5:
            score_riesgo -= 10
        score_riesgo += -10 if estado_conservacion >= 3 else 10
        if roi_anual < 3:
            score_riesgo += 10
        elif roi_anual > 7:
            score_riesgo -= 10
        score_riesgo = max(0.0, min(100.0, score_riesgo))

        if score_riesgo < 30:
            nivel_riesgo, color_riesgo = "Bajo", "success"
        elif score_riesgo < 50:
            nivel_riesgo, color_riesgo = "Medio-Bajo", "info"
        elif score_riesgo < 70:
            nivel_riesgo, color_riesgo = "Medio", "warning"
        else:
            nivel_riesgo, color_riesgo = "Alto", "danger"

        costos_mantenimiento_base = area_m2 * 15
        if antiguedad < 5:
            factor_antiguedad = 0.5
        elif antiguedad < 15:
            factor_antiguedad = 1.0
        elif antiguedad < 30:
            factor_antiguedad = 1.5
        else:
            factor_antiguedad = 2.0

        costos_mantenimiento = costos_mantenimiento_base * factor_antiguedad
        if estado_conservacion >= 4:
            costos_mantenimiento *= 0.7
        elif estado_conservacion == 2:
            costos_mantenimiento *= 1.3
        elif estado_conservacion <= 1:
            costos_mantenimiento *= 1.6
        costos_mensuales = costos_mantenimiento / 12

        return jsonify(
            {
                "precio_predicho": round(precio_predicho, 2),
                "tiempo_vida_estimado": tiempo_vida_estimado,
                "tendencia_precio": tendencia,
                "confianza": round(confianza, 2),
                "factores_importantes": factores,
                "tiempo_venta": {
                    "dias_minimo": tiempo_venta_min,
                    "dias_maximo": tiempo_venta_max,
                    "nivel_demanda": nivel_demanda,
                    "score_demanda": round(demanda_score, 2),
                },
                "revalorizacion": {
                    "tasa_anual": round(tasa_revalorizacion_anual * 100, 2),
                    "valor_1_ano": round(revalorizacion_1_ano, 2),
                    "incremento_1_ano": round(revalorizacion_1_ano - precio_predicho, 2),
                    "valor_3_anos": round(revalorizacion_3_anos, 2),
                    "incremento_3_anos": round(revalorizacion_3_anos - precio_predicho, 2),
                    "valor_5_anos": round(revalorizacion_5_anos, 2),
                    "incremento_5_anos": round(revalorizacion_5_anos - precio_predicho, 2),
                    "valor_10_anos": round(revalorizacion_10_anos, 2),
                    "incremento_10_anos": round(revalorizacion_10_anos - precio_predicho, 2),
                },
                "rentabilidad_alquiler": {
                    "ingreso_mensual": round(ingreso_mensual, 2),
                    "ingreso_anual": round(ingreso_anual, 2),
                    "roi_anual": round(roi_anual, 2),
                    "gastos_anuales": round(gastos_anuales, 2),
                    "ingreso_neto_anual": round(ingreso_neto_anual, 2),
                    "anos_recuperacion": round(anos_recuperacion, 1) if anos_recuperacion < 999 else 999,
                },
                "riesgo_inversion": {
                    "score_riesgo": round(score_riesgo, 2),
                    "nivel_riesgo": nivel_riesgo,
                    "color_riesgo": color_riesgo,
                    "factores_riesgo": [
                        {
                            "factor": "Ubicacion",
                            "impacto": "positivo" if zona in (1.0, 2.0) else "negativo" if zona >= 4.0 else "neutral",
                        },
                        {
                            "factor": "Antiguedad",
                            "impacto": "positivo" if antiguedad < 10 else "negativo" if antiguedad > 30 else "neutral",
                        },
                        {
                            "factor": "Estado",
                            "impacto": "positivo" if estado_conservacion >= 3 else "negativo",
                        },
                    ],
                },
                "costos_mantenimiento": {
                    "costo_anual": round(costos_mantenimiento, 2),
                    "costo_mensual": round(costos_mensuales, 2),
                    "porcentaje_valor": round((costos_mantenimiento / precio_seguro) * 100, 2),
                },
            }
        )
    except Exception as exc:
        return jsonify({"error": str(exc)}), 500