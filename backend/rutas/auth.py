from flask import Blueprint, jsonify, request

from config import Config
from servicios.almacenamiento import almacenamiento
from servicios.biometria import motor_biometria

auth_bp = Blueprint("auth", __name__)


def _extract_bearer_token() -> str:
    header = request.headers.get("Authorization", "")
    if header.startswith("Bearer "):
        return header[7:].strip()
    return ""


@auth_bp.route("/auth/detectar-rostro", methods=["POST"])
def detectar_rostro():
    datos = request.get_json(silent=True) or {}
    imagen = datos.get("imagen")
    if not imagen:
        return jsonify({"error": "Imagen requerida"}), 400
    try:
        telemetry = motor_biometria.detect_face_telemetry(imagen)
        return jsonify(telemetry)
    except Exception as exc:
        return jsonify({"detected": False, "error": str(exc)}), 400


@auth_bp.route("/auth/registro", methods=["POST"])
def registrar_usuario():
    datos = request.get_json(silent=True) or {}
    nombre = str(datos.get("nombre", "")).strip()
    email = str(datos.get("email", "")).strip().lower()
    password = str(datos.get("password", ""))
    imagen = datos.get("imagen")

    if len(nombre) < 2:
        return jsonify({"error": "Ingresa un nombre valido de al menos 2 caracteres"}), 400
    if "@" not in email or "." not in email:
        return jsonify({"error": "Ingresa un correo electronico valido"}), 400
    if len(password) < 6:
        return jsonify({"error": "La contrasena debe tener al menos 6 caracteres"}), 400

    embedding = None
    if imagen:
        try:
            embedding, _ = motor_biometria.extract_embedding(imagen)
        except ValueError as exc:
            return jsonify({"error": str(exc)}), 400
        except Exception as exc:
            return jsonify({"error": f"No se pudo procesar el rostro: {exc}"}), 400

    try:
        user = almacenamiento.create_user(nombre, email, password, face_embedding=embedding)
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 409

    token = almacenamiento.create_session(user["id"])
    return jsonify({
        "token": token,
        "usuario": user,
        "mensaje": "Cuenta creada correctamente",
    }), 201


@auth_bp.route("/auth/login", methods=["POST"])
def login_password():
    datos = request.get_json(silent=True) or {}
    email = str(datos.get("email", "")).strip().lower()
    password = str(datos.get("password", ""))
    if not email or not password:
        return jsonify({"error": "Correo y contrasena requeridos"}), 400

    user = almacenamiento.authenticate_password(email, password)
    if not user:
        return jsonify({"error": "Credenciales incorrectas"}), 401

    token = almacenamiento.create_session(user["id"])
    return jsonify({
        "token": token,
        "usuario": user,
        "metodo": "password",
    })


@auth_bp.route("/auth/login-facial", methods=["POST"])
def login_facial():
    datos = request.get_json(silent=True) or {}
    imagen = datos.get("imagen")
    if not imagen:
        return jsonify({"error": "Captura facial requerida"}), 400

    enrolled = almacenamiento.list_enrolled_face_users()
    if not enrolled:
        return jsonify({
            "error": "Aun no hay rostros registrados. Crea una cuenta con tu rostro o activalo en tu perfil."
        }), 404

    try:
        probe_embedding, telemetry = motor_biometria.extract_embedding(imagen)
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 400
    except Exception as exc:
        return jsonify({"error": f"Error en analisis biometrico: {exc}"}), 400

    best_user = None
    best_score = -1.0
    for candidate in enrolled:
        emb = candidate.get("face_embedding")
        if not emb:
            continue
        score = motor_biometria.compare_embeddings(probe_embedding, emb)
        if score > best_score:
            best_score = score
            best_user = candidate

    confidence_pct = round(max(0.0, min(100.0, ((best_score + 0.1) / 0.85) * 100.0)), 1)
    if not best_user or best_score < Config.FACE_MATCH_THRESHOLD:
        return jsonify({
            "error": "Rostro no reconocido. Verifica iluminacion o inicia sesion con correo.",
            "similitud": round(best_score, 4),
            "confianza": confidence_pct,
        }), 401

    clean_user = {k: v for k, v in best_user.items() if k != "face_embedding"}
    token = almacenamiento.create_session(clean_user["id"])
    return jsonify({
        "token": token,
        "usuario": clean_user,
        "metodo": "facial",
        "similitud": round(best_score, 4),
        "confianza": confidence_pct,
        "telemetria": telemetry,
    })


@auth_bp.route("/auth/registrar-rostro", methods=["POST"])
def registrar_rostro_actual():
    token = _extract_bearer_token()
    user = almacenamiento.get_user_by_token(token)
    if not user:
        return jsonify({"error": "Sesion no autorizada"}), 401

    datos = request.get_json(silent=True) or {}
    imagen = datos.get("imagen")
    if not imagen:
        return jsonify({"error": "Captura facial requerida"}), 400

    try:
        embedding, telemetry = motor_biometria.extract_embedding(imagen)
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 400
    except Exception as exc:
        return jsonify({"error": f"No se pudo extraer el perfil biometrico: {exc}"}), 400

    updated = almacenamiento.update_user_face(user["id"], embedding)
    return jsonify({
        "usuario": updated,
        "telemetria": telemetry,
        "mensaje": "Rostro vinculado correctamente a tu cuenta",
    })


@auth_bp.route("/auth/me", methods=["GET"])
def obtener_perfil():
    token = _extract_bearer_token()
    user = almacenamiento.get_user_by_token(token)
    if not user:
        return jsonify({"error": "Sesion invalida o expirada"}), 401
    return jsonify({"usuario": user})


@auth_bp.route("/auth/logout", methods=["POST"])
def cerrar_sesion():
    token = _extract_bearer_token()
    if token:
        almacenamiento.revoke_session(token)
    return jsonify({"mensaje": "Sesion cerrada"})