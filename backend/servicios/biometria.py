import base64
import threading
import urllib.request
from pathlib import Path
from typing import Any

import cv2
import numpy as np

from config import Config

YUNET_FILENAME = "face_detection_yunet_2023mar.onnx"
SFACE_FILENAME = "face_recognition_sface_2021dec.onnx"
YUNET_URL = "https://github.com/opencv/opencv_zoo/raw/main/models/face_detection_yunet/face_detection_yunet_2023mar.onnx"
SFACE_URL = "https://github.com/opencv/opencv_zoo/raw/main/models/face_recognition_sface/face_recognition_sface_2021dec.onnx"


class MotorBiometriaFacial:
    def __init__(self, models_dir: str | None = None) -> None:
        self.models_dir = Path(models_dir or Config.MODELS_DIR)
        self._lock = threading.Lock()
        self._detector = None
        self._recognizer = None

    def _ensure_model(self, filename: str, url: str) -> Path:
        self.models_dir.mkdir(parents=True, exist_ok=True)
        path = self.models_dir / filename
        if not path.exists() or path.stat().st_size < 10000:
            tmp = path.with_suffix(".tmp")
            urllib.request.urlretrieve(url, tmp)
            tmp.replace(path)
        return path

    def _load_models_locked(self) -> None:
        if self._detector is not None and self._recognizer is not None:
            return
        yunet_path = self._ensure_model(YUNET_FILENAME, YUNET_URL)
        sface_path = self._ensure_model(SFACE_FILENAME, SFACE_URL)
        self._detector = cv2.FaceDetectorYN.create(str(yunet_path), "", (320, 320), 0.72, 0.3, 5000)
        self._recognizer = cv2.FaceRecognizerSF.create(str(sface_path), "")

    def decode_base64_image(self, image_b64: str) -> np.ndarray:
        raw = image_b64.split(",", 1)[1] if "," in image_b64 else image_b64
        buf = np.frombuffer(base64.b64decode(raw), dtype=np.uint8)
        frame = cv2.imdecode(buf, cv2.IMREAD_COLOR)
        if frame is None:
            raise ValueError("No se pudo decodificar la imagen capturada")
        h, w = frame.shape[:2]
        max_side = 720
        if max(h, w) > max_side:
            scale = max_side / max(h, w)
            frame = cv2.resize(frame, (int(w * scale), int(h * scale)), interpolation=cv2.INTER_AREA)
        return frame

    def detect_face_telemetry(self, image_b64: str) -> dict[str, Any]:
        frame = self.decode_base64_image(image_b64)
        h, w = frame.shape[:2]
        gray = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY)
        brightness = float(np.mean(gray))

        with self._lock:
            self._load_models_locked()
            self._detector.setInputSize((w, h))
            _, faces = self._detector.detect(frame)

        if faces is None or len(faces) == 0:
            return {
                "detected": False,
                "count": 0,
                "quality": "sin_rostro",
                "message": "Ubica tu rostro frente a la camara",
                "brightness": round(brightness, 1),
                "box": None,
                "landmarks": None,
                "score": 0.0,
            }

        best = max(faces, key=lambda row: float(row[2] * row[3]))
        x, y, bw, bh = [float(v) for v in best[:4]]
        score = float(best[14])

        cx = (x + bw * 0.5) / w
        cy = (y + bh * 0.5) / h
        area_ratio = (bw * bh) / float(w * h)

        landmarks = {
            "right_eye": [round(float(best[4]) / w, 4), round(float(best[5]) / h, 4)],
            "left_eye": [round(float(best[6]) / w, 4), round(float(best[7]) / h, 4)],
            "nose": [round(float(best[8]) / w, 4), round(float(best[9]) / h, 4)],
            "mouth_right": [round(float(best[10]) / w, 4), round(float(best[11]) / h, 4)],
            "mouth_left": [round(float(best[12]) / w, 4), round(float(best[13]) / h, 4)],
        }

        if len(faces) > 1:
            quality = "multiples"
            message = "Solo debe aparecer un rostro en camara"
        elif brightness < 42:
            quality = "baja_luz"
            message = "Mejora la iluminacion del rostro"
        elif area_ratio < 0.045:
            quality = "lejos"
            message = "Acercate un poco a la camara"
        elif abs(cx - 0.5) > 0.24 or abs(cy - 0.5) > 0.24:
            quality = "descentrado"
            message = "Centra tu rostro dentro de la malla"
        else:
            quality = "optimo"
            message = "Rostro alineado · listo para verificar"

        return {
            "detected": True,
            "count": int(len(faces)),
            "quality": quality,
            "message": message,
            "brightness": round(brightness, 1),
            "score": round(score, 4),
            "box": {
                "x": round(x / w, 4),
                "y": round(y / h, 4),
                "w": round(bw / w, 4),
                "h": round(bh / h, 4),
            },
            "landmarks": landmarks,
        }

    def extract_embedding(self, image_b64: str) -> tuple[list[float], dict[str, Any]]:
        frame = self.decode_base64_image(image_b64)
        h, w = frame.shape[:2]
        with self._lock:
            self._load_models_locked()
            self._detector.setInputSize((w, h))
            _, faces = self._detector.detect(frame)
            if faces is None or len(faces) == 0:
                raise ValueError("No se detecto ningun rostro en la imagen")
            if len(faces) > 1:
                raise ValueError("Se detectaron multiples rostros; asegurate de estar solo frente a la camara")
            face = faces[0]
            aligned = self._recognizer.alignCrop(frame, face)
            feat = self._recognizer.feature(aligned)
            vec = feat.flatten().astype(np.float32)
            norm = float(np.linalg.norm(vec))
            if norm > 0:
                vec = vec / norm

        telemetry = {
            "score": round(float(face[14]), 4),
            "box": {
                "x": round(float(face[0]) / w, 4),
                "y": round(float(face[1]) / h, 4),
                "w": round(float(face[2]) / w, 4),
                "h": round(float(face[3]) / h, 4),
            },
        }
        return [round(float(v), 6) for v in vec.tolist()], telemetry

    def status(self) -> dict[str, Any]:
        with self._lock:
            self._load_models_locked()
            return {
                "detector_cargado": self._detector is not None,
                "reconocedor_cargado": self._recognizer is not None,
                "umbral_similitud": Config.FACE_MATCH_THRESHOLD,
            }

    def compare_embeddings(self, emb_a: list[float], emb_b: list[float]) -> float:
        va = np.asarray(emb_a, dtype=np.float32)
        vb = np.asarray(emb_b, dtype=np.float32)
        na = float(np.linalg.norm(va))
        nb = float(np.linalg.norm(vb))
        if na == 0.0 or nb == 0.0:
            return 0.0
        return float(np.dot(va, vb) / (na * nb))


motor_biometria = MotorBiometriaFacial()