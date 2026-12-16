import os
from pathlib import Path
from dotenv import load_dotenv

load_dotenv()

BASE_DIR = Path(__file__).resolve().parent


class Config:
    APP_HOST = os.getenv("APP_HOST", "0.0.0.0")
    APP_PORT = int(os.getenv("APP_PORT", "5000"))
    DATABASE_PATH = os.getenv("DATABASE_PATH", str(BASE_DIR / "data" / "home_predictor.db"))
    DATASETS_DIR = os.getenv("DATASETS_DIR", str(BASE_DIR / "data" / "datasets"))
    MODELS_DIR = os.getenv("MODELS_DIR", str(BASE_DIR / "models"))
    CORS_ORIGINS = [
        origin.strip()
        for origin in os.getenv("CORS_ORIGINS", "*").split(",")
        if origin.strip()
    ]
    FACE_MATCH_THRESHOLD = float(os.getenv("FACE_MATCH_THRESHOLD", "0.42"))
    SESSION_TTL_HOURS = int(os.getenv("SESSION_TTL_HOURS", "168"))
    SEED_CSV_PATH = os.getenv("SEED_CSV_PATH", str(BASE_DIR.parent / "casas_nuevo.csv"))