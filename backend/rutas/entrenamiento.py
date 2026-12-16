import base64
import pickle
import traceback
import uuid
from datetime import datetime

from flask import Blueprint, jsonify, request

from modelos.entrenamiento import GestorEntrenamiento
from servicios.almacenamiento import almacenamiento

entrenamiento_bp = Blueprint("entrenamiento", __name__)


@entrenamiento_bp.route("/entrenamientos", methods=["POST"])
def crear_entrenamiento():
    try:
        configuracion = request.get_json(silent=True) or {}

        if not configuracion.get("dataset_id"):
            return jsonify({"error": "dataset_id es requerido"}), 400
        if not configuracion.get("columnas_entrada"):
            return jsonify({"error": "Debe seleccionar al menos una columna de entrada"}), 400
        if not configuracion.get("columna_objetivo"):
            return jsonify({"error": "Debe seleccionar una columna objetivo"}), 400
        if "validacion_split" not in configuracion:
            configuracion["validacion_split"] = float(configuracion.get("test_size", 0.2))

        df = almacenamiento.load_dataset_df(str(configuracion["dataset_id"]))
        if df is None:
            return jsonify({"error": "Dataset no encontrado"}), 404

        columnas_faltantes = set(
            configuracion["columnas_entrada"] + [configuracion["columna_objetivo"]]
        ) - set(df.columns)
        if columnas_faltantes:
            return (
                jsonify(
                    {
                        "error": f"Columnas no encontradas en el dataset: {', '.join(sorted(columnas_faltantes))}"
                    }
                ),
                400,
            )

        experimento_id = str(uuid.uuid4())
        nombre_experimento = (
            f"Modelo_{configuracion.get('tipo_modelo', 'regresion')}_{datetime.now().strftime('%Y%m%d_%H%M%S')}"
        )

        almacenamiento.create_experimento(
            {
                "id": experimento_id,
                "nombre": nombre_experimento,
                "dataset_id": configuracion["dataset_id"],
                "configuracion": configuracion,
                "estado": "entrenando",
                "fecha_creacion": datetime.now().isoformat(),
                "metricas": {},
                "metricas_por_epoca": [],
                "columnas_entrada": configuracion["columnas_entrada"],
                "columna_objetivo": configuracion["columna_objetivo"],
            }
        )

        try:
            gestor = GestorEntrenamiento(configuracion)
            metricas, metricas_por_epoca = gestor.ejecutar(df)

            modelo_serializado = base64.b64encode(pickle.dumps(gestor.modelo)).decode("utf-8")
            scaler_serializado = base64.b64encode(pickle.dumps(gestor.export_preprocessor())).decode("utf-8")

            datos_actualizacion = {
                "estado": "completado",
                "metricas": metricas,
                "metricas_por_epoca": metricas_por_epoca if metricas_por_epoca else [],
                "modelo_serializado": modelo_serializado,
                "scaler_serializado": scaler_serializado,
            }

            if gestor.matriz_confusion is not None:
                datos_actualizacion["matriz_confusion"] = gestor.matriz_confusion
            if gestor.curva_roc is not None:
                datos_actualizacion["curva_roc"] = gestor.curva_roc
            if gestor.importancia_features is not None:
                datos_actualizacion["importancia_features"] = gestor.importancia_features
            if gestor.distribucion_errores is not None:
                datos_actualizacion["distribucion_errores"] = gestor.distribucion_errores
            if gestor.predicciones_vs_reales is not None:
                datos_actualizacion["predicciones_vs_reales"] = gestor.predicciones_vs_reales
            if gestor.tiempo_por_epoca:
                datos_actualizacion["tiempo_por_epoca"] = gestor.tiempo_por_epoca

            almacenamiento.update_experimento(experimento_id, datos_actualizacion)

            return jsonify(
                {
                    "id": experimento_id,
                    "estado": "completado",
                    "metricas": metricas,
                    "mensaje": "Entrenamiento completado exitosamente",
                }
            )
        except Exception as exc:
            error_detalle = traceback.format_exc()
            almacenamiento.update_experimento(
                experimento_id,
                {"estado": "error", "error": str(exc)},
            )
            return jsonify({"error": str(exc), "detalle": error_detalle}), 500
    except Exception as exc:
        return jsonify({"error": str(exc), "detalle": traceback.format_exc()}), 500


@entrenamiento_bp.route("/experimentos", methods=["GET"], strict_slashes=False)
@entrenamiento_bp.route("/experimentos/", methods=["GET"], strict_slashes=False)
def obtener_experimentos():
    try:
        return jsonify(almacenamiento.list_experimentos()), 200
    except Exception as exc:
        return jsonify({"error": str(exc)}), 500


@entrenamiento_bp.route("/experimentos/<experimento_id>", methods=["GET"])
def obtener_experimento(experimento_id):
    try:
        experimento = almacenamiento.get_experimento(experimento_id)
        if not experimento:
            return jsonify({"error": "Experimento no encontrado"}), 404
        return jsonify(experimento)
    except Exception as exc:
        return jsonify({"error": str(exc)}), 500


@entrenamiento_bp.route("/experimentos/<experimento_id>", methods=["DELETE"])
def eliminar_experimento(experimento_id):
    try:
        eliminado = almacenamiento.delete_experimento(experimento_id)
        if not eliminado:
            return jsonify({"error": "Experimento no encontrado"}), 404
        return jsonify({"mensaje": "Experimento eliminado correctamente"})
    except Exception as exc:
        return jsonify({"error": str(exc)}), 500