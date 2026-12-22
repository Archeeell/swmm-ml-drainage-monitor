"""Multi-site v5.2 XGBoost joblib model predictor (`MODEL_KIND=model`).

Loads `ml/model_shared_pemogan_production_v5_2.joblib` once per process and
exposes `ModelPredictor` matching the `Predictor` protocol.

Requirements:
- `fitur_multisite_v1_1.py` must be importable as the top-level module
  `fitur_multisite_v1_1` because the joblib bundle pickles classes from it
  (`PriorClassifier`, `PriorRegressor`, `ProbabilityCalibrator`).
- Boosters trained on Colab Linux serialize libstdc++ `std::mt19937`
  `rng_state` (625 tokens) inside UBJSON `Config`, which Windows MSVC XGBoost
  rejects with `XGBoostError: input stream corrupted`. `_load_bundle()` falls
  back cleanly to loading the untouched `Model` UBJSON bytes directly with a
  local `rng_state` and `device="cpu"` only when that specific error occurs.
"""

from __future__ import annotations

import json
import os
import struct
import sys
import tempfile
from collections.abc import Mapping, Sequence
from functools import lru_cache
from pathlib import Path
from typing import Any

from backend.core.predictor import ModelInfo
from backend.core.site_profile import (
    JUNCTION_IDS,
    JunctionPrediction,
    OutOfRangeFeature,
    RainSummary,
    RainSummarySource,
    SitePrediction,
    derive_site_profile_from_static,
    scalar_rainfall_to_hourly,
    validate_site_profile,
)
from backend.core.status import Thresholds, status_from_full_ratio, status_from_rate

REPO_ROOT = Path(__file__).resolve().parents[2]
DEFAULT_MODEL_PATH = REPO_ROOT / "ml" / "model_shared_pemogan_production_v5_2.joblib"
DEFAULT_ARCHITECTURE = "B_shared"
SUPPORTED_ARCHITECTURES = ("B_shared", "C_upstream_OOF")


def _parse_ubj(data: bytes, offset: int = 0) -> tuple[Any, int]:
    """Minimal UBJSON decoder used only to read XGBoost's pickled Config section."""
    tag = chr(data[offset])
    offset += 1
    if tag == "Z":
        return None, offset
    if tag == "T":
        return True, offset
    if tag == "F":
        return False, offset
    if tag == "i":
        return struct.unpack_from(">b", data, offset)[0], offset + 1
    if tag == "U":
        return data[offset], offset + 1
    if tag == "I":
        return struct.unpack_from(">h", data, offset)[0], offset + 2
    if tag == "l":
        return struct.unpack_from(">i", data, offset)[0], offset + 4
    if tag == "L":
        return struct.unpack_from(">q", data, offset)[0], offset + 8
    if tag == "d":
        return struct.unpack_from(">f", data, offset)[0], offset + 4
    if tag == "D":
        return struct.unpack_from(">d", data, offset)[0], offset + 8
    if tag == "C":
        return chr(data[offset]), offset + 1
    if tag == "S":
        length, offset = _parse_ubj(data, offset)
        return data[offset : offset + length].decode("utf-8", "replace"), offset + length
    if tag == "[":
        if chr(data[offset]) == "#":
            offset += 1
            count, offset = _parse_ubj(data, offset)
            items = []
            for _ in range(count):
                val, offset = _parse_ubj(data, offset)
                items.append(val)
            return items, offset
        items = []
        while chr(data[offset]) != "]":
            val, offset = _parse_ubj(data, offset)
            items.append(val)
        return items, offset + 1
    if tag == "{":
        obj: dict[str, Any] = {}
        while chr(data[offset]) != "}":
            key_len, offset = _parse_ubj(data, offset)
            key = data[offset : offset + key_len].decode("utf-8", "replace")
            offset += key_len
            val, offset = _parse_ubj(data, offset)
            obj[key] = val
        return obj, offset + 1
    raise ValueError(f"Unsupported UBJSON tag {tag!r} at offset {offset - 1}")


def _ensure_feature_module(ml_dir: Path) -> Any:
    """Put `ml_dir` on `sys.path` and import `fitur_multisite_v1_1` at top level."""
    ml_dir_str = str(ml_dir.resolve())
    if not (ml_dir / "fitur_multisite_v1_1.py").is_file():
        raise FileNotFoundError(
            f"fitur_multisite_v1_1.py not found in {ml_dir}. "
            "Set ML_DIR or place the module next to the model bundle."
        )
    if ml_dir_str not in sys.path:
        sys.path.insert(0, ml_dir_str)
    import fitur_multisite_v1_1 as fm  # type: ignore[import-not-found]

    return fm


def _load_bundle(path: Path) -> dict[str, Any]:
    """Load the joblib bundle, handling Linux->Windows XGBoost rng_state mismatch."""
    import joblib
    import xgboost as xgb

    orig_setstate = xgb.core.Booster.__setstate__

    def _cross_os_setstate(self: Any, state: dict[str, Any]) -> None:
        buf = state.get("handle")
        if buf is None:
            orig_setstate(self, state)
            return
        raw = bytes(buf)
        try:
            orig_setstate(self, state)
            return
        except xgb._c_api.XGBoostError as exc:
            if "input stream corrupted" not in str(exc):
                raise

        model_marker = b"L\x00\x00\x00\x00\x00\x00\x00\x05Model{"
        cfg_marker = b"L\x00\x00\x00\x00\x00\x00\x00\x06Config{"
        mpos = raw.index(model_marker) + len(model_marker) - 1
        cpos = raw.index(cfg_marker) + len(cfg_marker) - 1
        model_bytes = raw[mpos:-1]
        cfg_bytes = raw[cpos : raw.index(model_marker)]
        cfg, _ = _parse_ubj(cfg_bytes, 0)

        with tempfile.NamedTemporaryFile(suffix=".ubj", delete=False) as tf:
            tf.write(model_bytes)
            tmp_path = Path(tf.name)
        try:
            bst = xgb.Booster()
            bst.load_model(str(tmp_path))
        finally:
            tmp_path.unlink(missing_ok=True)

        local_cfg = json.loads(bst.save_config())
        cfg["learner"]["generic_param"]["rng_state"] = local_cfg["learner"]["generic_param"][
            "rng_state"
        ]
        cfg["learner"]["generic_param"]["device"] = "cpu"
        bst.load_config(json.dumps(cfg))

        self.__dict__.update({k: v for k, v in state.items() if k != "handle"})
        self.handle = bst.handle
        bst.handle = None

    xgb.core.Booster.__setstate__ = _cross_os_setstate
    try:
        bundle = joblib.load(path)
    finally:
        xgb.core.Booster.__setstate__ = orig_setstate

    if not isinstance(bundle, dict) or "architectures" not in bundle:
        raise ValueError(f"Invalid model bundle structure in {path}")
    return bundle


def _predict_regressor(spec: dict[str, Any], x_df: Any) -> Any:
    import numpy as np

    raw = np.asarray(spec["model"].predict(x_df), dtype=float)
    if spec["kind"] == "log_xgb":
        smearing = float(spec.get("smearing", 1.0))
        return np.maximum(0.0, np.expm1(np.clip(raw, -10.0, 20.0)) * smearing)
    return np.maximum(0.0, raw)


def _predict_model_set(models: dict[str, Any], x_df: Any) -> Any:
    import numpy as np
    import pandas as pd

    prob = np.asarray(models["clf"].predict_proba(x_df)[:, 1], dtype=float)
    ratio = _predict_regressor(models["ratio"], x_df)
    vol = _predict_regressor(models["volume"], x_df)
    dur = _predict_regressor(models["durasi_banjir_mnt"], x_df)
    peak = _predict_regressor(models["peak_flooding_rate_m3s"], x_df)
    return pd.DataFrame(
        {
            "prob_raw": prob,
            "ratio": ratio,
            "volume_cond": vol,
            "duration_cond": dur,
            "peak_cond": peak,
            "expected_volume": prob * vol,
            "expected_peak": prob * peak,
        }
    )


def _predict_pack(pack: dict[str, Any], x_df: Any) -> Any:
    import numpy as np
    import pandas as pd

    raw = _predict_model_set(pack["models"], x_df)
    prob = pack["calibrator"].predict(raw["prob_raw"].to_numpy())
    threshold = float(pack["threshold"])
    flood = (prob >= threshold).astype(int)
    return pd.DataFrame(
        {
            "prob_banjir": prob,
            "banjir_pred": flood,
            "rasio_penuh_pred": raw["ratio"].to_numpy(),
            "vol_banjir_pred": np.where(flood == 1, raw["volume_cond"], 0.0),
            "durasi_banjir_pred": np.where(flood == 1, raw["duration_cond"], 0.0),
            "peak_flooding_rate_pred": np.where(flood == 1, raw["peak_cond"], 0.0),
        }
    )


def _add_upstream_report_features(reports: Any) -> Any:
    import numpy as np
    import pandas as pd

    n_rows = len(reports)
    out = np.zeros((n_rows, 7), dtype=float)
    prev: list[int] = []
    for row_idx in range(n_rows):
        if prev:
            p = np.asarray([reports.loc[k, "prob_raw"] for k in prev], dtype=float)
            v = np.asarray([reports.loc[k, "expected_volume"] for k in prev], dtype=float)
            q = np.asarray([reports.loc[k, "expected_peak"] for k in prev], dtype=float)
            r = np.asarray([reports.loc[k, "ratio"] for k in prev], dtype=float)
            out[row_idx] = [
                float(len(prev)),
                float(p.max()),
                float(p.mean()),
                float(1.0 - np.prod(1.0 - p)),
                float(v.sum()),
                float(q.sum()),
                float(r.max()),
            ]
        prev.append(row_idx)
    names = [
        "upstream_count",
        "upstream_probability_max",
        "upstream_probability_mean",
        "upstream_probability_any",
        "upstream_expected_volume_sum_m3",
        "upstream_expected_peak_sum_m3s",
        "upstream_ratio_max",
    ]
    return pd.DataFrame(out, columns=names)


def _interval(value: float, q90: float | None, digits: int) -> tuple[float, float] | None:
    if q90 is None:
        return None
    return (round(max(0.0, value - float(q90)), digits), round(value + float(q90), digits))


class ModelPredictor:
    """Predictor backed by the multi-site v5.2 XGBoost joblib bundle."""

    def __init__(
        self,
        model_path: Path | None = None,
        *,
        ml_dir: Path | None = None,
        architecture: str = DEFAULT_ARCHITECTURE,
    ) -> None:
        if architecture not in SUPPORTED_ARCHITECTURES:
            raise ValueError(
                f"Unsupported MODEL_ARCHITECTURE={architecture!r}. "
                f"Expected one of {SUPPORTED_ARCHITECTURES}."
            )
        resolved_model = (model_path or DEFAULT_MODEL_PATH).resolve()
        if not resolved_model.is_file():
            raise FileNotFoundError(
                f"Model bundle not found: {resolved_model}. "
                "Set MODEL_PATH or download the artifact via backend/scripts/download_model.py."
            )
        resolved_ml_dir = (ml_dir or resolved_model.parent).resolve()

        self._fm = _ensure_feature_module(resolved_ml_dir)
        self._bundle = _load_bundle(resolved_model)
        self._architecture = architecture
        self._pack = self._bundle["architectures"][architecture]
        self._pack_b = self._bundle["architectures"]["B_shared"]
        self._feature_columns: list[str] = list(self._bundle["feature_columns"])
        self._feature_ranges: dict[str, tuple[float, float]] = self._bundle["feature_ranges"]
        self._ood_tolerance = float(self._bundle["ood_tolerance"])
        self._threshold = float(self._pack["threshold"])
        self._intervals: dict[str, float | None] = self._pack.get("intervals") or {}
        self._info = ModelInfo(
            kind="model",
            version=str(self._bundle["bundle_version"]),
            is_stub=bool(self._bundle.get("dryrun_warning", False)),
            architecture=architecture,
            threshold=round(self._threshold, 6),
        )

    @property
    def model_info(self) -> ModelInfo:
        return self._info

    @property
    def feature_ranges(self) -> dict[str, tuple[float, float]]:
        """Training feature min/max ranges from the loaded bundle."""
        return dict(self._feature_ranges)

    def _build_profile(
        self,
        static_params: Mapping[str, float],
        site_profile: Mapping[str, object] | None,
        *,
        site_id: str,
        lat: float | None,
        lng: float | None,
    ) -> dict[str, Any]:
        raw_profile = (
            validate_site_profile(site_profile)
            if site_profile is not None
            else derive_site_profile_from_static(static_params)
        )
        profile: dict[str, Any] = self._fm.profile_from_parameters(
            site_id,
            raw_profile,
            latitude=lat,
            longitude=lng,
        )
        if not self._fm.verify_site_profile_integrity(profile):
            raise ValueError("site_profile failed integrity verification")
        return profile

    def _ood_check(self, x_site: Any) -> list[OutOfRangeFeature]:
        outside: list[OutOfRangeFeature] = []
        for idx, jid in enumerate(JUNCTION_IDS):
            for col, (lo, hi) in self._feature_ranges.items():
                val = float(x_site.iloc[idx][col])
                span = max(hi - lo, abs(hi) * 1e-6, 1e-6)
                pad = self._ood_tolerance * span
                if val < lo - pad or val > hi + pad:
                    outside.append(
                        OutOfRangeFeature(
                            junction_id=jid,
                            feature=col,
                            value=round(val, 6),
                            training_range=(round(lo, 6), round(hi, 6)),
                        )
                    )
        return outside

    def predict_site(
        self,
        static_params: Mapping[str, float],
        rainfall_intensity: float,
        *,
        site_profile: Mapping[str, object] | None = None,
        hourly_rainfall_mm: Sequence[float] | None = None,
        site_id: str = "SITE",
        lat: float | None = None,
        lng: float | None = None,
        thresholds: Thresholds | None = None,
    ) -> SitePrediction:
        """Run full 4-junction inference and return headline + per-junction results."""
        import pandas as pd

        source: RainSummarySource
        if hourly_rainfall_mm is not None:
            series = [float(v) for v in hourly_rainfall_mm]
            source = "hourly_series"
        else:
            series = scalar_rainfall_to_hourly(float(rainfall_intensity))
            source = "synthetic_6h_design_storm"

        rain_features, rain_status = self._fm.rainfall_features_from_hourly(series)
        rain_summary = RainSummary(
            durasi_hujan_jam=float(rain_features["durasi_hujan_jam"]),
            hujan_puncak_60m_mm_jam=float(rain_features["hujan_puncak_60m_mm_jam"]),
            total_hujan_mm=float(rain_features["total_hujan_mm"]),
            posisi_puncak_hujan_norm=float(rain_features["posisi_puncak_hujan_norm"]),
            koef_var_intensitas_hujan=float(rain_features["koef_var_intensitas_hujan"]),
            source=source,
        )

        # Model was not trained on dry events; never label NO_RAIN as safe.
        if rain_status == "NO_RAIN":
            return SitePrediction(
                overflow_rate_m3s=0.0,
                status="unknown",
                prediction_state="no_rain",
                rain_summary=rain_summary,
            )

        profile = self._build_profile(
            static_params,
            site_profile,
            site_id=site_id,
            lat=lat,
            lng=lng,
        )
        rows = [
            self._fm.build_new_site_features(profile, rain_features, jidx).iloc[0].to_dict()
            for jidx in range(1, 5)
        ]
        x_site = pd.DataFrame(rows, columns=self._feature_columns).astype(float)

        ood = self._ood_check(x_site)
        if ood:
            return SitePrediction(
                overflow_rate_m3s=0.0,
                status="unknown",
                prediction_state="out_of_range",
                rain_summary=rain_summary,
                out_of_range_features=tuple(ood),
            )

        if self._architecture == "B_shared":
            pred_df = _predict_pack(self._pack, x_site)
        else:
            b_reports = _predict_model_set(self._pack_b["models"], x_site)
            upstream = _add_upstream_report_features(b_reports)
            x_chain = pd.concat([x_site.reset_index(drop=True), upstream], axis=1)
            pred_df = _predict_pack(self._pack, x_chain)

        qv = self._intervals.get("volume_m3_q90")
        qp = self._intervals.get("peak_m3s_q90")
        qd = self._intervals.get("duration_min_q90")

        junctions: list[JunctionPrediction] = []
        for idx, jid in enumerate(JUNCTION_IDS):
            row = pred_df.iloc[idx]
            prob = min(1.0, max(0.0, float(row["prob_banjir"])))
            flood_pred = bool(int(row["banjir_pred"]) == 1)
            ratio = max(0.0, float(row["rasio_penuh_pred"]))
            peak = max(0.0, float(row["peak_flooding_rate_pred"]))
            vol = max(0.0, float(row["vol_banjir_pred"]))
            dur = max(0.0, float(row["durasi_banjir_pred"]))
            junctions.append(
                JunctionPrediction(
                    junction_id=jid,
                    flood_probability=round(prob, 5),
                    flood_predicted=flood_pred,
                    full_ratio=round(ratio, 5),
                    peak_flooding_rate_m3s=round(peak, 6),
                    volume_m3=round(vol, 4),
                    duration_min=round(dur, 3),
                    status=(
                        status_from_full_ratio(ratio, thresholds)
                        if (thresholds is not None and thresholds.metric == "full_ratio")
                        or thresholds is None
                        else status_from_rate(peak, thresholds)
                    ),
                    interval_peak_q90=_interval(peak, qp, 6),
                    interval_volume_q90=_interval(vol, qv, 4),
                    interval_duration_q90=_interval(dur, qd, 3),
                )
            )

        priority = tuple(
            j.junction_id
            for j in sorted(
                junctions,
                key=lambda item: (item.volume_m3, item.flood_probability, item.full_ratio),
                reverse=True,
            )
        )
        headline_rate = max(j.peak_flooding_rate_m3s for j in junctions)
        headline_ratio = max(j.full_ratio for j in junctions)
        headline_status = (
            status_from_full_ratio(headline_ratio, thresholds)
            if (thresholds is not None and thresholds.metric == "full_ratio")
            or thresholds is None
            else status_from_rate(headline_rate, thresholds)
        )
        return SitePrediction(
            overflow_rate_m3s=round(headline_rate, 6),
            status=headline_status,
            prediction_state="ok",
            priority_order=priority,
            junctions=tuple(junctions),
            rain_summary=rain_summary,
        )

    def predict(
        self,
        static_params: Mapping[str, float],
        rainfall_intensity: float,
        *,
        site_profile: Mapping[str, object] | None = None,
        hourly_rainfall_mm: Sequence[float] | None = None,
    ) -> float:
        """Return headline overflow rate (worst junction peak m3/s)."""
        return self.predict_site(
            static_params,
            rainfall_intensity,
            site_profile=site_profile,
            hourly_rainfall_mm=hourly_rainfall_mm,
        ).overflow_rate_m3s


def _resolve_model_path() -> Path:
    raw = os.getenv("MODEL_PATH", "").strip()
    if not raw:
        return DEFAULT_MODEL_PATH
    path = Path(raw)
    return path if path.is_absolute() else (REPO_ROOT / path).resolve()


def _resolve_ml_dir() -> Path | None:
    raw = os.getenv("ML_DIR", "").strip()
    if not raw:
        return None
    path = Path(raw)
    return path if path.is_absolute() else (REPO_ROOT / path).resolve()


@lru_cache(maxsize=4)
def _cached_model_predictor(
    model_path_str: str,
    ml_dir_str: str | None,
    architecture: str,
) -> ModelPredictor:
    return ModelPredictor(
        Path(model_path_str),
        ml_dir=Path(ml_dir_str) if ml_dir_str else None,
        architecture=architecture,
    )


def get_cached_model_predictor() -> ModelPredictor:
    """Return a process-wide cached `ModelPredictor` configured by env vars."""
    model_path = _resolve_model_path()
    ml_dir = _resolve_ml_dir()
    architecture = os.getenv("MODEL_ARCHITECTURE", DEFAULT_ARCHITECTURE).strip()
    return _cached_model_predictor(
        str(model_path),
        str(ml_dir) if ml_dir is not None else None,
        architecture or DEFAULT_ARCHITECTURE,
    )


def clear_model_cache() -> None:
    """Drop the cached `ModelPredictor` (tests only)."""
    _cached_model_predictor.cache_clear()


__all__ = [
    "DEFAULT_ARCHITECTURE",
    "DEFAULT_MODEL_PATH",
    "SUPPORTED_ARCHITECTURES",
    "ModelPredictor",
    "clear_model_cache",
    "get_cached_model_predictor",
]
