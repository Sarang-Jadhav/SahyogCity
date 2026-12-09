"""
SahyogCity AI Service — YOLO Image Analysis Model Wrapper

Implements BaseAIModel for local YOLOv8 object detection on CPU.
Uses YOLOv8 Nano (yolov8n.pt, ~6.2MB) for efficient municipal evidence inspection.
"""

import io
import os
import time
from typing import Any, Dict, List, Optional, Tuple
from PIL import Image

from app.config import settings
from app.models.schemas import (
    BoundingBox,
    BoundingBoxNormalized,
    InferenceTiming,
    ModelMetadata,
    ModelStatusEnum,
    ModelTypeEnum,
    YoloAnalysisSummary,
    YoloDetection,
)
from app.services.base_model import BaseAIModel
from app.utils.exceptions import InvalidInputException, ModelNotLoadedException
from app.utils.logging import get_logger

logger = get_logger("models.yolo")


class YoloModel(BaseAIModel):
    """
    Local YOLOv8 Nano object detection model for CPU inference.
    """

    def __init__(
        self,
        weights_path: Optional[str] = None,
        device: str = "cpu",
    ):
        super().__init__(
            name="yolo",
            model_type=ModelTypeEnum.OBJECT_DETECTION,
            description="Visual object detection & civic infrastructure defect identification using YOLOv8 Nano on CPU.",
            target_phase="Phase 9B",
            device=device,
            version="yolov8n",
            metadata={
                "architecture": "YOLOv8 Nano",
                "default_confidence_threshold": settings.yolo_default_conf,
                "default_iou_threshold": settings.yolo_default_iou,
                "weights_path": weights_path or settings.yolo_model_path,
                "dataset": "COCO",
            },
        )
        self.weights_path = weights_path or settings.yolo_model_path
        self._class_names: Dict[int, str] = {}

    def load(self) -> None:
        """
        Loads YOLOv8 Nano weights into memory on the configured compute device.
        """
        try:
            self.status = ModelStatusEnum.LOADING
            logger.info(f"Loading YOLOv8 Nano model weights from: {self.weights_path} [device={self.device}]...")

            # Ensure model directory exists
            os.makedirs(os.path.dirname(self.weights_path), exist_ok=True)

            from ultralytics import YOLO

            # Ultralytics will load the local weights file, or download yolov8n.pt if not yet present
            model = YOLO(self.weights_path)

            # Store class name mappings
            self._class_names = model.names or {}
            self._model_instance = model
            self.status = ModelStatusEnum.READY

            logger.info(
                f"YOLOv8 Nano loaded successfully! Registered {len(self._class_names)} detection classes."
            )
        except Exception as err:
            self.status = ModelStatusEnum.FAILED
            self._model_instance = None
            logger.error(f"Failed to load YOLO model: {str(err)}", exc_info=True)
            raise

    def unload(self) -> None:
        """
        Unloads YOLO model weights from memory.
        """
        logger.info("Unloading YOLO model weights from memory...")
        self._model_instance = None
        self._class_names = {}
        self.status = ModelStatusEnum.NOT_LOADED
        logger.info("YOLO model unloaded.")

    def predict(
        self,
        image_input: Any,
        conf_threshold: Optional[float] = None,
        iou_threshold: Optional[float] = None,
        max_detections: int = 100,
        **kwargs,
    ) -> Tuple[List[YoloDetection], YoloAnalysisSummary, InferenceTiming]:
        """
        Executes YOLO inference on an input image.

        :param image_input: PIL Image instance or bytes.
        :param conf_threshold: Confidence filter threshold (0.01 to 1.0).
        :param iou_threshold: NMS IoU threshold (0.01 to 1.0).
        :param max_detections: Max number of bounding boxes.
        :return: (detections, summary, timing)
        """
        if not self.is_ready():
            raise ModelNotLoadedException(self.name)

        start_total = time.perf_counter()

        # 1. Preprocess / Decode Image
        start_prep = time.perf_counter()
        pil_image = None
        if isinstance(image_input, Image.Image):
            pil_image = image_input
        elif isinstance(image_input, (bytes, bytearray)):
            try:
                pil_image = Image.open(io.BytesIO(image_input))
            except Exception as err:
                raise InvalidInputException(f"Failed to decode image input: {str(err)}")
        else:
            raise InvalidInputException("Unsupported image input type for YOLO inference.")

        # Ensure image is RGB (convert RGBA/grayscale/etc.)
        if pil_image.mode != "RGB":
            pil_image = pil_image.convert("RGB")

        img_width, img_height = pil_image.size
        prep_ms = (time.perf_counter() - start_prep) * 1000.0

        # 2. Run Inference
        conf = conf_threshold if conf_threshold is not None else settings.yolo_default_conf
        iou = iou_threshold if iou_threshold is not None else settings.yolo_default_iou

        start_infer = time.perf_counter()
        results = self._model_instance.predict(
            source=pil_image,
            conf=conf,
            iou=iou,
            max_det=max_detections,
            device=self.device,
            verbose=False,
        )
        infer_ms = (time.perf_counter() - start_infer) * 1000.0

        # 3. Postprocess Detections & Bounding Boxes
        start_post = time.perf_counter()
        detections: List[YoloDetection] = []
        detected_classes_set = set()
        class_counts: Dict[str, int] = {}

        if results and len(results) > 0:
            result = results[0]
            boxes = result.boxes

            if boxes is not None and len(boxes) > 0:
                xyxy_coords = boxes.xyxy.cpu().numpy()
                confs = boxes.conf.cpu().numpy()
                classes = boxes.cls.cpu().numpy().astype(int)

                for idx in range(len(boxes)):
                    x1, y1, x2, y2 = xyxy_coords[idx]
                    score = float(confs[idx])
                    cls_id = int(classes[idx])
                    cls_name = self._class_names.get(cls_id, f"class_{cls_id}")

                    # Calculate pixel width and height
                    box_w = max(0.0, float(x2 - x1))
                    box_h = max(0.0, float(y2 - y1))

                    # Calculate normalized coordinates (0.0 to 1.0)
                    norm_x1 = max(0.0, min(1.0, float(x1 / img_width))) if img_width > 0 else 0.0
                    norm_y1 = max(0.0, min(1.0, float(y1 / img_height))) if img_height > 0 else 0.0
                    norm_x2 = max(0.0, min(1.0, float(x2 / img_width))) if img_width > 0 else 0.0
                    norm_y2 = max(0.0, min(1.0, float(y2 / img_height))) if img_height > 0 else 0.0

                    bbox = BoundingBox(
                        x_min=round(float(x1), 2),
                        y_min=round(float(y1), 2),
                        x_max=round(float(x2), 2),
                        y_max=round(float(y2), 2),
                        width=round(box_w, 2),
                        height=round(box_h, 2),
                        normalized=BoundingBoxNormalized(
                            x_min=round(norm_x1, 4),
                            y_min=round(norm_y1, 4),
                            x_max=round(norm_x2, 4),
                            y_max=round(norm_y2, 4),
                        ),
                    )

                    detections.append(
                        YoloDetection(
                            class_id=cls_id,
                            class_name=cls_name,
                            confidence=round(score, 4),
                            bounding_box=bbox,
                        )
                    )

                    detected_classes_set.add(cls_name)
                    class_counts[cls_name] = class_counts.get(cls_name, 0) + 1

        post_ms = (time.perf_counter() - start_post) * 1000.0
        total_ms = (time.perf_counter() - start_total) * 1000.0

        summary = YoloAnalysisSummary(
            total_detections=len(detections),
            detected_classes=sorted(list(detected_classes_set)),
            class_counts=class_counts,
        )

        timing = InferenceTiming(
            preprocess_ms=round(prep_ms, 2),
            inference_ms=round(infer_ms, 2),
            postprocess_ms=round(post_ms, 2),
            total_ms=round(total_ms, 2),
        )

        return detections, summary, timing
