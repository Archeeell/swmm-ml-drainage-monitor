"""M3-03a spike: load the multi-site v5.2 joblib bundle and run one sample prediction.

Run from the repository root:
    .\\backend\\.venv\\Scripts\\python.exe -m backend.scripts.model_spike
or directly:
    .\\backend\\.venv\\Scripts\\python.exe backend/scripts/model_spike.py
"""

from __future__ import annotations

import json
import struct
import sys
import tempfile
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[2]
ML_DIR = REPO_ROOT / "ml"
BUNDLE_PATH = ML_DIR / "model_shared_pemogan_production_v5_2.joblib"

# The joblib bundle pickles classes from top-level module `fitur_multisite_v1_1`
# (PriorClassifier, PriorRegressor, ProbabilityCalibrator), so `ml/` must be on
# sys.path before joblib.load().
if str(ML_DIR) not in sys.path:
    sys.path.insert(0, str(ML_DIR))

import fitur_multisite_v1_1 as fm  # noqa: E402
import joblib  # noqa: E402
import numpy as np  # noqa: E402
import pandas as pd  # noqa: E402
import xgboost as xgb  # noqa: E402

# Sample static site parameters (hardcoded in-domain values, NOT real Civil site data).
# Kept inside bundle["feature_ranges"] (note: manning_n=0.025, conduit_length_m in [30, 200],
# local_flow_length_m in [47.5, 203]).
SAMPLE_SITE_PARAMS = {
    "jenis_material": 1,
    "geometry_by_conduit": {
        "C1": {
            "shape": "RECT_OPEN",
            "tinggi": 1.0,
            "lebar": 1.2,
            "talud_kiri": 0.0,
            "talud_kanan": 0.0,
        },
        "C2": {
            "shape": "RECT_OPEN",
            "tinggi": 1.1,
            "lebar": 1.3,
            "talud_kiri": 0.0,
            "talud_kanan": 0.0,
        },
        "C3": {
            "shape": "RECT_OPEN",
            "tinggi": 1.2,
            "lebar": 1.4,
            "talud_kiri": 0.0,
            "talud_kanan": 0.0,
        },
        "C4": {
            "shape": "RECT_OPEN",
            "tinggi": 1.3,
            "lebar": 1.5,
            "talud_kiri": 0.0,
            "talud_kanan": 0.0,
        },
    },
    "manning_by_conduit": {"C1": 0.025, "C2": 0.025, "C3": 0.025, "C4": 0.025},
    "conduits": {
        "C1": {"s0": 0.004, "length_m": 120.0},
        "C2": {"s0": 0.003, "length_m": 140.0},
        "C3": {"s0": 0.0025, "length_m": 150.0},
        "C4": {"s0": 0.002, "length_m": 160.0},
    },
    "subcatchments": {
        "S1": {
            "area_ha": 5.5,
            "impervious_percent": 65.0,
            "slope_percent": 1.5,
            "flow_length_m": 120.0,
        },
        "S2": {
            "area_ha": 6.0,
            "impervious_percent": 70.0,
            "slope_percent": 1.2,
            "flow_length_m": 130.0,
        },
        "S3": {
            "area_ha": 6.5,
            "impervious_percent": 72.0,
            "slope_percent": 1.0,
            "flow_length_m": 140.0,
        },
        "S4": {
            "area_ha": 7.0,
            "impervious_percent": 75.0,
            "slope_percent": 0.8,
            "flow_length_m": 150.0,
        },
    },
}

# Sample 24-hour rainfall series (mm/h) with a 6-hour contiguous rain event (> 0.1 mm/h).
SAMPLE_HOURLY_MM = [0.0, 4.0, 12.0, 45.0, 30.0, 16.0, 8.0] + [0.0] * 17


def _predict_regressor(spec: dict, x_df: pd.DataFrame) -> np.ndarray:
    raw = np.asarray(spec["model"].predict(x_df), dtype=float)
    if spec["kind"] == "log_xgb":
        smearing = float(spec.get("smearing", 1.0))
        return np.maximum(0.0, np.expm1(np.clip(raw, -10.0, 20.0)) * smearing)
    return np.maximum(0.0, raw)


def _predict_model_set(models: dict, x_df: pd.DataFrame) -> pd.DataFrame:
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


def _predict_pack(pack: dict, x_df: pd.DataFrame) -> pd.DataFrame:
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
            "expected_volume": raw["expected_volume"].to_numpy(),
            "expected_peak": raw["expected_peak"].to_numpy(),
            "volume_cond": raw["volume_cond"].to_numpy(),
            "duration_cond": raw["duration_cond"].to_numpy(),
            "peak_cond": raw["peak_cond"].to_numpy(),
        }
    )


def _add_upstream_report_features(
    junction_indices: list[int], reports: pd.DataFrame
) -> pd.DataFrame:
    out = np.zeros((len(junction_indices), 7), dtype=float)
    prev: list[int] = []
    for row_idx in sorted(range(len(junction_indices)), key=lambda i: junction_indices[i]):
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


def _ood_check(x_df: pd.DataFrame, bundle: dict) -> list[dict]:
    outside: list[dict] = []
    tol = float(bundle["ood_tolerance"])
    for idx in range(len(x_df)):
        for col, (lo, hi) in bundle["feature_ranges"].items():
            val = float(x_df.iloc[idx][col])
            span = max(hi - lo, abs(hi) * 1e-6, 1e-6)
            pad = tol * span
            if val < lo - pad or val > hi + pad:
                outside.append(
                    {
                        "junction_id": f"J{idx + 1}",
                        "feature": col,
                        "value": round(val, 6),
                        "training_range": [round(lo, 6), round(hi, 6)],
                    }
                )
    return outside


def _draft_overflow_status(peak_m3s: float) -> str:
    if peak_m3s <= 1e-9:
        return "Aman (draf)"
    if peak_m3s <= 0.05:
        return "Waspada (draf)"
    return "Banjir (draf)"


def _parse_ubj(data: bytes, i: int = 0) -> tuple[object, int]:
    """Minimal UBJSON decoder used only to inspect the pickled XGBoost Config section."""
    tag = chr(data[i])
    i += 1
    if tag == "Z":
        return None, i
    if tag == "T":
        return True, i
    if tag == "F":
        return False, i
    if tag == "i":
        return struct.unpack_from(">b", data, i)[0], i + 1
    if tag == "U":
        return data[i], i + 1
    if tag == "I":
        return struct.unpack_from(">h", data, i)[0], i + 2
    if tag == "l":
        return struct.unpack_from(">i", data, i)[0], i + 4
    if tag == "L":
        return struct.unpack_from(">q", data, i)[0], i + 8
    if tag == "d":
        return struct.unpack_from(">f", data, i)[0], i + 4
    if tag == "D":
        return struct.unpack_from(">d", data, i)[0], i + 8
    if tag == "C":
        return chr(data[i]), i + 1
    if tag == "S":
        length, i = _parse_ubj(data, i)
        if not isinstance(length, int):
            raise ValueError("UBJSON string length must be int")
        return data[i : i + length].decode("utf-8", "replace"), i + length
    if tag == "[":
        if chr(data[i]) == "#":
            i += 1
            count, i = _parse_ubj(data, i)
            if not isinstance(count, int):
                raise ValueError("UBJSON array count must be int")
            arr = []
            for _ in range(count):
                val, i = _parse_ubj(data, i)
                arr.append(val)
            return arr, i
        arr = []
        while chr(data[i]) != "]":
            val, i = _parse_ubj(data, i)
            arr.append(val)
        return arr, i + 1
    if tag == "{":
        obj: dict[str, object] = {}
        while chr(data[i]) != "}":
            key_len, i = _parse_ubj(data, i)
            if not isinstance(key_len, int):
                raise ValueError("UBJSON object key length must be int")
            key = data[i : i + key_len].decode("utf-8", "replace")
            i += key_len
            val, i = _parse_ubj(data, i)
            obj[key] = val
        return obj, i + 1
    raise ValueError(f"Unsupported UBJSON tag {tag!r} at offset {i - 1}")


def _load_bundle_cross_os(path: Path) -> tuple[dict, int]:
    """Load joblib bundle, falling back cleanly if Linux std::mt19937 rng_state fails on Windows.

    Boosters trained on Colab Linux serialize `Config.learner.generic_param.rng_state`
    using libstdc++ (625 tokens), which Windows MSVC XGBoost rejects with
    `XGBoostError: input stream corrupted`. When that happens, load the untouched
    `Model` UBJSON bytes directly and replace only `rng_state` (plus `device='cpu'`).
    """
    orig_setstate = xgb.core.Booster.__setstate__
    patched_boosters = 0

    def _safe_setstate(self: xgb.Booster, state: dict) -> None:
        nonlocal patched_boosters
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
        if not isinstance(cfg, dict):
            raise ValueError("Expected dict for XGBoost Config section")

        with tempfile.NamedTemporaryFile(suffix=".ubj", delete=False) as tf:
            tf.write(model_bytes)
            tmp_path = Path(tf.name)
        try:
            bst = xgb.Booster()
            bst.load_model(str(tmp_path))
        finally:
            tmp_path.unlink(missing_ok=True)

        local_cfg = json.loads(bst.save_config())
        learner = cfg["learner"]
        if isinstance(learner, dict):
            generic = learner["generic_param"]
            if isinstance(generic, dict):
                generic["rng_state"] = local_cfg["learner"]["generic_param"]["rng_state"]
                generic["device"] = "cpu"
        bst.load_config(json.dumps(cfg))

        self.__dict__.update({k: v for k, v in state.items() if k != "handle"})
        self.handle = bst.handle
        bst.handle = None
        patched_boosters += 1

    xgb.core.Booster.__setstate__ = _safe_setstate
    try:
        bundle = joblib.load(path)
    finally:
        xgb.core.Booster.__setstate__ = orig_setstate
    return bundle, patched_boosters


def main() -> None:
    if not BUNDLE_PATH.is_file():
        raise FileNotFoundError(f"Model bundle not found: {BUNDLE_PATH}")

    bundle, patched = _load_bundle_cross_os(BUNDLE_PATH)
    print("Bundle version      :", bundle["bundle_version"])
    print("Cross-OS patched    :", patched, "boosters")
    print("Training environment:", json.dumps(bundle.get("environment", {})))
    print("Mode data           :", bundle.get("mode_data"))
    print("Feature count       :", len(bundle["feature_columns"]))
    print("Architectures       :", list(bundle["architectures"].keys()))
    print("OOD tolerance       :", bundle.get("ood_tolerance"))
    print("durasi_hujan_jam rng:", bundle["feature_ranges"]["durasi_hujan_jam"])
    print(
        "Threshold B / C     :",
        bundle["threshold_policy"]["B"],
        "/",
        bundle["threshold_policy"]["C"],
    )

    profile = fm.profile_from_parameters(
        "SPIKE_SAMPLE_SITE",
        SAMPLE_SITE_PARAMS,
        latitude=-8.7,
        longitude=115.2,
    )
    print("Profile integrity OK:", fm.verify_site_profile_integrity(profile))

    rain_features, rain_status = fm.rainfall_features_from_hourly(SAMPLE_HOURLY_MM)
    print("Rainfall status     :", rain_status)
    print("Rainfall features   :", json.dumps(rain_features))

    rows = [
        fm.build_new_site_features(profile, rain_features, j).iloc[0].to_dict()
        for j in range(1, 5)
    ]
    x_site = pd.DataFrame(rows, columns=bundle["feature_columns"]).astype(float)

    ood = _ood_check(x_site, bundle)
    print("OOD violations      :", len(ood), ood[:5] if ood else "")

    pack_b = bundle["architectures"]["B_shared"]
    pred_b = _predict_pack(pack_b, x_site)

    pack_c = bundle["architectures"]["C_upstream_OOF"]
    b_reports = _predict_model_set(pack_b["models"], x_site)
    upstream = _add_upstream_report_features([1, 2, 3, 4], b_reports)
    pred_c = _predict_pack(pack_c, pd.concat([x_site.reset_index(drop=True), upstream], axis=1))

    for arch_name, pred_df in [("B_shared", pred_b), ("C_upstream_OOF", pred_c)]:
        print(f"\n=== {arch_name} predictions (J1-J4) ===")
        for idx, jid in enumerate(fm.JUNCTIONS):
            row = pred_df.iloc[idx]
            peak = float(row["peak_flooding_rate_pred"])
            print(
                f"  {jid}: prob={row['prob_banjir']:.5f} banjir={int(row['banjir_pred'])} "
                f"ratio={row['rasio_penuh_pred']:.4f} peak={peak:.6f} m3/s "
                f"vol={row['vol_banjir_pred']:.4f} m3 dur={row['durasi_banjir_pred']:.2f} min "
                f"status={_draft_overflow_status(peak)}"
            )


if __name__ == "__main__":
    main()
