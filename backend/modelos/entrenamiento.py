import time
from typing import Any, Dict, List

import numpy as np
import pandas as pd
import torch
import torch.nn as nn
import torch.optim as optim
from sklearn.ensemble import RandomForestClassifier, RandomForestRegressor
from sklearn.metrics import (
    accuracy_score,
    auc,
    confusion_matrix,
    f1_score,
    mean_squared_error,
    precision_score,
    r2_score,
    recall_score,
    roc_curve,
)
from sklearn.model_selection import train_test_split
from sklearn.preprocessing import LabelEncoder, StandardScaler

from servicios.preprocesador import encode_column_for_training, is_categorical_series


class RedNeuronal(nn.Module):
    def __init__(self, entrada_dim: int, salida_dim: int):
        super(RedNeuronal, self).__init__()
        self.fc1 = nn.Linear(entrada_dim, 128)
        self.fc2 = nn.Linear(128, 64)
        self.fc3 = nn.Linear(64, 32)
        self.fc4 = nn.Linear(32, salida_dim)
        self.relu = nn.ReLU()
        self.dropout = nn.Dropout(0.15)

    def forward(self, x):
        x = self.relu(self.fc1(x))
        x = self.dropout(x)
        x = self.relu(self.fc2(x))
        x = self.dropout(x)
        x = self.relu(self.fc3(x))
        x = self.fc4(x)
        return x


class GestorEntrenamiento:
    def __init__(self, configuracion: Dict[str, Any]):
        self.config = configuracion
        self.modelo = None
        self.scaler = StandardScaler()
        self.y_scaler: StandardScaler | None = None
        self.label_encoder = LabelEncoder()
        self.feature_encoders: Dict[str, Dict[str, Any]] = {}
        self.metricas_por_epoca: List[Dict[str, Any]] = []
        self.tiempo_por_epoca: List[float] = []
        self.X_val = None
        self.y_val = None
        self.matriz_confusion = None
        self.curva_roc = None
        self.importancia_features = None
        self.distribucion_errores = None
        self.predicciones_vs_reales = None

    def export_preprocessor(self) -> Dict[str, Any]:
        return {
            "scaler": self.scaler,
            "y_scaler": self.y_scaler,
            "feature_encoders": self.feature_encoders,
            "columnas_entrada": list(self.config["columnas_entrada"]),
        }

    def preparar_datos(self, df: pd.DataFrame):
        try:
            cols_in = list(self.config["columnas_entrada"])
            col_obj = str(self.config["columna_objetivo"])
            work = df[cols_in + [col_obj]].copy()
            work = work[work[col_obj].notna()].copy()

            if len(work) < 10:
                raise ValueError("Se requieren al menos 10 filas validas para entrenar el modelo")

            encoded_cols = []
            self.feature_encoders = {}
            for col in cols_in:
                arr, meta = encode_column_for_training(work[col], col)
                encoded_cols.append(arr)
                self.feature_encoders[col] = meta

            X = np.column_stack(encoded_cols).astype(np.float64)
            y_series = work[col_obj]

            tipo = self.config.get("tipo_modelo", "regresion")
            if tipo == "clasificacion" or is_categorical_series(y_series):
                if tipo == "regresion":
                    y_arr, y_meta = encode_column_for_training(y_series, col_obj)
                    y = y_arr.astype(np.float64)
                else:
                    y = self.label_encoder.fit_transform(y_series.astype(str))
            else:
                y = pd.to_numeric(y_series, errors="coerce").to_numpy(dtype=np.float64)
                valid_mask = ~np.isnan(y)
                X = X[valid_mask]
                y = y[valid_mask]

            if len(y) < 10:
                raise ValueError("No hay suficientes filas numericas validas en la variable objetivo")

            X = self.scaler.fit_transform(X)

            split_val = float(self.config.get("validacion_split", 0.2))
            split_val = max(0.1, min(0.4, split_val))
            strat = None
            if tipo == "clasificacion":
                _, counts = np.unique(y, return_counts=True)
                if len(counts) > 1 and int(counts.min()) >= 2:
                    strat = y

            X_train, X_val, y_train, y_val = train_test_split(
                X,
                y,
                test_size=split_val,
                random_state=42,
                stratify=strat,
            )

            self.X_val = X_val
            self.y_val = y_val
            return X_train, X_val, y_train, y_val
        except Exception as exc:
            raise Exception(f"Error en preparar_datos: {exc}")

    def entrenar_sklearn(self, X_train, X_val, y_train, y_val):
        try:
            tipo = self.config.get("tipo_modelo", "regresion")
            if tipo == "clasificacion":
                self.modelo = RandomForestClassifier(n_estimators=100, random_state=42, n_jobs=-1)
            else:
                self.modelo = RandomForestRegressor(n_estimators=100, random_state=42, n_jobs=-1)

            inicio = time.time()
            self.modelo.fit(X_train, y_train)
            tiempo_entrenamiento = time.time() - inicio

            pred_train = self.modelo.predict(X_train)
            pred_val = self.modelo.predict(X_val)

            if tipo == "clasificacion":
                metricas = {
                    "precision_entrenamiento": float(accuracy_score(y_train, pred_train)),
                    "precision_validacion": float(accuracy_score(y_val, pred_val)),
                    "precision": float(accuracy_score(y_val, pred_val)),
                    "recall": float(recall_score(y_val, pred_val, average="weighted", zero_division=0)),
                    "f1_score": float(f1_score(y_val, pred_val, average="weighted", zero_division=0)),
                }
                self.matriz_confusion = confusion_matrix(y_val, pred_val).tolist()
                if len(np.unique(y_val)) == 2:
                    try:
                        pred_proba = self.modelo.predict_proba(X_val)[:, 1]
                        fpr, tpr, _ = roc_curve(y_val, pred_proba)
                        self.curva_roc = {
                            "fpr": fpr.tolist(),
                            "tpr": tpr.tolist(),
                            "auc": float(auc(fpr, tpr)),
                        }
                    except Exception:
                        pass
            else:
                mse_val = float(mean_squared_error(y_val, pred_val))
                metricas = {
                    "mse_entrenamiento": float(mean_squared_error(y_train, pred_train)),
                    "mse_validacion": mse_val,
                    "mse": mse_val,
                    "rmse": float(np.sqrt(mse_val)),
                    "r2_score": float(r2_score(y_val, pred_val)),
                }
                errores = y_val - pred_val
                self.distribucion_errores = [float(e) for e in errores.tolist()]
                self.predicciones_vs_reales = [
                    {"real": float(r), "prediccion": float(p)} for r, p in zip(y_val, pred_val)
                ]

            if hasattr(self.modelo, "feature_importances_"):
                self.importancia_features = [
                    {"feature": col, "importancia": float(imp)}
                    for col, imp in zip(self.config["columnas_entrada"], self.modelo.feature_importances_)
                ]
                self.importancia_features.sort(key=lambda x: x["importancia"], reverse=True)

            metricas["tiempo_total"] = round(tiempo_entrenamiento, 4)
            metricas["perdida_final"] = metricas.get("mse", metricas.get("precision", 0))
            self.tiempo_por_epoca = [round(tiempo_entrenamiento, 4)]

            metrica_epoca: Dict[str, Any] = {
                "epoca": 1,
                "perdida_entrenamiento": metricas.get("mse_entrenamiento", 0),
                "perdida_validacion": metricas.get("mse_validacion", 0),
                "tiempo": round(tiempo_entrenamiento, 4),
            }
            if tipo == "clasificacion":
                metrica_epoca["precision_entrenamiento"] = metricas["precision_entrenamiento"]
                metrica_epoca["precision_validacion"] = metricas["precision_validacion"]

            self.metricas_por_epoca = [metrica_epoca]
            return metricas
        except Exception as exc:
            raise Exception(f"Error en entrenar_sklearn: {exc}")

    def entrenar_red_neuronal(self, X_train, X_val, y_train, y_val):
        try:
            torch.manual_seed(42)
            entrada_dim = X_train.shape[1]
            es_clasificacion = self.config.get("tipo_modelo") == "clasificacion" or (
                np.issubdtype(np.asarray(y_train).dtype, np.integer) and len(np.unique(y_train)) < 12
            )

            if es_clasificacion:
                salida_dim = int(len(np.unique(y_train)))
                criterio = nn.CrossEntropyLoss()
                y_train_t = torch.LongTensor(y_train.astype(int))
                y_val_t = torch.LongTensor(y_val.astype(int))
                self.y_scaler = None
            else:
                salida_dim = 1
                criterio = nn.MSELoss()
                self.y_scaler = StandardScaler()
                y_train_scaled = self.y_scaler.fit_transform(np.asarray(y_train, dtype=np.float64).reshape(-1, 1))
                y_val_scaled = self.y_scaler.transform(np.asarray(y_val, dtype=np.float64).reshape(-1, 1))
                y_train_t = torch.FloatTensor(y_train_scaled)
                y_val_t = torch.FloatTensor(y_val_scaled)

            self.modelo = RedNeuronal(entrada_dim, salida_dim)
            lr = float(self.config.get("tasa_aprendizaje", 0.005))
            if lr < 0.0005:
                lr = 0.002
            optimizador = optim.Adam(self.modelo.parameters(), lr=lr, weight_decay=1e-4)

            X_train_t = torch.FloatTensor(X_train)
            X_val_t = torch.FloatTensor(X_val)

            tamano_lote = max(8, int(self.config.get("tamano_lote", 32)))
            epocas = max(10, min(300, int(self.config.get("epocas", 100))))
            n_muestras = len(X_train_t)

            for epoca in range(epocas):
                tiempo_inicio = time.time()
                self.modelo.train()
                indices = torch.randperm(n_muestras)
                for i in range(0, n_muestras, tamano_lote):
                    batch_indices = indices[i : i + tamano_lote]
                    optimizador.zero_grad()
                    salidas = self.modelo(X_train_t[batch_indices])
                    perdida = criterio(salidas, y_train_t[batch_indices])
                    perdida.backward()
                    optimizador.step()

                self.modelo.eval()
                with torch.no_grad():
                    salidas_train = self.modelo(X_train_t)
                    salidas_val = self.modelo(X_val_t)
                    perdida_train = float(criterio(salidas_train, y_train_t).item())
                    perdida_val = float(criterio(salidas_val, y_val_t).item())

                tiempo_epoca = time.time() - tiempo_inicio
                self.tiempo_por_epoca.append(round(tiempo_epoca, 4))

                metrica_epoca: Dict[str, Any] = {
                    "epoca": epoca + 1,
                    "perdida_entrenamiento": round(perdida_train, 6),
                    "perdida_validacion": round(perdida_val, 6),
                    "tiempo": round(tiempo_epoca, 4),
                }
                if es_clasificacion:
                    _, pred_train = torch.max(salidas_train, 1)
                    _, pred_val = torch.max(salidas_val, 1)
                    metrica_epoca["precision_entrenamiento"] = float((pred_train == y_train_t).sum().item() / len(y_train_t))
                    metrica_epoca["precision_validacion"] = float((pred_val == y_val_t).sum().item() / len(y_val_t))
                self.metricas_por_epoca.append(metrica_epoca)

            self.modelo.eval()
            with torch.no_grad():
                salidas_val = self.modelo(X_val_t)
                if es_clasificacion:
                    _, pred_val = torch.max(salidas_val, 1)
                    pred_val_np = pred_val.numpy()
                    y_val_np = y_val_t.numpy()
                    metricas_finales = {
                        "precision": float(accuracy_score(y_val_np, pred_val_np)),
                        "perdida_final": self.metricas_por_epoca[-1]["perdida_validacion"],
                        "recall": float(recall_score(y_val_np, pred_val_np, average="weighted", zero_division=0)),
                        "f1_score": float(f1_score(y_val_np, pred_val_np, average="weighted", zero_division=0)),
                        "tiempo_total": round(sum(self.tiempo_por_epoca), 4),
                    }
                    self.matriz_confusion = confusion_matrix(y_val_np, pred_val_np).tolist()
                    if len(np.unique(y_val_np)) == 2:
                        try:
                            pred_proba = torch.softmax(salidas_val, dim=1)[:, 1].numpy()
                            fpr, tpr, _ = roc_curve(y_val_np, pred_proba)
                            self.curva_roc = {
                                "fpr": fpr.tolist(),
                                "tpr": tpr.tolist(),
                                "auc": float(auc(fpr, tpr)),
                            }
                        except Exception:
                            pass
                else:
                    pred_scaled = salidas_val.numpy().reshape(-1, 1)
                    pred_val_np = (
                        self.y_scaler.inverse_transform(pred_scaled).flatten()
                        if self.y_scaler is not None
                        else pred_scaled.flatten()
                    )
                    y_val_np = np.asarray(y_val, dtype=np.float64).flatten()
                    mse_real = float(mean_squared_error(y_val_np, pred_val_np))
                    metricas_finales = {
                        "mse": mse_real,
                        "rmse": float(np.sqrt(mse_real)),
                        "r2_score": float(r2_score(y_val_np, pred_val_np)),
                        "perdida_final": self.metricas_por_epoca[-1]["perdida_validacion"],
                        "tiempo_total": round(sum(self.tiempo_por_epoca), 4),
                    }
                    errores = y_val_np - pred_val_np
                    self.distribucion_errores = [float(e) for e in errores.tolist()]
                    self.predicciones_vs_reales = [
                        {"real": float(r), "prediccion": float(p)} for r, p in zip(y_val_np, pred_val_np)
                    ]

                first_weights = self.modelo.fc1.weight.detach().abs().mean(dim=0).numpy()
                total_w = float(first_weights.sum()) or 1.0
                self.importancia_features = [
                    {"feature": col, "importancia": float(w / total_w)}
                    for col, w in zip(self.config["columnas_entrada"], first_weights)
                ]
                self.importancia_features.sort(key=lambda x: x["importancia"], reverse=True)

            self.modelo = {
                "state_dict": self.modelo.state_dict(),
                "output_dim": salida_dim,
                "es_clasificacion": es_clasificacion,
            }
            return metricas_finales
        except Exception as exc:
            raise Exception(f"Error en entrenar_red_neuronal: {exc}")

    def ejecutar(self, df: pd.DataFrame):
        try:
            X_train, X_val, y_train, y_val = self.preparar_datos(df)
            if self.config.get("tipo_modelo") == "red_neuronal":
                metricas = self.entrenar_red_neuronal(X_train, X_val, y_train, y_val)
            else:
                metricas = self.entrenar_sklearn(X_train, X_val, y_train, y_val)
            return metricas, self.metricas_por_epoca
        except Exception as exc:
            raise Exception(f"Error en ejecutar: {exc}")