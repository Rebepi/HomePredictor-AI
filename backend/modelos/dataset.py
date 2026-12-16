from typing import Any, Dict, List

import pandas as pd


class GestorDataset:
    def __init__(self, ruta_archivo: Any):
        self.df = pd.read_csv(ruta_archivo)
        self.df_original = self.df.copy()

    def obtener_informacion(self) -> Dict[str, Any]:
        return {
            "filas": len(self.df),
            "columnas": len(self.df.columns),
            "nombres_columnas": self.df.columns.tolist(),
        }

    def obtener_estadisticas_columnas(self) -> List[Dict[str, Any]]:
        estadisticas = []
        for columna in self.df.columns:
            serie = self.df[columna]
            stat: Dict[str, Any] = {
                "nombre": columna,
                "tipo": str(serie.dtype),
                "valores_nulos": int(serie.isnull().sum()),
                "valores_unicos": int(serie.nunique()),
            }
            if pd.api.types.is_numeric_dtype(serie) and serie.notna().any():
                stat["promedio"] = float(serie.mean())
                stat["min"] = float(serie.min())
                stat["max"] = float(serie.max())
                stat["desviacion"] = float(serie.std()) if len(serie.dropna()) > 1 else 0.0
            estadisticas.append(stat)
        return estadisticas

    def obtener_vista_previa(self, n_filas: int = 20) -> List[Dict[str, Any]]:
        preview_df = self.df.head(n_filas).copy()
        result = []
        for record in preview_df.to_dict("records"):
            new_record = {}
            for key, value in record.items():
                if pd.isna(value):
                    new_record[key] = "[NULL]"
                elif isinstance(value, float):
                    new_record[key] = round(value, 4)
                else:
                    new_record[key] = str(value)
            result.append(new_record)
        return result

    def obtener_estadisticas_datos(self) -> Dict[str, Any]:
        total_cells = len(self.df) * len(self.df.columns)
        total_nulos = int(self.df.isnull().sum().sum())
        return {
            "total_filas": len(self.df),
            "total_columnas": len(self.df.columns),
            "total_nulos": total_nulos,
            "total_duplicados": int(self.df.duplicated().sum()),
            "porcentaje_nulos": round((total_nulos / total_cells * 100), 2) if total_cells > 0 else 0.0,
        }

    def guardar(self, ruta: str):
        self.df.to_csv(ruta, index=False)