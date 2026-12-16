import base64
from io import BytesIO
from pathlib import Path

import cv2
import numpy as np
import pytest

import app as app_module
from app import create_app
import rutas.analisis_avanzado as analisis_mod
import rutas.analisis_mercado as mercado_mod
import rutas.auth as auth_mod
import rutas.datasets as datasets_mod
import rutas.entrenamiento as entreno_mod
import rutas.prediccion as pred_mod
import rutas.resultados as res_mod
from servicios.almacenamiento import AlmacenamientoLocal


@pytest.fixture()
def client(tmp_path: Path):
    storage = AlmacenamientoLocal(
        db_path=str(tmp_path / "test.db"),
        datasets_dir=str(tmp_path / "datasets"),
    )
    for module in (
        app_module,
        auth_mod,
        datasets_mod,
        entreno_mod,
        res_mod,
        pred_mod,
        mercado_mod,
        analisis_mod,
    ):
        module.almacenamiento = storage

    flask_app = create_app()
    flask_app.config["TESTING"] = True
    return flask_app.test_client()


def test_health_dashboard_and_seeded_dataset(client):
    health = client.get("/api/health")
    assert health.status_code == 200
    payload = health.get_json()
    assert payload["status"] == "ok"
    assert payload["biometria"]["detector_cargado"] is True
    assert payload["biometria"]["reconocedor_cargado"] is True

    datasets = client.get("/api/datasets").get_json()
    assert isinstance(datasets, list)
    assert len(datasets) >= 1

    resumen = client.get("/api/dashboard/resumen")
    assert resumen.status_code == 200
    resumen_data = resumen.get_json()
    assert resumen_data["mercado"]["total_propiedades"] == 1059
    assert resumen_data["mejor_modelo"] is not None
    assert len(resumen_data["precios_por_zona"]) >= 3
    assert len(resumen_data["distribucion_precios"]) >= 5


def test_auth_lifecycle_and_face_telemetry(client):
    reg = client.post(
        "/api/auth/registro",
        json={
            "nombre": "Ana Torres",
            "email": "ana@example.com",
            "password": "Password123!",
        },
    )
    assert reg.status_code == 201
    reg_data = reg.get_json()
    token = reg_data["token"]
    assert reg_data["usuario"]["email"] == "ana@example.com"

    me = client.get("/api/auth/me", headers={"Authorization": f"Bearer {token}"})
    assert me.status_code == 200
    assert me.get_json()["usuario"]["nombre"] == "Ana Torres"

    bad = client.post(
        "/api/auth/login",
        json={"email": "ana@example.com", "password": "wrong"},
    )
    assert bad.status_code == 401

    good = client.post(
        "/api/auth/login",
        json={"email": "ana@example.com", "password": "Password123!"},
    )
    assert good.status_code == 200

    blank = np.full((240, 320, 3), 180, dtype=np.uint8)
    ok, enc = cv2.imencode(".jpg", blank)
    assert ok
    b64 = "data:image/jpeg;base64," + base64.b64encode(enc.tobytes()).decode("ascii")
    tel = client.post("/api/auth/detectar-rostro", json={"imagen": b64})
    assert tel.status_code == 200
    assert tel.get_json()["detected"] is False

    out = client.post("/api/auth/logout", headers={"Authorization": f"Bearer {token}"})
    assert out.status_code == 200
    expired = client.get("/api/auth/me", headers={"Authorization": f"Bearer {token}"})
    assert expired.status_code == 401


def test_real_dataset_train_rf_and_pytorch_with_categoricals(client):
    datasets = client.get("/api/datasets").get_json()
    ds_id = datasets[0]["id"]
    cols = [c["nombre"] for c in client.get(f"/api/datasets/{ds_id}/columnas").get_json()]
    feature_cols = [c for c in cols if c != "precio"]
    assert "zona" in feature_cols
    assert "calefaccion" in feature_cols

    rf_res = client.post(
        "/api/entrenamientos",
        json={
            "dataset_id": ds_id,
            "tipo_modelo": "regresion",
            "columnas_entrada": feature_cols,
            "columna_objetivo": "precio",
            "validacion_split": 0.2,
        },
    )
    assert rf_res.status_code == 200, rf_res.get_json()
    rf_data = rf_res.get_json()
    assert rf_data["metricas"]["r2_score"] > 0.75

    nn_res = client.post(
        "/api/entrenamientos",
        json={
            "dataset_id": ds_id,
            "tipo_modelo": "red_neuronal",
            "columnas_entrada": feature_cols,
            "columna_objetivo": "precio",
            "tasa_aprendizaje": 0.005,
            "epocas": 30,
            "tamano_lote": 32,
            "validacion_split": 0.2,
        },
    )
    assert nn_res.status_code == 200, nn_res.get_json()
    nn_data = nn_res.get_json()
    assert nn_data["metricas"]["r2_score"] > 0.65

    sample_input = {
        "area_m2": 135,
        "habitaciones": 3,
        "banos": 2,
        "garaje": "1",
        "ano_construccion": 2019,
        "distancia_centro_km": 2.5,
        "piso": 4,
        "ascensor": "1",
        "balcon": "No",
        "calefaccion": "Si",
        "aire_acondicionado": "1",
        "estado_conservacion": "Regular",
        "orientacion": "Sur",
        "plantas_edificio": 6,
        "zona": "Centro",
    }

    for exp_id in (rf_data["id"], nn_data["id"]):
        pred = client.post(
            "/api/prediccion",
            json={"experimento_id": exp_id, "datos": sample_input},
        )
        assert pred.status_code == 200, pred.get_json()
        p = pred.get_json()
        assert 50000 < p["precio_predicho"] < 2000000
        assert p["rentabilidad_alquiler"]["roi_anual"] > 0

    quick = client.post(
        "/api/prediccion",
        json={
            "experimento_id": rf_data["id"],
            "autocompletar_faltantes": True,
            "datos": {"area_m2": 140, "habitaciones": 3, "zona": 2},
        },
    )
    assert quick.status_code == 200
    assert quick.get_json()["precio_predicho"] > 50000


def test_real_dataset_cleaning_market_and_all_advanced_endpoints(client):
    ds_id = client.get("/api/datasets").get_json()[0]["id"]

    for ep in (
        "columnas",
        "vista-previa?pagina=1",
        "correlacion",
        "estadisticas",
        "mapa-calor",
        "datos-3d",
        "histograma-precio",
        "boxplot-zonas",
        "serie-temporal",
    ):
        resp = client.get(f"/api/datasets/{ds_id}/{ep}")
        assert resp.status_code == 200, ep
        assert resp.get_json(), f"Respuesta vacia en {ep}"

    limpieza = client.post(
        f"/api/datasets/{ds_id}/limpiar",
        json={
            "eliminar_nulos": True,
            "eliminar_duplicados": True,
            "codificar_categoricas": True,
            "detectar_outliers": False,
            "normalizar": False,
        },
    )
    assert limpieza.status_code == 200
    clean_id = limpieza.get_json()["dataset_limpio_id"]
    clean_cols = client.get(f"/api/datasets/{clean_id}/columnas").get_json()
    assert all("int" in c["tipo"] or "float" in c["tipo"] for c in clean_cols)

    seg = client.get(f"/api/datasets/{ds_id}/segmentacion-mercado").get_json()
    assert len(seg["distribucion"]) == 3
    anom = client.get(f"/api/datasets/{ds_id}/anomalias-precios").get_json()
    assert anom["resumen"]["total_normales"] > 0
    inv = client.get(f"/api/datasets/{ds_id}/score-inversion").get_json()
    assert len(inv["propiedades"]) == 1059

    assert len(client.get(f"/api/datasets/{ds_id}/analisis-radar").get_json()) == 5
    sankey = client.get(f"/api/datasets/{ds_id}/sankey-flujo").get_json()
    assert len(sankey["nodes"]) > 0 and len(sankey["links"]) > 0
    assert len(client.get(f"/api/datasets/{ds_id}/grafico-burbujas").get_json()) > 0
    assert len(client.get(f"/api/datasets/{ds_id}/analisis-sensibilidad").get_json()) >= 5
    clust = client.get(f"/api/datasets/{ds_id}/clustering").get_json()
    assert len(clust["clusters"]) >= 2
    assert len(client.get(f"/api/datasets/{ds_id}/ranking-caracteristicas-zona").get_json()) >= 3
    cv_res = client.get(f"/api/datasets/{ds_id}/validacion-cruzada").get_json()
    assert len(cv_res["scores_por_fold"]) >= 3
    resid = client.get(f"/api/datasets/{ds_id}/analisis-residuales").get_json()
    assert resid["metricas"]["r2"] > 0.7
    multi = client.get(f"/api/datasets/{ds_id}/multicolinealidad").get_json()
    assert len(multi["vif"]) >= 5


def test_csv_upload_and_delete(client):
    csv_lines = [
        "area_m2,habitaciones,banos,zona,precio",
        *[f"{80 + i * 4},{(i % 3) + 1},2,Centro,{120000 + i * 5000}" for i in range(25)],
    ]
    upload = client.post(
        "/api/datasets/subir",
        data={"archivo": (BytesIO(("\n".join(csv_lines)).encode("utf-8")), "custom_test.csv")},
        content_type="multipart/form-data",
    )
    assert upload.status_code == 201
    new_id = upload.get_json()["id"]
    dl = client.get(f"/api/datasets/{new_id}/descargar")
    assert dl.status_code == 200
    delete = client.delete(f"/api/datasets/{new_id}")
    assert delete.status_code == 200