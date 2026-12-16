from flask import Blueprint, jsonify

from servicios.almacenamiento import almacenamiento
from servicios.analisis_mercado import ServicioAnalisisMercado

mercado_bp = Blueprint("mercado", __name__)


@mercado_bp.route("/datasets/<dataset_id>/segmentacion-mercado", methods=["GET"])
def obtener_segmentacion_mercado(dataset_id):
    cached = almacenamiento.get_cached(dataset_id, "mercado_segmentacion")
    if cached is not None:
        return jsonify(cached)
    try:
        df = almacenamiento.load_dataset_df(dataset_id)
        if df is None:
            return jsonify({"distribucion": [], "estadisticas": {}, "total_propiedades": 0})

        df_segmentado, stats = ServicioAnalisisMercado.segmentar_mercado(df)
        distribucion = [
            {
                "segmento": segmento.title(),
                "cantidad": datos["cantidad"],
                "precio_promedio": datos["precio_promedio"],
                "precio_min": datos["precio_min"],
                "precio_max": datos["precio_max"],
                "porcentaje": datos["porcentaje"],
                "area_promedio": datos.get("area_promedio", 0),
            }
            for segmento, datos in stats.items()
        ]
        payload = {
            "distribucion": distribucion,
            "estadisticas": stats,
            "total_propiedades": len(df_segmentado),
        }
        almacenamiento.set_cached(dataset_id, "mercado_segmentacion", payload)
        return jsonify(payload)
    except Exception as exc:
        return jsonify({"error": str(exc), "distribucion": [], "estadisticas": {}}), 500


@mercado_bp.route("/datasets/<dataset_id>/anomalias-precios", methods=["GET"])
def obtener_anomalias_precios(dataset_id):
    cached = almacenamiento.get_cached(dataset_id, "mercado_anomalias")
    if cached is not None:
        return jsonify(cached)
    try:
        df = almacenamiento.load_dataset_df(dataset_id)
        if df is None:
            return jsonify({"gangas": [], "sobrevaloradas": [], "resumen": {}})

        anomalias, conteo = ServicioAnalisisMercado.detectar_anomalias_precios(df)
        gangas = [a for a in anomalias if a["tipo"] == "ganga"]
        sobrevaloradas = [a for a in anomalias if a["tipo"] == "sobrevalorada"]
        total = conteo["gangas"] + conteo["sobrevaloradas"] + conteo["normales"]

        payload = {
            "gangas": gangas,
            "sobrevaloradas": sobrevaloradas,
            "resumen": {
                "total_gangas": conteo["gangas"],
                "total_sobrevaloradas": conteo["sobrevaloradas"],
                "total_normales": conteo["normales"],
                "porcentaje_gangas": round(conteo["gangas"] / total * 100, 2) if total > 0 else 0,
                "porcentaje_sobrevaloradas": round(conteo["sobrevaloradas"] / total * 100, 2) if total > 0 else 0,
            },
        }
        almacenamiento.set_cached(dataset_id, "mercado_anomalias", payload)
        return jsonify(payload)
    except Exception as exc:
        return jsonify({"error": str(exc), "gangas": [], "sobrevaloradas": [], "resumen": {}}), 500


@mercado_bp.route("/datasets/<dataset_id>/score-inversion", methods=["GET"])
def obtener_score_inversion(dataset_id):
    cached = almacenamiento.get_cached(dataset_id, "mercado_inversion")
    if cached is not None:
        return jsonify(cached)
    try:
        df = almacenamiento.load_dataset_df(dataset_id)
        if df is None:
            return jsonify({"propiedades": [], "estadisticas": {}})

        scores = ServicioAnalisisMercado.calcular_score_inversion(df)
        if scores:
            score_promedio = sum(s["score_inversion"] for s in scores) / len(scores)
            excelentes = len([s for s in scores if s["score_inversion"] >= 80])
            muy_buenos = len([s for s in scores if 65 <= s["score_inversion"] < 80])
            buenos = len([s for s in scores if 50 <= s["score_inversion"] < 65])
            regulares = len([s for s in scores if 35 <= s["score_inversion"] < 50])
            bajos = len([s for s in scores if s["score_inversion"] < 35])
        else:
            score_promedio = 0
            excelentes = muy_buenos = buenos = regulares = bajos = 0

        payload = {
            "propiedades": scores,
            "estadisticas": {
                "score_promedio": round(score_promedio, 2),
                "total_propiedades": len(scores),
                "distribucion": {
                    "excelente": excelentes,
                    "muy_bueno": muy_buenos,
                    "bueno": buenos,
                    "regular": regulares,
                    "bajo": bajos,
                },
            },
        }
        almacenamiento.set_cached(dataset_id, "mercado_inversion", payload)
        return jsonify(payload)
    except Exception as exc:
        return (
            jsonify(
                {
                    "error": str(exc),
                    "propiedades": [],
                    "estadisticas": {
                        "score_promedio": 0,
                        "total_propiedades": 0,
                        "distribucion": {
                            "excelente": 0,
                            "muy_bueno": 0,
                            "bueno": 0,
                            "regular": 0,
                            "bajo": 0,
                        },
                    },
                }
            ),
            500,
        )


@mercado_bp.route("/datasets/<dataset_id>/analisis-completo-mercado", methods=["GET"])
def obtener_analisis_completo_mercado(dataset_id):
    try:
        df = almacenamiento.load_dataset_df(dataset_id)
        if df is None:
            return jsonify({"error": "Dataset no encontrado"}), 404

        df_segmentado, stats_segmentos = ServicioAnalisisMercado.segmentar_mercado(df)
        anomalias, conteo_anomalias = ServicioAnalisisMercado.detectar_anomalias_precios(df)
        scores = ServicioAnalisisMercado.calcular_score_inversion(df)

        return jsonify(
            {
                "segmentacion": {
                    "estadisticas": stats_segmentos,
                    "total": len(df_segmentado),
                },
                "anomalias": {
                    "gangas_destacadas": [a for a in anomalias if a["tipo"] == "ganga"][:10],
                    "sobrevaloradas_destacadas": [a for a in anomalias if a["tipo"] == "sobrevalorada"][:10],
                    "resumen": conteo_anomalias,
                },
                "inversion": {
                    "mejores_oportunidades": scores[:10],
                    "score_promedio": round(sum(s["score_inversion"] for s in scores) / len(scores), 2)
                    if scores
                    else 0,
                },
            }
        )
    except Exception as exc:
        return jsonify({"error": str(exc)}), 500