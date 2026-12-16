from datetime import datetime
from io import BytesIO, StringIO
from pathlib import Path

import numpy as np
import pandas as pd
import requests
from flask import Blueprint, jsonify, request, send_file

from modelos.dataset import GestorDataset
from servicios.almacenamiento import almacenamiento
from servicios.limpieza import ServicioLimpieza

datasets_bp = Blueprint("datasets", __name__)


def _extract_user_id() -> str:
    auth_header = request.headers.get("Authorization", "")
    if auth_header.lower().startswith("bearer "):
        token = auth_header.split(" ", 1)[1].strip()
        user = almacenamiento.get_user_by_token(token)
        if user:
            return str(user["id"])
    return "demo-user"


@datasets_bp.route("/datasets", methods=["GET"])
def obtener_datasets():
    return jsonify(almacenamiento.list_datasets())


@datasets_bp.route("/datasets/subir", methods=["POST"])
def subir_dataset():
    archivo = request.files.get("archivo")
    if not archivo or not archivo.filename:
        return jsonify({"error": "Debe adjuntar un archivo CSV"}), 400
    if not archivo.filename.lower().endswith(".csv"):
        return jsonify({"error": "Solo se permiten archivos en formato CSV"}), 400

    try:
        raw_bytes = archivo.read()
        try:
            csv_content = raw_bytes.decode("utf-8-sig")
        except UnicodeDecodeError:
            csv_content = raw_bytes.decode("latin-1")

        nombre = (request.form.get("nombre") or archivo.filename).strip()
        usuario_id = request.form.get("usuario_id") or _extract_user_id()
        creado = almacenamiento.save_dataset_csv(
            nombre=nombre,
            csv_content=csv_content,
            usuario_id=usuario_id,
            es_limpio=False,
        )
        return jsonify(creado), 201
    except Exception as exc:
        return jsonify({"error": f"No se pudo procesar el archivo CSV: {exc}"}), 400


@datasets_bp.route("/datasets", methods=["POST"])
def crear_dataset():
    datos = request.get_json(silent=True) or {}
    nombre = str(datos.get("nombre") or "dataset.csv").strip()
    usuario_id = str(datos.get("usuario_id") or _extract_user_id())
    csv_content = datos.get("csv_content")

    try:
        if not csv_content:
            archivo_url = str(datos.get("archivo_url") or "").strip()
            if not archivo_url:
                return jsonify({"error": "Debe enviar csv_content o archivo_url"}), 400
            respuesta_archivo = requests.get(archivo_url, timeout=30)
            respuesta_archivo.raise_for_status()
            csv_content = respuesta_archivo.text

        creado = almacenamiento.save_dataset_csv(
            nombre=nombre,
            csv_content=str(csv_content),
            usuario_id=usuario_id,
            es_limpio=bool(datos.get("es_limpio", False)),
        )
        return jsonify(creado), 201
    except Exception as exc:
        return jsonify({"error": str(exc)}), 400


@datasets_bp.route("/datasets/<dataset_id>", methods=["DELETE"])
def eliminar_dataset(dataset_id):
    try:
        eliminado = almacenamiento.delete_dataset(dataset_id)
        if not eliminado:
            return jsonify({"error": "Dataset no encontrado"}), 404
        return jsonify({"mensaje": "Dataset y experimentos asociados eliminados correctamente"})
    except Exception as exc:
        return jsonify({"error": str(exc)}), 500


@datasets_bp.route("/datasets/<dataset_id>/archivo", methods=["GET"])
def servir_archivo_dataset(dataset_id):
    ds = almacenamiento.get_dataset(dataset_id)
    if not ds:
        return jsonify({"error": "Dataset no encontrado"}), 404
    ruta = Path(ds["archivo_ruta"])
    if not ruta.exists():
        return jsonify({"error": "Archivo no disponible en disco"}), 404
    return send_file(ruta, mimetype="text/csv", as_attachment=False, download_name=ds["nombre"])


@datasets_bp.route("/datasets/<dataset_id>/columnas", methods=["GET"])
def obtener_columnas(dataset_id):
    df = almacenamiento.load_dataset_df(dataset_id)
    if df is None:
        return jsonify({"error": "Dataset no encontrado"}), 404
    try:
        csv_buf = StringIO()
        df.to_csv(csv_buf, index=False)
        csv_buf.seek(0)
        gestor = GestorDataset(csv_buf)
        return jsonify(gestor.obtener_estadisticas_columnas())
    except Exception as exc:
        return jsonify({"error": f"Error al cargar columnas: {exc}"}), 500


@datasets_bp.route("/datasets/<dataset_id>/vista-previa", methods=["GET"])
def obtener_vista_previa(dataset_id):
    df = almacenamiento.load_dataset_df(dataset_id)
    if df is None:
        return jsonify({"error": "Dataset no encontrado"}), 404
    try:
        pagina = max(1, request.args.get("pagina", 1, type=int))
        filas_por_pagina = 100
        inicio = (pagina - 1) * filas_por_pagina
        fin = inicio + filas_por_pagina
        df_pagina = df.iloc[inicio:fin].copy()

        result = []
        for record in df_pagina.to_dict("records"):
            new_record = {}
            for key, value in record.items():
                if pd.isna(value):
                    new_record[key] = "[NULL]"
                elif isinstance(value, float):
                    new_record[key] = round(value, 4)
                else:
                    new_record[key] = str(value)
            result.append(new_record)

        total_filas = len(df)
        total_paginas = max(1, (total_filas + filas_por_pagina - 1) // filas_por_pagina)
        return jsonify(
            {
                "datos": result,
                "pagina_actual": pagina,
                "total_paginas": total_paginas,
                "total_filas": total_filas,
                "filas_por_pagina": filas_por_pagina,
            }
        )
    except Exception as exc:
        return jsonify({"error": f"Error al cargar vista previa: {exc}"}), 500


@datasets_bp.route("/datasets/<dataset_id>/correlacion", methods=["GET"])
def obtener_correlacion(dataset_id):
    df = almacenamiento.load_dataset_df(dataset_id)
    if df is None:
        return jsonify({"error": "Dataset no encontrado"}), 404
    try:
        columnas_numericas = df.select_dtypes(include=[np.number]).columns.tolist()
        if columnas_numericas:
            correlacion = df[columnas_numericas].corr().fillna(0)
            return jsonify({"variables": columnas_numericas, "matriz": correlacion.values.tolist()})
        return jsonify({"variables": [], "matriz": []})
    except Exception as exc:
        return jsonify({"error": f"Error al cargar correlacion: {exc}"}), 500


@datasets_bp.route("/datasets/<dataset_id>/distribucion-clases", methods=["GET"])
def obtener_distribucion_clases(dataset_id):
    df = almacenamiento.load_dataset_df(dataset_id)
    if df is None:
        return jsonify({"error": "Dataset no encontrado"}), 404
    try:
        primera_columna = df.columns[0]
        if not pd.api.types.is_numeric_dtype(df[primera_columna]) or df[primera_columna].nunique() < 20:
            distribucion = df[primera_columna].value_counts(dropna=False)
            result = []
            for clase, cantidad in distribucion.items():
                clase_str = "[NULL]" if pd.isna(clase) else str(clase)
                result.append({"clase": clase_str, "cantidad": int(cantidad)})
            return jsonify(result)
        return jsonify([])
    except Exception as exc:
        return jsonify({"error": f"Error al cargar distribucion: {exc}"}), 500


@datasets_bp.route("/datasets/<dataset_id>/estadisticas", methods=["GET"])
def obtener_estadisticas_datos(dataset_id):
    df = almacenamiento.load_dataset_df(dataset_id)
    if df is None:
        return jsonify({"error": "Dataset no encontrado"}), 404
    try:
        csv_buf = StringIO()
        df.to_csv(csv_buf, index=False)
        csv_buf.seek(0)
        gestor = GestorDataset(csv_buf)
        return jsonify(gestor.obtener_estadisticas_datos())
    except Exception as exc:
        return jsonify({"error": f"Error al cargar estadisticas: {exc}"}), 500


@datasets_bp.route("/datasets/<dataset_id>/mapa-calor", methods=["GET"])
def obtener_mapa_calor(dataset_id):
    try:
        df = almacenamiento.load_dataset_df(dataset_id)
        if df is None or "zona" not in df.columns or "precio" not in df.columns:
            return jsonify([])
        df_clean = df[["zona", "precio"]].dropna()
        if len(df_clean) == 0:
            return jsonify([])
        mapa_calor = df_clean.groupby("zona")["precio"].mean().reset_index()
        mapa_calor.columns = ["zona", "precio_promedio"]
        mapa_calor["zona"] = mapa_calor["zona"].astype(str)
        mapa_calor["precio_promedio"] = mapa_calor["precio_promedio"].round(2)
        return jsonify(mapa_calor.to_dict("records"))
    except Exception:
        return jsonify([])


@datasets_bp.route("/datasets/<dataset_id>/datos-3d", methods=["GET"])
def obtener_datos_3d(dataset_id):
    try:
        df = almacenamiento.load_dataset_df(dataset_id)
        if df is None:
            return jsonify([])
        if {"area_m2", "precio", "habitaciones"}.issubset(df.columns):
            df_clean = df[["area_m2", "precio", "habitaciones"]].dropna()
            if len(df_clean) > 0:
                df_sample = df_clean.sample(min(100, len(df_clean)), random_state=42)
                datos_3d = df_sample.to_dict("records")
                for dato in datos_3d:
                    dato["area_m2"] = round(float(dato["area_m2"]), 2)
                    dato["precio"] = round(float(dato["precio"]), 2)
                    dato["habitaciones"] = int(dato["habitaciones"])
                return jsonify(datos_3d)
        return jsonify([])
    except Exception:
        return jsonify([])


@datasets_bp.route("/datasets/<dataset_id>/histograma-precio", methods=["GET"])
def obtener_histograma_precio(dataset_id):
    try:
        df = almacenamiento.load_dataset_df(dataset_id)
        if df is None or "precio" not in df.columns:
            return jsonify([])
        precios = df["precio"].dropna()
        if len(precios) == 0:
            return jsonify([])
        min_precio = float(precios.min())
        max_precio = float(precios.max())
        bins = 10
        step = (max_precio - min_precio) / bins
        if step <= 0:
            return jsonify([{"rango": f"{int(min_precio / 1000)}K", "frecuencia": int(len(precios))}])
        histogram = []
        for i in range(bins):
            inicio = min_precio + i * step
            fin = inicio + step
            if i == bins - 1:
                count = len(precios[(precios >= inicio) & (precios <= fin)])
            else:
                count = len(precios[(precios >= inicio) & (precios < fin)])
            histogram.append({"rango": f"S/ {int(inicio / 1000)}k", "frecuencia": int(count)})
        return jsonify(histogram)
    except Exception:
        return jsonify([])


@datasets_bp.route("/datasets/<dataset_id>/boxplot-zonas", methods=["GET"])
def obtener_boxplot_zonas(dataset_id):
    try:
        df = almacenamiento.load_dataset_df(dataset_id)
        if df is None or "zona" not in df.columns or "precio" not in df.columns:
            return jsonify([])
        df_clean = df[["zona", "precio"]].dropna()
        if len(df_clean) == 0:
            return jsonify([])
        boxplot_data = []
        for zona in sorted(df_clean["zona"].unique(), key=str):
            precios_zona = df_clean[df_clean["zona"] == zona]["precio"]
            if len(precios_zona) > 0:
                boxplot_data.append(
                    {
                        "zona": str(zona),
                        "min": round(float(precios_zona.min()), 2),
                        "q1": round(float(precios_zona.quantile(0.25)), 2),
                        "mediana": round(float(precios_zona.median()), 2),
                        "q3": round(float(precios_zona.quantile(0.75)), 2),
                        "max": round(float(precios_zona.max()), 2),
                    }
                )
        return jsonify(boxplot_data)
    except Exception:
        return jsonify([])


@datasets_bp.route("/datasets/<dataset_id>/serie-temporal", methods=["GET"])
def obtener_serie_temporal(dataset_id):
    try:
        df = almacenamiento.load_dataset_df(dataset_id)
        if df is None or "ano_construccion" not in df.columns or "precio" not in df.columns:
            return jsonify([])
        df_clean = df[["ano_construccion", "precio"]].dropna()
        if len(df_clean) == 0:
            return jsonify([])
        serie_temporal = df_clean.groupby("ano_construccion")["precio"].mean().reset_index()
        serie_temporal.columns = ["ano", "precio_promedio"]
        serie_temporal = serie_temporal.sort_values("ano")
        serie_temporal["precio_promedio"] = serie_temporal["precio_promedio"].round(2)
        return jsonify(serie_temporal.to_dict("records"))
    except Exception:
        return jsonify([])


@datasets_bp.route("/datasets/<dataset_id>/limpiar", methods=["POST"])
def limpiar_dataset(dataset_id):
    try:
        operaciones = request.get_json(silent=True) or {}
        dataset_info = almacenamiento.get_dataset(dataset_id)
        if not dataset_info:
            return jsonify({"error": "Dataset no encontrado"}), 404
        df = almacenamiento.load_dataset_df(dataset_id)
        if df is None:
            return jsonify({"error": "Archivo del dataset no disponible"}), 404

        df_limpio, estadisticas = ServicioLimpieza.aplicar_limpieza(df, operaciones)
        csv_buffer = StringIO()
        df_limpio.to_csv(csv_buffer, index=False)

        timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")
        nombre_original = dataset_info["nombre"].replace(".csv", "")
        nombre_limpio = f"{nombre_original}_limpio_{timestamp}.csv"

        creado = almacenamiento.save_dataset_csv(
            nombre=nombre_limpio,
            csv_content=csv_buffer.getvalue(),
            usuario_id=dataset_info["usuario_id"],
            es_limpio=True,
            dataset_original_id=dataset_id,
        )
        return jsonify(
            {
                "mensaje": "Limpieza aplicada correctamente",
                "filas_resultantes": len(df_limpio),
                "estadisticas": estadisticas,
                "dataset_limpio_id": creado["id"],
                "archivo_url": creado["archivo_url"],
            }
        )
    except Exception as exc:
        return jsonify({"error": str(exc)}), 500


@datasets_bp.route("/datasets/<dataset_id>/descargar", methods=["GET"])
def descargar_dataset(dataset_id):
    try:
        dataset_info = almacenamiento.get_dataset(dataset_id)
        if not dataset_info:
            return jsonify({"error": "Dataset no encontrado"}), 404
        ruta = Path(dataset_info["archivo_ruta"])
        if not ruta.exists():
            return jsonify({"error": "Archivo no disponible"}), 404
        return send_file(
            BytesIO(ruta.read_bytes()),
            mimetype="text/csv",
            as_attachment=True,
            download_name=dataset_info["nombre"],
        )
    except Exception as exc:
        return jsonify({"error": str(exc)}), 500