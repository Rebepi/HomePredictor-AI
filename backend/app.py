import logging
from flask import Flask, jsonify
from flask_cors import CORS

from config import Config
from rutas.analisis_avanzado import analisis_bp
from rutas.analisis_mercado import mercado_bp
from rutas.auth import auth_bp
from rutas.datasets import datasets_bp
from rutas.entrenamiento import entrenamiento_bp
from rutas.prediccion import prediccion_bp
from rutas.resultados import resultados_bp
from servicios.almacenamiento import almacenamiento
from servicios.biometria import motor_biometria


def create_app() -> Flask:
    flask_app = Flask(__name__)
    flask_app.config.from_object(Config)
    flask_app.url_map.strict_slashes = False

    logging.getLogger("werkzeug").setLevel(logging.WARNING)

    CORS(
        flask_app,
        resources={
            r"/api/*": {
                "origins": Config.CORS_ORIGINS,
                "methods": ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
                "allow_headers": ["Content-Type", "Authorization"],
            }
        },
    )

    flask_app.register_blueprint(auth_bp, url_prefix="/api")
    flask_app.register_blueprint(datasets_bp, url_prefix="/api")
    flask_app.register_blueprint(entrenamiento_bp, url_prefix="/api")
    flask_app.register_blueprint(resultados_bp, url_prefix="/api")
    flask_app.register_blueprint(prediccion_bp, url_prefix="/api")
    flask_app.register_blueprint(analisis_bp, url_prefix="/api")
    flask_app.register_blueprint(mercado_bp, url_prefix="/api")

    @flask_app.route("/api/health", methods=["GET"])
    def health():
        return jsonify(
            {
                "status": "ok",
                "biometria": motor_biometria.status(),
                "estadisticas": almacenamiento.get_dashboard_stats(),
            }
        )

    @flask_app.route("/api/estadisticas", methods=["GET"])
    def obtener_estadisticas():
        try:
            return jsonify(almacenamiento.get_dashboard_stats())
        except Exception:
            return jsonify(
                {
                    "total_datasets": 0,
                    "total_experimentos": 0,
                    "experimentos_activos": 0,
                    "ultimo_entrenamiento": None,
                    "rostros_registrados": 0,
                }
            )

    @flask_app.route("/api/dashboard/resumen", methods=["GET"])
    def obtener_dashboard_resumen():
        try:
            return jsonify(almacenamiento.get_dashboard_overview())
        except Exception as exc:
            return jsonify({"error": str(exc)}), 500

    @flask_app.route("/api/test", methods=["GET"])
    def test():
        return jsonify({"mensaje": "API funcionando correctamente"})

    return flask_app


app = create_app()

if __name__ == "__main__":
    print(f"Home Predictor API iniciada en http://{Config.APP_HOST}:{Config.APP_PORT}", flush=True)
    app.run(debug=False, port=Config.APP_PORT, host=Config.APP_HOST, use_reloader=False)