"""
SahyogCity AI Service — EasyOCR Model Service Wrapper

Implements local optical character recognition (OCR) using EasyOCR on CPU.
Extracts text from municipal photos (street signs, noticeboards, vehicle plates, civic evidence).

Architecture & Invariants:
- Fully local execution on CPU (gpu=False, device="cpu").
- In-memory image decoding with PIL and NumPy (zero persistent disk writes).
- Model weights stored under /app/models/easyocr on the persistent named volume.
- Zero paid or cloud AI APIs (₹0 development and runtime cost).
- Returns structured JSON response with text, bounding boxes, confidences, and latency breakdown.
"""

import io
import time
from typing import Any, Dict, List, Optional, Tuple, Union
import numpy as np
from PIL import Image

from app.config import settings
from app.models.schemas import (
    ImageMetadata,
    InferenceTiming,
    ModelStatusEnum,
    ModelTypeEnum,
    OcrSummary,
    TextRegion,
)
from app.services.base_model import BaseAIModel
from app.utils.exceptions import InvalidInputException, ModelNotLoadedException
from app.utils.logging import get_logger

logger = get_logger("models.easyocr")


class EasyOcrModel(BaseAIModel):
    """
    Local EasyOCR optical character recognition model wrapper.
    Executes CRAFT text detection and deep recognition networks on CPU.
    """

    def __init__(
        self,
        weights_path: Optional[str] = None,
        languages: Optional[str] = None,
        device: str = "cpu",
    ):
        lang_list = [lang.strip() for lang in (languages or settings.easyocr_languages or "en").split(",") if lang.strip()]
        super().__init__(
            name="easyocr",
            model_type=ModelTypeEnum.OCR,
            description="Optical character recognition for signs, noticeboards, vehicle plates, and municipal evidence.",
            target_phase="Phase 9D",
            device=device,
            version="1.7.1",
            metadata={"languages": lang_list, "model_storage_directory": weights_path or settings.easyocr_model_path},
        )
        self.weights_path = weights_path or settings.easyocr_model_path
        self.languages = lang_list

    def load(self) -> None:
        """
        Loads EasyOCR detector and recognizer model weights into memory on CPU.
        """
        if self.is_ready():
            logger.info("EasyOCR model is already loaded and ready.")
            return

        self.status = ModelStatusEnum.LOADING
        logger.info(f"Loading EasyOCR model [languages={self.languages}, storage={self.weights_path}, device={self.device}]...")

        start_time = time.perf_counter()
        try:
            import easyocr

            reader = easyocr.Reader(
                lang_list=self.languages,
                gpu=False,
                model_storage_directory=self.weights_path,
                download_enabled=True,
                verbose=False,
            )

            self._model_instance = reader
            self.status = ModelStatusEnum.READY
            elapsed = (time.perf_counter() - start_time) * 1000
            logger.info(f"EasyOCR model loaded successfully in {elapsed:.2f} ms!")
        except Exception as err:
            self.status = ModelStatusEnum.FAILED
            self._model_instance = None
            logger.error(f"Failed to load EasyOCR model: {str(err)}")
            raise

    def unload(self) -> None:
        """
        Unloads EasyOCR models from memory and releases resources.
        """
        if self._model_instance is not None:
            del self._model_instance
            self._model_instance = None
        self.status = ModelStatusEnum.NOT_LOADED
        logger.info("EasyOCR model unloaded from memory.")

    def predict(self, input_data: Any, **kwargs) -> Any:
        """
        General prediction entrypoint forwarding to extract_text.
        """
        return self.extract_text(input_data, **kwargs)

    def extract_text(
        self,
        image_input: Union[bytes, Image.Image],
        filename: str = "upload.jpg",
        min_confidence: float = 0.20,
        paragraph: bool = False,
    ) -> Tuple[str, List[TextRegion], OcrSummary, ImageMetadata, InferenceTiming]:
        """
        Performs OCR text extraction on an in-memory civic evidence image.

        :param image_input: Image binary bytes or PIL.Image instance.
        :param filename: Original filename for metadata recording.
        :param min_confidence: Minimum confidence threshold (0.0 to 1.0) to filter noisy detections.
        :param paragraph: Whether to group text into natural paragraphs.
        :return: (full_text, regions, summary, image_meta, timing)
        """
        if not self.is_ready():
            raise ModelNotLoadedException("easyocr")

        t_total_start = time.perf_counter()

        # 1. Preprocessing (In-memory decoding)
        t_prep_start = time.perf_counter()
        if isinstance(image_input, bytes):
            if not image_input or len(image_input) == 0:
                raise InvalidInputException("Image payload is empty.")
            file_size_bytes = len(image_input)
            try:
                pil_image = Image.open(io.BytesIO(image_input))
            except Exception as err:
                raise InvalidInputException(f"Failed to decode image: {str(err)}")
        elif isinstance(image_input, Image.Image):
            pil_image = image_input
            file_size_bytes = 0
        else:
            raise InvalidInputException("Invalid image input type. Expected bytes or PIL Image.")

        img_format = pil_image.format.lower() if pil_image.format else "jpeg"
        content_type = f"image/{'jpeg' if img_format in ['jpeg', 'jpg'] else img_format}"
        img_width, img_height = pil_image.size

        # Convert to RGB numpy array for EasyOCR
        rgb_image = pil_image.convert("RGB")
        np_image = np.array(rgb_image)

        t_prep_end = time.perf_counter()
        prep_ms = (t_prep_end - t_prep_start) * 1000

        # 2. Text Detection & Recognition Inference
        t_inf_start = time.perf_counter()
        try:
            raw_results = self._model_instance.readtext(
                np_image,
                paragraph=paragraph,
                detail=1,
            )
        except Exception as err:
            logger.error(f"EasyOCR inference error: {str(err)}")
            raise InvalidInputException(f"OCR inference execution failed: {str(err)}")

        t_inf_end = time.perf_counter()
        inf_ms = (t_inf_end - t_inf_start) * 1000

        # 3. Postprocessing & Region Filtering
        t_post_start = time.perf_counter()
        accepted_regions: List[TextRegion] = []
        text_lines: List[str] = []
        confidences: List[float] = []

        for item in raw_results:
            # EasyOCR detail=1 returns (bbox_points, text, confidence)
            if len(item) == 3:
                raw_bbox, text, conf = item
            elif len(item) == 2:
                raw_bbox, text = item
                conf = 1.0
            else:
                continue

            conf_val = float(conf)
            cleaned_text = str(text).strip()

            if conf_val < min_confidence or not cleaned_text:
                continue

            # Convert 4 corner points [[x1, y1], [x2, y2], [x3, y3], [x4, y4]]
            poly_points: List[List[int]] = []
            xs: List[int] = []
            ys: List[int] = []
            for pt in raw_bbox:
                px = int(round(float(pt[0])))
                py = int(round(float(pt[1])))
                poly_points.append([px, py])
                xs.append(px)
                ys.append(py)

            x_min = max(0, min(xs))
            y_min = max(0, min(ys))
            x_max = min(img_width, max(xs))
            y_max = min(img_height, max(ys))

            rect_box = [x_min, y_min, x_max, y_max]
            norm_box = [
                round(x_min / img_width, 4) if img_width > 0 else 0.0,
                round(y_min / img_height, 4) if img_height > 0 else 0.0,
                round(x_max / img_width, 4) if img_width > 0 else 0.0,
                round(y_max / img_height, 4) if img_height > 0 else 0.0,
            ]

            accepted_regions.append(
                TextRegion(
                    text=cleaned_text,
                    confidence=round(conf_val, 4),
                    bbox=poly_points,
                    bounding_box=rect_box,
                    normalized_bounding_box=norm_box,
                )
            )
            text_lines.append(cleaned_text)
            confidences.append(conf_val)

        # Aggregate full text
        full_text = "\n".join(text_lines)

        # Compute summary metrics
        total_regions = len(accepted_regions)
        avg_conf = round(sum(confidences) / total_regions, 4) if total_regions > 0 else 0.0
        max_conf = round(max(confidences), 4) if total_regions > 0 else 0.0

        summary = OcrSummary(
            total_regions=total_regions,
            average_confidence=avg_conf,
            highest_confidence=max_conf,
            has_text=total_regions > 0,
        )

        image_meta = ImageMetadata(
            filename=filename,
            content_type=content_type,
            width=img_width,
            height=img_height,
            size_bytes=file_size_bytes,
        )

        t_post_end = time.perf_counter()
        post_ms = (t_post_end - t_post_start) * 1000
        total_ms = (t_post_end - t_total_start) * 1000

        timing = InferenceTiming(
            preprocess_ms=round(prep_ms, 2),
            inference_ms=round(inf_ms, 2),
            postprocess_ms=round(post_ms, 2),
            total_ms=round(total_ms, 2),
        )

        return full_text, accepted_regions, summary, image_meta, timing
