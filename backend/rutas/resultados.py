from flask import Blueprint, jsonify

from servicios.almacenamiento import almacenamiento

resultados_bp = Blueprint("resultados", __name__)


@resultados_bp.route("/experimentos/recientes", methods=["GET"])
def obtener_experimentos_recientes():
    try:
        return jsonify(almacenamiento.list_experimentos(limit=5))
    except Exception:
        return jsonify([])


@resultados_bp.route("/experimentos/<experimento_id>/metricas", methods=["GET"])
def obtener_metricas_experimento(experimento_id):
    try:
        experimento = almacenamiento.get_experimento(experimento_id)
        if not experimento:
            return jsonify({"error": "Experimento no encontrado"}), 404
        return jsonify(
            {
                "metricas": experimento.get("metricas", {}),
                "metricas_por_epoca": experimento.get("metricas_por_epoca", []),
            }
        )
    except Exception as exc:
        return jsonify({"error": str(exc)}), 500


@resultados_bp.route("/experimentos/comparacion", methods=["GET"])
def comparar_experimentos():
    try:
        experimentos = almacenamiento.list_experimentos(estado="completado")
        comparacion = [
            {
                "id": exp["id"],
                "nombre": exp["nombre"],
                "metricas": exp["metricas"],
                "fecha_creacion": exp["fecha_creacion"],
            }
            for exp in experimentos
            if exp.get("metricas")
        ]
        return jsonify(comparacion)
    except Exception:
        return jsonify([])