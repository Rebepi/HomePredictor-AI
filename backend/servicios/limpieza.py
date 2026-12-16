from typing import Any, Dict, Tuple

import numpy as np
import pandas as pd
from sklearn.preprocessing import StandardScaler

from servicios.preprocesador import encode_column_for_training, is_categorical_series


class ServicioLimpieza:
    @staticmethod
    def eliminar_valores_nulos(df: pd.DataFrame) -> Tuple[pd.DataFrame, int]:
        filas_antes = len(df)
        df_limpio = df.dropna()
        return df_limpio, int(filas_antes - len(df_limpio))

    @staticmethod
    def eliminar_duplicados(df: pd.DataFrame) -> Tuple[pd.DataFrame, int]:
        duplicados = int(df.duplicated().sum())
        return df.drop_duplicates(), duplicados

    @staticmethod
    def normalizar_datos(df: pd.DataFrame) -> pd.DataFrame:
        out = df.copy()
        scaler = StandardScaler()
        columnas_numericas = out.select_dtypes(include=[np.number]).columns
        if len(columnas_numericas) > 0 and len(out) > 1:
            out[columnas_numericas] = scaler.fit_transform(out[columnas_numericas])
        return out

    @staticmethod
    def codificar_categoricas(df: pd.DataFrame) -> pd.DataFrame:
        out = df.copy()
        for columna in out.columns:
            if is_categorical_series(out[columna]):
                arr, _ = encode_column_for_training(out[columna], columna)
                if np.all(arr == np.floor(arr)):
                    out[columna] = arr.astype(int)
                else:
                    out[columna] = np.round(arr, 4)
        return out

    @staticmethod
    def detectar_outliers(df: pd.DataFrame, umbral: float = 3.0) -> Tuple[pd.DataFrame, int]:
        filas_antes = len(df)
        out = df.copy()
        columnas_numericas = out.select_dtypes(include=[np.number]).columns
        for columna in columnas_numericas:
            std_val = float(out[columna].std())
            if std_val > 0:
                z_scores = np.abs((out[columna] - out[columna].mean()) / std_val)
                out = out[z_scores < umbral]
        return out, int(filas_antes - len(out))

    @staticmethod
    def obtener_estadisticas_limpieza(
        df_original: pd.DataFrame,
        df_limpio: pd.DataFrame,
        nulos_eliminados: int,
        duplicados_eliminados: int,
        outliers_eliminados: int,
    ) -> Dict[str, Any]:
        filas_originales = len(df_original)
        filas_limpias = len(df_limpio)
        filas_eliminadas = filas_originales - filas_limpias

        nulos_por_columna = {
            col: int(df_original[col].isnull().sum())
            for col in df_original.columns
            if int(df_original[col].isnull().sum()) > 0
        }

        return {
            "filas_originales": filas_originales,
            "filas_limpias": filas_limpias,
            "filas_eliminadas": filas_eliminadas,
            "porcentaje_datos_eliminados": round((filas_eliminadas / filas_originales * 100), 2)
            if filas_originales > 0
            else 0,
            "nulos_por_columna": nulos_por_columna,
            "total_nulos": sum(nulos_por_columna.values()),
            "duplicados_detectados": duplicados_eliminados,
            "columnas_eliminadas": list(set(df_original.columns) - set(df_limpio.columns)),
            "nulos_eliminados": nulos_eliminados,
            "duplicados_eliminados": duplicados_eliminados,
            "outliers_eliminados": outliers_eliminados,
        }

    @staticmethod
    def aplicar_limpieza(df: pd.DataFrame, operaciones: Dict[str, bool]) -> Tuple[pd.DataFrame, Dict[str, Any]]:
        df_original = df.copy()
        df_limpio = df.copy()

        nulos_eliminados = 0
        duplicados_eliminados = 0
        outliers_eliminados = 0

        if operaciones.get("eliminar_nulos", False):
            df_limpio, nulos_eliminados = ServicioLimpieza.eliminar_valores_nulos(df_limpio)

        if operaciones.get("eliminar_duplicados", False):
            df_limpio, duplicados_eliminados = ServicioLimpieza.eliminar_duplicados(df_limpio)

        if operaciones.get("codificar_categoricas", False):
            df_limpio = ServicioLimpieza.codificar_categoricas(df_limpio)

        if operaciones.get("detectar_outliers", False):
            df_limpio, outliers_eliminados = ServicioLimpieza.detectar_outliers(df_limpio)

        if operaciones.get("normalizar", False):
            df_limpio = ServicioLimpieza.normalizar_datos(df_limpio)

        estadisticas = ServicioLimpieza.obtener_estadisticas_limpieza(
            df_original, df_limpio, nulos_eliminados, duplicados_eliminados, outliers_eliminados
        )
        return df_limpio, estadisticas