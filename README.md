# HomePredictor AI

![Python](https://img.shields.io/badge/Python-3.11+-3776AB?logo=python&logoColor=white)
![Flask](https://img.shields.io/badge/Flask-3.0-000000?logo=flask&logoColor=white)
![PyTorch](https://img.shields.io/badge/PyTorch-Deep%20Learning-EE4C2C?logo=pytorch&logoColor=white)
![scikit-learn](https://img.shields.io/badge/scikit--learn-ML-F7931E?logo=scikitlearn&logoColor=white)
![OpenCV](https://img.shields.io/badge/OpenCV-YuNet%20%2B%20SFace-5C3EE8?logo=opencv&logoColor=white)
![React](https://img.shields.io/badge/React-18-61DAFB?logo=react&logoColor=black)
![TypeScript](https://img.shields.io/badge/TypeScript-5.3-3178C6?logo=typescript&logoColor=white)
![TailwindCSS](https://img.shields.io/badge/Tailwind%20CSS-3.3-06B6D4?logo=tailwindcss&logoColor=white)

Plataforma full-stack de **Inteligencia Inmobiliaria, Machine Learning y Acceso Biométrico Facial** diseñada con arquitectura modular local-first (SQLite WAL + almacenamiento CSV local). Permite ingerir y limpiar datasets de propiedades, entrenar modelos **Random Forest** y **Redes Neuronales PyTorch**, simular valuaciones con análisis de ROI/riesgo, explorar inteligencia de mercado y autenticar usuarios mediante **reconocimiento facial con malla triangulada en tiempo real (OpenCV YuNet + SFace 128-D)**.

---

## Características Principales

### 1. Acceso Biométrico Facial con Malla 3D (Face ID)
- **Detección facial en vivo (YuNet ONNX)** con telemetría de iluminación, centrado, distancia y 5 landmarks anatómicos.
- **Embeddings biométricos de 128 dimensiones (SFace ONNX)** comparados por similitud coseno en servidor (sin dependencia de `dlib`/`cmake`).
- **Canvas HUD a 60 FPS** con malla facial triangulada de 32 vértices, interpolación suavizada (`lerp`), barrido láser y verificación automática al alinear.
- Registro y actualización de **Face ID** desde el login o desde el perfil del usuario, junto con acceso clásico por correo/contraseña (**PBKDF2-HMAC-SHA256** + tokens Bearer con expiración).

### 2. Pipeline Completo de Machine Learning Inmobiliario
- **Preprocesador Semántico Unificado**: normaliza automáticamente valores mixtos (`Sí/No/1/0`, `Excelente/Bueno/Regular/Malo`, orientaciones y zonas textuales) más codificación automática para columnas categóricas arbitrarias en Pandas 3.x.
- **Random Forest Regressor / Classifier** (`scikit-learn`) con importancia de variables, predicciones vs reales y distribución de errores.
- **Red Neuronal Profunda (`PyTorch` MLP 128 → 64 → 32 → out)** con escalado `StandardScaler` de entradas y variable objetivo (`y_scaler`), historial de pérdida por época y extracción de importancia por pesos.
- **Modelo base preentrenado automático** (`RandomForest_Base_Inmobiliario`) al iniciar sobre `casas_nuevo.csv` (1,059 propiedades).

### 3. Dashboard, Valuación, Mercado y Analítica Avanzada
- **Dashboard en Tiempo Real**: KPIs del dataset activo, gráficas interactivas de precio por zona y distribución de precios, importancia de factores y **Simulador Rápido IA** con sliders.
- **Exploración y Limpieza CSV**: vista previa paginada con búsqueda, eliminación de nulos/duplicados, detección de outliers por Z-Score, codificación categórica, normalización y descarga del CSV limpio.
- **Predicción Detallada de Propiedad**: 3 perfiles de un clic, estimación de precio y confianza, curva de revalorización proyectada a 1–10 años, rentabilidad por alquiler (ROI anual, flujo neto, años de recuperación), tiempo estimado de venta, análisis de riesgo y costos de mantenimiento.
- **Análisis de Mercado**: segmentación (`Económico`, `Medio`, `Lujo`), detección de gangas y sobrevaloradas, y **Score de Inversión (0–100)**.
- **Analítica Estadística Avanzada**: Radar comparativo, Flujo Sankey, Gráfico de Burbujas, Análisis de Sensibilidad, Clustering K-Means, Ranking de características por zona, Validación Cruzada K-Fold (RF vs Regresión Lineal), Análisis de Residuales (Q-Q plot + outliers) y Multicolinealidad (VIF + matriz de correlación).

### 4. Experiencia de Usuario y Rendimiento
- **Temas Claro, Oscuro y Sistema** sin parpadeo inicial (FOUC) y adaptación completa de gráficas, tooltips, scrollbars y formularios.
- **Code Splitting por rutas y vendors** en Vite (`React.lazy` + `manualChunks`) con chunk inicial de ~96 kB (~34 kB gzip).
- **Carga perezosa por pestaña y caché en memoria** (DataFrames por `mtime` y resultados analíticos cacheados en backend y frontend).

---

## Arquitectura del Sistema

```mermaid
flowchart LR
  subgraph Client["Frontend · React 18 + TypeScript + Vite"]
    UI["Pages & Framer Motion UI"]
    FM["FaceMeshScanner Canvas 60FPS"]
    API["Axios API Client + Bearer Auth"]
    UI --> API
    FM --> API
  end

  subgraph Server["Backend · Flask REST API"]
    AUTH["rutas/auth.py"]
    DS["rutas/datasets.py"]
    ML["rutas/entrenamiento.py & prediccion.py"]
    AN["rutas/analisis_mercado.py & analisis_avanzado.py"]
    BIO["servicios/biometria.py · YuNet + SFace"]
    PREP["servicios/preprocesador.py & limpieza.py"]
    ENG["modelos/entrenamiento.py · PyTorch + RF"]
    STORE["servicios/almacenamiento.py · Cache + SQLite WAL"]

    AUTH --> BIO
    AUTH --> STORE
    DS --> PREP
    DS --> STORE
    ML --> PREP
    ML --> ENG
    ML --> STORE
    AN --> PREP
    AN --> STORE
  end

  subgraph Data["Almacenamiento Local"]
    DB[("SQLite WAL\nhome_predictor.db")]
    CSV[("CSV Datasets\nbackend/data/datasets/")]
    ONNX[("Modelos ONNX\nYuNet + SFace")]
  end

  API -->|HTTP JSON / Multipart| AUTH
  API -->|HTTP JSON / Multipart| DS
  API -->|HTTP JSON| ML
  API -->|HTTP JSON| AN
  STORE --> DB
  STORE --> CSV
  BIO --> ONNX
```

---

## Estructura del Proyecto

```text
HomePredictor-AI/
├── .gitignore
├── README.md
├── casas_nuevo.csv
├── backend/
│   ├── .env.example
│   ├── app.py
│   ├── config.py
│   ├── pyproject.toml
│   ├── requirements.txt
│   ├── modelos/
│   │   ├── dataset.py
│   │   └── entrenamiento.py
│   ├── rutas/
│   │   ├── analisis_avanzado.py
│   │   ├── analisis_mercado.py
│   │   ├── auth.py
│   │   ├── datasets.py
│   │   ├── entrenamiento.py
│   │   ├── prediccion.py
│   │   └── resultados.py
│   ├── servicios/
│   │   ├── almacenamiento.py
│   │   ├── analisis_mercado.py
│   │   ├── biometria.py
│   │   ├── limpieza.py
│   │   └── preprocesador.py
│   └── tests/
│       └── test_api.py
└── frontend/
    ├── .env.example
    ├── index.html
    ├── package.json
    ├── postcss.config.js
    ├── tailwind.config.js
    ├── tsconfig.json
    ├── vite.config.ts
    ├── public/
    │   └── favicon.svg
    └── src/
        ├── App.tsx
        ├── index.css
        ├── main.tsx
        ├── componentes/
        │   ├── FaceEnrollModal.tsx
        │   ├── FaceMeshScanner.tsx
        │   ├── GlobalTooltip.tsx
        │   ├── Layout.tsx
        │   └── Navegacion.tsx
        ├── context/
        │   └── AuthContext.tsx
        ├── hooks/
        │   └── useTheme.ts
        ├── lib/
        │   └── api.ts
        ├── paginas/
        │   ├── AnalisisAvanzado.tsx
        │   ├── AnalisisMercado.tsx
        │   ├── Dashboard.tsx
        │   ├── Datasets.tsx
        │   ├── Entrenamiento.tsx
        │   ├── Limpieza.tsx
        │   ├── Login.tsx
        │   ├── Prediccion.tsx
        │   └── Resultados.tsx
        └── tipos/
            └── index.ts
```

---

## Endpoints Principales de la API

| Módulo | Método | Ruta | Descripción |
| :--- | :--- | :--- | :--- |
| Salud y Resumen | `GET` | `/api/health` | Estado de la API, modelos ONNX y conteos |
| Salud y Resumen | `GET` | `/api/dashboard/resumen` | Resumen unificado de KPIs, zonas, histograma y mejor modelo |
| Autenticación | `POST` | `/api/auth/detectar-rostro` | Telemetría facial YuNet (caja + 5 landmarks + calidad) |
| Autenticación | `POST` | `/api/auth/registro` | Registro de usuario con enrolamiento facial opcional |
| Autenticación | `POST` | `/api/auth/login` | Inicio de sesión por correo y contraseña |
| Autenticación | `POST` | `/api/auth/login-facial` | Inicio de sesión biométrico 128-D (SFace) |
| Autenticación | `POST` | `/api/auth/registrar-rostro` | Vincular o actualizar Face ID del usuario autenticado |
| Autenticación | `GET` / `POST` | `/api/auth/me` · `/api/auth/logout` | Verificación y revocación de sesión Bearer |
| Datasets | `GET` / `POST` / `DELETE` | `/api/datasets` · `/api/datasets/subir` | Listado, carga multipart CSV y eliminación |
| Datasets | `GET` / `POST` | `/api/datasets/<id>/vista-previa` · `/limpiar` · `/descargar` | Inspección paginada, limpieza y descarga CSV |
| ML | `POST` / `GET` / `DELETE` | `/api/entrenamientos` · `/api/experimentos` | Entrenamiento RF/PyTorch y gestión de experimentos |
| Predicción | `POST` | `/api/prediccion` | Valuación inmobiliaria completa, ROI, revalorización y riesgo |
| Mercado | `GET` | `/api/datasets/<id>/segmentacion-mercado` · `/anomalias-precios` · `/score-inversion` | Segmentación, gangas y score de inversión |
| Avanzado | `GET` | `/api/datasets/<id>/clustering` · `/validacion-cruzada` · `/analisis-residuales` · `/multicolinealidad` | K-Means, K-Fold CV, Q-Q residuales y VIF (entre otros) |

---

## Instalación y Ejecución Local

### Requisitos
- **Python 3.11+**
- **Node.js 18+** y `npm`
- Webcam (opcional, solo necesaria para probar el reconocimiento facial en vivo)

### 1. Configurar y ejecutar el Backend

**Windows (PowerShell):**
```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
Copy-Item .env.example .env
python app.py
```

**Linux / macOS:**
```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
python app.py
```

> En el primer arranque, el backend descarga automáticamente los modelos ONNX oficiales de OpenCV Zoo (`face_detection_yunet_2023mar.onnx` y `face_recognition_sface_2021dec.onnx`) dentro de `backend/models/`, crea la base SQLite en `backend/data/home_predictor.db`, carga `casas_nuevo.csv` y entrena el modelo base inicial.

### 2. Configurar y ejecutar el Frontend

```bash
cd frontend
npm install
cp .env.example .env
npm run dev
```

Abre `http://localhost:3000/` en tu navegador.

### Cuenta Demo Incluida
- **Correo:** `demo@homepredictor.ai`
- **Contraseña:** `Demo1234!`
- Puedes iniciar sesión con la cuenta demo (botón **Autocompletar**) y luego vincular tu rostro desde **Face ID Biométrico**, o crear una cuenta nueva con registro facial inmediato.

---

## Pruebas y Verificación

```bash
# Backend (suite integral de API, ML, limpieza, mercado, avanzado y biometría)
cd backend
pytest -v

# Frontend (verificación estricta de TypeScript + build de producción)
cd frontend
npm run build
```

---

## Variables de Entorno

**`backend/.env.example`**
```env
APP_HOST=0.0.0.0
APP_PORT=5000
CORS_ORIGINS=*
FACE_MATCH_THRESHOLD=0.42
SESSION_TTL_HOURS=72
```

**`frontend/.env.example`**
```env
VITE_API_URL=http://localhost:5000
```