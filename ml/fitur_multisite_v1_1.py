"""Shared feature engineering for Pemogan multi-site / four-junction networks.
Coordinates and site_id are metadata only; they are deliberately excluded from model features.
Supports sites with the same four-junction chain J1->J2->J3->J4 and one monitoring site per .inp.
"""
from __future__ import annotations
import numpy as np
import pandas as pd

VERSION = "multisite_v1.3_variable_conduit_geometry"
JUNCTIONS = ["J1", "J2", "J3", "J4"]
RAIN_FEATURES = [
    "durasi_hujan_jam", "hujan_puncak_60m_mm_jam", "total_hujan_mm",
    "posisi_puncak_hujan_norm", "koef_var_intensitas_hujan",
]
TARGET_MAP = {
    "banjir": "banjir_{j}",
    "rasio": "rasio_penuh_{j}",
    "peak": "peak_flooding_rate_m3s_{j}",
    "durasi": "durasi_banjir_mnt_{j}",
    "volume": "vol_banjir_m3_{j}",
}

FEATURE_COLUMNS = [
    "junction_index", "junction_position_norm", "n_junctions",
    "channel_width_m", "channel_height_m", "shape_trapezoidal",
    "talud_kiri", "talud_kanan", "manning_n",
    "cross_section_area_m2", "wetted_perimeter_m", "hydraulic_radius_m", "q_full_local_m3s",
    "conduit_slope", "conduit_length_m", "local_slope_percent",
    "local_area_ha", "local_impervious_percent", "local_flow_length_m", "local_effective_area_ha",
    "upstream_cumulative_area_ha", "upstream_cumulative_effective_area_ha",
    "upstream_weighted_impervious_percent", "upstream_min_q_full_m3s", "upstream_mean_q_full_m3s",
    "downstream_min_q_full_m3s", "downstream_min_slope", "downstream_min_area_m2",
    "network_total_area_ha", "network_effective_area_ha", "local_area_share",
    *RAIN_FEATURES,
]


def _num(row, key, default=None):
    v = row.get(key, default)
    if v is None:
        raise ValueError(f"Fitur wajib {key} tidak tersedia")
    v = float(v)
    if not np.isfinite(v):
        raise ValueError(f"Fitur {key} bukan angka finite")
    return v


def _section(shape: str, width: float, height: float, z1: float, z2: float):
    shape = str(shape).upper()
    if shape in ("RECT_OPEN", "RECT_CLOSED", "RECTANGULAR"):
        area = width * height
        perimeter = width + 2.0 * height
        trapezoidal = 0.0
    elif shape in ("TRAPEZOIDAL", "TRAPEZOID"):
        area = height * (width + 0.5 * (z1 + z2) * height)
        perimeter = width + height * (np.sqrt(1.0 + z1*z1) + np.sqrt(1.0 + z2*z2))
        trapezoidal = 1.0
    else:
        raise ValueError(f"Bentuk XSECTION {shape!r} belum didukung dalam model fitur bersama")
    radius = area / max(perimeter, 1e-12)
    return area, perimeter, radius, trapezoidal


def build_junction_features(row: pd.Series | dict, geometry_by_conduit: dict,
                            manning_by_conduit: dict | None = None, junction_index: int = 1) -> dict:
    """Create location-agnostic feature row for one junction in a 4-junction chain."""
    if junction_index not in (1, 2, 3, 4):
        raise ValueError("Versi multi-site v1 mendukung tepat 4 junction per site (J1-J4).")
    if set(geometry_by_conduit) != {f"C{i}" for i in range(1, 5)}:
        raise ValueError("geometry_by_conduit harus memuat C1-C4")
    manning_by_conduit = manning_by_conduit or {f"C{i}": 0.025 for i in range(1, 5)}

    channel = []
    for i in range(1, 5):
        c = f"C{i}"
        g = geometry_by_conduit[c]
        z1 = float(g.get("talud_kiri", 0.0)); z2 = float(g.get("talud_kanan", 0.0))
        shape = str(g.get("shape", "RECT_OPEN")).upper()
        # Prefer sampled per-conduit geometry in the scenario row; for live inference,
        # fall back to the validated per-conduit profile extracted from the .inp/manual form.
        cw = float(row.get(f"lebar_c{i}_m", g.get("lebar")))
        ch = float(row.get(f"tinggi_c{i}_m", g.get("tinggi")))
        area, perimeter, radius, trap = _section(shape, cw, ch, z1, z2)
        n = float(manning_by_conduit.get(c, 0.025))
        s0 = _num(row, f"s0_c{i}")
        length = _num(row, f"panjang_c{i}")
        qfull = (1.0 / n) * area * (radius ** (2.0/3.0)) * np.sqrt(max(s0, 1e-12))
        channel.append({"area": area, "perimeter": perimeter, "radius": radius, "trap": trap,
                        "z1": z1, "z2": z2, "n": n, "s0": s0, "length": length,
                        "qfull": qfull, "width": cw, "height": ch})

    sub = []
    for i in range(1, 5):
        area = _num(row, f"area_s{i}_ha")
        imp = _num(row, f"imperv_s{i}")
        slope = _num(row, f"slope_s{i}")
        flow_len = float(row.get(f"panjang_aliran_s{i}_m", np.nan))
        if not np.isfinite(flow_len) or flow_len <= 0:
            w = float(row.get(f"width_s{i}_m", np.nan))
            if not np.isfinite(w) or w <= 0:
                raise ValueError(f"Panjang aliran/width S{i} tidak tersedia")
            flow_len = area * 10000.0 / w
        eff = area * (0.20 + 0.70 * imp / 100.0)  # proxy feature only; not a SWMM runoff calculation
        sub.append({"area": area, "imperv": imp, "slope": slope, "flow_len": flow_len, "effective": eff})

    i = junction_index - 1
    up = sub[:i+1]
    up_ch = channel[:i+1]
    down_ch = channel[i:]
    total_area = float(sum(s["area"] for s in sub))
    network_eff = float(sum(s["effective"] for s in sub))
    cum_area = float(sum(s["area"] for s in up))
    cum_eff = float(sum(s["effective"] for s in up))
    weighted_imp = 100.0 * sum(s["area"] * s["imperv"] for s in up) / max(cum_area, 1e-12)
    rain = {k: _num(row, k) for k in RAIN_FEATURES}
    feats = {
        "junction_index": float(junction_index),
        "junction_position_norm": float((junction_index - 1) / 3.0),
        "n_junctions": 4.0,
        "channel_width_m": channel[i]["width"],
        "channel_height_m": channel[i]["height"],
        "shape_trapezoidal": channel[i]["trap"],
        "talud_kiri": channel[i]["z1"], "talud_kanan": channel[i]["z2"],
        "manning_n": channel[i]["n"],
        "cross_section_area_m2": channel[i]["area"],
        "wetted_perimeter_m": channel[i]["perimeter"],
        "hydraulic_radius_m": channel[i]["radius"],
        "q_full_local_m3s": channel[i]["qfull"],
        "conduit_slope": channel[i]["s0"],
        "conduit_length_m": channel[i]["length"],
        "local_slope_percent": sub[i]["slope"],
        "local_area_ha": sub[i]["area"],
        "local_impervious_percent": sub[i]["imperv"],
        "local_flow_length_m": sub[i]["flow_len"],
        "local_effective_area_ha": sub[i]["effective"],
        "upstream_cumulative_area_ha": cum_area,
        "upstream_cumulative_effective_area_ha": cum_eff,
        "upstream_weighted_impervious_percent": weighted_imp,
        "upstream_min_q_full_m3s": float(min(x["qfull"] for x in up_ch)),
        "upstream_mean_q_full_m3s": float(np.mean([x["qfull"] for x in up_ch])),
        "downstream_min_q_full_m3s": float(min(x["qfull"] for x in down_ch)),
        "downstream_min_slope": float(min(x["s0"] for x in down_ch)),
        "downstream_min_area_m2": float(min(x["area"] for x in down_ch)),
        "network_total_area_ha": total_area,
        "network_effective_area_ha": network_eff,
        "local_area_share": float(sub[i]["area"] / max(total_area, 1e-12)),
        **rain,
    }
    arr = np.asarray(list(feats.values()), dtype=float)
    if not np.isfinite(arr).all():
        raise ValueError("Feature engineering menghasilkan NaN/Inf")
    return feats


def wide_to_long(df_wide: pd.DataFrame, metadata: dict, site_id: str) -> pd.DataFrame:
    """Convert one-site wide scenario table to one row per scenario × junction."""
    geom = metadata.get("geometry_by_conduit", {})
    manning = metadata.get("manning_by_conduit", {f"C{i}": 0.025 for i in range(1, 5)})
    site_geo = metadata.get("geographic_coordinates") or {}
    junction_geo = metadata.get("junction_coordinates") or {}
    records = []
    for _, row in df_wide.iterrows():
        if not str(row.get("status_simulasi", "")).startswith(("OK_SWMM", "OK_DRYRUN_APPROX")):
            continue
        group = f"{site_id}::{row['scenario_id']}"
        for idx, junction_id in enumerate(JUNCTIONS, start=1):
            feat = build_junction_features(row, geom, manning, idx)
            target = {
                "banjir": int(row[f"banjir_{junction_id}"]),
                "rasio_penuh": float(row[f"rasio_penuh_{junction_id}"]),
                "peak_flooding_rate_m3s": float(row[f"peak_flooding_rate_m3s_{junction_id}"]),
                "durasi_banjir_mnt": float(row[f"durasi_banjir_mnt_{junction_id}"]),
                "vol_banjir_m3": float(row[f"vol_banjir_m3_{junction_id}"]),
            }
            jgeo = junction_geo.get(junction_id) or {}
            lat = jgeo.get("latitude", site_geo.get("latitude"))
            lon = jgeo.get("longitude", site_geo.get("longitude"))
            records.append({
                "site_id": str(site_id), "scenario_id": str(row["scenario_id"]),
                "scenario_group": group, "junction_id": junction_id, "junction_index": idx,
                "site_latitude": lat, "site_longitude": lon,
                "junction_latitude": lat, "junction_longitude": lon,
                "template_sha256": str(metadata.get("template_sha256", "")),
                "routing": str(metadata.get("routing", "DYNWAVE")),
                "simulation_status": str(row.get("status_simulasi", "")),
                **feat, **target,
            })
    out = pd.DataFrame(records)
    if out.empty:
        raise ValueError(f"Tidak ada baris long yang valid untuk site {site_id}")
    return out


def build_new_site_features(site_profile: dict, rain_features: dict, junction_index: int = 1) -> pd.DataFrame:
    """Build feature row for a newly registered site using same feature definition as training.
    site_profile must include wide generator-style static values and geometry_by_conduit/manning_by_conduit.
    Coordinates are accepted as metadata but not used as model predictors.
    """
    row = dict(site_profile)
    row.update(rain_features)
    feats = build_junction_features(row, site_profile["geometry_by_conduit"],
                                    site_profile.get("manning_by_conduit"), junction_index)
    return pd.DataFrame([feats], columns=FEATURE_COLUMNS)



def verify_manual_profile_fingerprint(profile: dict) -> bool:
    """Verify manual form values have not changed after profile fingerprint creation."""
    try:
        sid=str(profile["site_id"])
        params={
            "geometry_by_conduit":profile["geometry_by_conduit"],
            "manning_by_conduit":profile["manning_by_conduit"],
            "conduits":{f"C{i}":{"s0":profile[f"s0_c{i}"],"length_m":profile[f"panjang_c{i}"]} for i in range(1,5)},
            "subcatchments":{f"S{i}":{"area_ha":profile[f"area_s{i}_ha"],
                "impervious_percent":profile[f"imperv_s{i}"],"slope_percent":profile[f"slope_s{i}"],
                "flow_length_m":profile[f"panjang_aliran_s{i}_m"]} for i in range(1,5)},
            "jenis_material":profile.get("jenis_material",1),
        }
        geo=profile.get("geographic_coordinates") or {}
        rebuilt=profile_from_parameters(sid,params,latitude=geo.get("latitude"),longitude=geo.get("longitude"),
                                        junction_coordinates=profile.get("junction_coordinates") or {})
        return str(profile.get("profile_sha256","")) == rebuilt["profile_sha256"]
    except Exception:
        return False

def parse_swmm_sections(path: str) -> dict:
    sections = {}; current = None
    with open(path, "r", encoding="utf-8", errors="replace") as f:
        for raw in f:
            line = raw.strip()
            if line.startswith("[") and line.endswith("]"):
                current = line[1:-1].upper(); sections.setdefault(current, [])
            elif current and line and not line.startswith(";"):
                sections[current].append(line.split())
    return sections



TOPOLOGY_SIGNATURE = "S1>J1;J1>C1>J2;S2>J2;J2>C2>J3;S3>J3;J3>C3>J4;S4>J4;J4>C4>OUT1"


def profile_from_parameters(site_id: str, parameters: dict, latitude=None, longitude=None,
                             junction_coordinates: dict | None = None) -> dict:
    """Build a validated inference profile from static values entered by a user.

    This enables a new compatible monitoring site to be added without running SWMM
    or retraining the model. The supported topology is deliberately fixed to four
    junctions and the S1->J1 / J1->J2->J3->J4->OUT1 chain.

    Required input schema:
      parameters = {
        "geometry_by_conduit": {"C1": {"shape", "lebar", "tinggi", "talud_kiri", "talud_kanan"}, ...},
        "manning_by_conduit": {"C1": 0.025, ...},
        "conduits": {"C1": {"s0", "length_m"}, ...},
        "subcatchments": {"S1": {"area_ha", "impervious_percent", "slope_percent",
                                   "flow_length_m"}, ...}
      }

    Coordinates are optional metadata, never model predictors. `profile_sha256`
    fingerprints the entered values; it is not the hash of an EPA-SWMM .inp file.
    """
    import hashlib, json

    if not isinstance(parameters, dict):
        raise TypeError("parameters harus berupa dictionary")
    geom = parameters.get("geometry_by_conduit") or {}
    manning = parameters.get("manning_by_conduit") or {}
    conduits = parameters.get("conduits") or {}
    subs = parameters.get("subcatchments") or {}
    required_ids = {f"C{i}" for i in range(1, 5)}
    required_subs = {f"S{i}" for i in range(1, 5)}
    if set(geom) != required_ids or set(manning) != required_ids or set(conduits) != required_ids:
        raise ValueError("Profil harus memuat geometri, Manning, dan parameter C1-C4")
    if set(subs) != required_subs:
        raise ValueError("Profil harus memuat subcatchment S1-S4")

    def finite(name, value, minimum=None, maximum=None, allow_zero=True):
        try: v = float(value)
        except Exception as exc: raise ValueError(f"{name} harus numerik") from exc
        if not np.isfinite(v): raise ValueError(f"{name} harus finite")
        if minimum is not None and (v < minimum if allow_zero else v <= minimum):
            op = ">=" if allow_zero else ">"
            raise ValueError(f"{name} harus {op} {minimum}")
        if maximum is not None and v > maximum: raise ValueError(f"{name} harus <= {maximum}")
        return v

    widths, heights = [], []
    clean_geom, clean_manning, clean_conduits, clean_subs = {}, {}, {}, {}
    profile = {"site_id": str(site_id), "routing": "DYNWAVE", "flow_units": "CMS",
               "topology_signature": TOPOLOGY_SIGNATURE,
               "geographic_coordinates": {"latitude": latitude, "longitude": longitude},
               "junction_coordinates": junction_coordinates or {},
               "profile_source": "manual_parameters"}

    def validate_coord(name, value, lo, hi):
        if value is None: return None
        return finite(name, value, lo, hi)
    profile["geographic_coordinates"] = {
        "latitude": validate_coord("latitude", latitude, -90, 90),
        "longitude": validate_coord("longitude", longitude, -180, 180),
    }
    clean_jcoords = {}
    for jid in JUNCTIONS:
        xy = (junction_coordinates or {}).get(jid, {})
        clean_jcoords[jid] = {
            "latitude": validate_coord(f"{jid}.latitude", xy.get("latitude"), -90, 90),
            "longitude": validate_coord(f"{jid}.longitude", xy.get("longitude"), -180, 180),
        }
    profile["junction_coordinates"] = clean_jcoords

    for i in range(1, 5):
        cid, sid = f"C{i}", f"S{i}"
        g = geom[cid]
        shape = str(g.get("shape", "")).upper()
        if shape not in ("RECT_OPEN", "TRAPEZOIDAL"):
            raise ValueError(f"Bentuk {cid} harus RECT_OPEN atau TRAPEZOIDAL")
        clean_geom[cid] = {
            "shape": shape,
            "lebar": finite(f"{cid}.lebar", g.get("lebar"), 0, allow_zero=False),
            "tinggi": finite(f"{cid}.tinggi", g.get("tinggi"), 0, allow_zero=False),
            "talud_kiri": finite(f"{cid}.talud_kiri", g.get("talud_kiri", 0), 0),
            "talud_kanan": finite(f"{cid}.talud_kanan", g.get("talud_kanan", 0), 0),
        }
        widths.append(clean_geom[cid]["lebar"]); heights.append(clean_geom[cid]["tinggi"])
        clean_manning[cid] = finite(f"{cid}.manning_n", manning[cid], 0, allow_zero=False)
        clean_conduits[cid] = {
            "s0": finite(f"{cid}.s0", conduits[cid].get("s0"), 0, allow_zero=False),
            "length_m": finite(f"{cid}.length_m", conduits[cid].get("length_m"), 0, allow_zero=False),
        }
        sub = subs[sid]
        area = finite(f"{sid}.area_ha", sub.get("area_ha"), 0, allow_zero=False)
        imperv = finite(f"{sid}.impervious_percent", sub.get("impervious_percent"), 0, 100)
        slope = finite(f"{sid}.slope_percent", sub.get("slope_percent"), 0, allow_zero=False)
        flow_len = finite(f"{sid}.flow_length_m", sub.get("flow_length_m"), 0, allow_zero=False)
        clean_subs[sid] = {"area_ha": area, "impervious_percent": imperv,
                           "slope_percent": slope, "flow_length_m": flow_len}
        profile[f"area_s{i}_ha"] = area
        profile[f"imperv_s{i}"] = imperv
        profile[f"slope_s{i}"] = slope
        profile[f"panjang_aliran_s{i}_m"] = flow_len
        profile[f"width_s{i}_m"] = area * 10000.0 / flow_len
        profile[f"s0_c{i}"] = clean_conduits[cid]["s0"]
        profile[f"panjang_c{i}"] = clean_conduits[cid]["length_m"]

    # Per-conduit width/height may differ; keep legacy scalar aliases as C1 only.
    profile["lebar_saluran"] = widths[0]
    profile["tinggi_saluran"] = heights[0]
    for i in range(1,5):
        profile[f"lebar_c{i}_m"] = clean_geom[f"C{i}"]["lebar"]
        profile[f"tinggi_c{i}_m"] = clean_geom[f"C{i}"]["tinggi"]
    profile["jenis_material"] = int(parameters.get("jenis_material", 1))
    profile["bentuk_saluran"] = 1 if clean_geom["C1"]["shape"] == "TRAPEZOIDAL" else 0
    profile["geometry_by_conduit"] = clean_geom
    profile["manning_by_conduit"] = clean_manning
    profile["conduits"] = clean_conduits
    profile["subcatchments"] = clean_subs

    canonical = {
        "site_id": profile["site_id"], "geometry_by_conduit": clean_geom,
        "manning_by_conduit": clean_manning, "conduits": clean_conduits,
        "subcatchments": clean_subs, "routing": "DYNWAVE", "flow_units": "CMS",
        "topology_signature": TOPOLOGY_SIGNATURE,
    }
    blob = json.dumps(canonical, sort_keys=True, separators=(",", ":"), allow_nan=False).encode("utf-8")
    profile["profile_sha256"] = hashlib.sha256(blob).hexdigest()
    return profile

def profile_from_inp(path: str, site_id: str = "NEW_SITE", latitude=None, longitude=None,
                     junction_coordinates: dict | None = None) -> dict:
    """Extract and validate a supported 4-junction site profile from a .inp template.
    The parser deliberately rejects unsupported topology/units rather than guessing.
    """
    import hashlib
    sec = parse_swmm_sections(path)
    def as_map(section): return {r[0].upper(): r for r in sec.get(section, [])}
    options = {r[0].upper(): r[1].upper() for r in sec.get("OPTIONS", []) if len(r) >= 2}
    if options.get("FLOW_ROUTING") != "DYNWAVE" or options.get("FLOW_UNITS") != "CMS":
        raise ValueError("Template site baru harus memakai FLOW_ROUTING=DYNWAVE dan FLOW_UNITS=CMS")
    if options.get("ALLOW_PONDING") != "YES":
        raise ValueError("Template site baru harus memakai ALLOW_PONDING=YES")
    junc, outfall = as_map("JUNCTIONS"), as_map("OUTFALLS")
    subs, conduits, xsecs = as_map("SUBCATCHMENTS"), as_map("CONDUITS"), as_map("XSECTIONS")
    if set(junc) != set(JUNCTIONS) or set(subs) != {f"S{i}" for i in range(1,5)}:
        raise ValueError("Template site baru harus memiliki J1-J4 dan S1-S4")
    if set(conduits) != {f"C{i}" for i in range(1,5)} or set(xsecs) != {f"C{i}" for i in range(1,5)}:
        raise ValueError("Template site baru harus memiliki C1-C4 dan XSECTION C1-C4")
    if set(outfall) != {"OUT1"} or outfall["OUT1"][2].upper() != "FREE":
        raise ValueError("Template site baru harus mempunyai OUT1 bertipe FREE")
    for i in range(1,5):
        s = subs[f"S{i}"]
        if s[2].upper() != f"J{i}":
            raise ValueError(f"Topologi S{i}->J{i} tidak sesuai")
        c = conduits[f"C{i}"]
        expected = (f"J{i}", f"J{i+1}") if i < 4 else ("J4", "OUT1")
        if (c[1].upper(), c[2].upper()) != expected:
            raise ValueError(f"Topologi conduit C{i} tidak sesuai: {c[1]}->{c[2]}")
    geom = {}; manning = {}; profile = {
        "tinggi_saluran": float(xsecs["C1"][2]), "lebar_saluran": float(xsecs["C1"][3]),
        "jenis_material": 1, "bentuk_saluran": 1 if xsecs["C1"][1].upper()=="TRAPEZOIDAL" else 0,
        "site_id": str(site_id), "template_path": str(path), "profile_source": "inp_template",
        "template_sha256": hashlib.sha256(open(path,"rb").read()).hexdigest(),
        "topology_signature": "S1>J1;J1>C1>J2;S2>J2;J2>C2>J3;S3>J3;J3>C3>J4;S4>J4;J4>C4>OUT1",
        "routing": options.get("FLOW_ROUTING"), "flow_units": options.get("FLOW_UNITS"),
        "allow_ponding": options.get("ALLOW_PONDING"),
        "geographic_coordinates": {"latitude": latitude, "longitude": longitude},
        "junction_coordinates": junction_coordinates or {},
    }
    profile["profile_sha256"] = profile["template_sha256"]
    elevations = {k: float(v[1]) for k,v in junc.items()}; out_elev=float(outfall["OUT1"][1])
    for i in range(1,5):
        c=f"C{i}"; x=xsecs[c]; con=conduits[c]
        shape=x[1].upper()
        if shape not in ("RECT_OPEN","TRAPEZOIDAL"):
            raise ValueError(f"XSECTION {c} belum didukung: {shape}")
        g={"shape":shape,"tinggi":float(x[2]),"lebar":float(x[3]),
           "talud_kiri":float(x[4]),"talud_kanan":float(x[5]),"raw":x.copy()}
        geom[c]=g; manning[c]=float(con[4])
        profile[f"lebar_c{i}_m"] = g["lebar"]
        profile[f"tinggi_c{i}_m"] = g["tinggi"]
        if manning[c] <= 0:
            raise ValueError(f"Manning {c} harus positif")
        src,dst=con[1].upper(),con[2].upper()
        elev_dn=elevations[dst] if dst in elevations else out_elev
        profile[f"panjang_c{i}"]=float(con[3])
        profile[f"s0_c{i}"]=(elevations[src]-elev_dn)/float(con[3])
        if profile[f"s0_c{i}"] <= 0: raise ValueError(f"S0 C{i} tidak positif")
        sub=subs[f"S{i}"]
        profile[f"area_s{i}_ha"]=float(sub[3]); profile[f"imperv_s{i}"]=float(sub[4])
        profile[f"width_s{i}_m"]=float(sub[5]); profile[f"slope_s{i}"]=float(sub[6])
        profile[f"panjang_aliran_s{i}_m"]=profile[f"area_s{i}_ha"]*10000.0/profile[f"width_s{i}_m"]
    profile["geometry_by_conduit"]=geom
    profile["manning_by_conduit"]=manning
    profile["elev_outfall"]=out_elev
    return profile


def rainfall_features_from_hourly(mm_per_hour, max_horizon_hours: int = 24):
    """Extract the wettest contiguous hourly event; one dry hour separates events.
    Input is hourly precipitation in mm/hour. Returns (feature_dict, status).
    """
    arr = np.asarray(mm_per_hour, dtype=float)
    if arr.ndim != 1 or arr.size == 0:
        raise ValueError("Deret hujan hourly harus berupa list 1D yang tidak kosong")
    if not np.isfinite(arr).all():
        raise ValueError("Deret hujan mengandung NaN/Inf; jangan ubah diam-diam menjadi nol")
    if (arr < 0).any():
        raise ValueError("Deret hujan mengandung nilai negatif")
    arr = arr[:max_horizon_hours]
    if not (arr > 0.1).any():
        return ({"durasi_hujan_jam": 0.0, "hujan_puncak_60m_mm_jam": 0.0,
                 "total_hujan_mm": 0.0, "posisi_puncak_hujan_norm": 0.0,
                 "koef_var_intensitas_hujan": 0.0}, "NO_RAIN")
    wet = np.flatnonzero(arr > 0.1)
    groups = np.split(wet, np.flatnonzero(np.diff(wet) > 1) + 1)
    candidates=[]
    for g in groups:
        start,end=int(g[0]),int(g[-1])+1
        if end-start > 6:
            sums=np.convolve(arr[start:end],np.ones(6),mode="valid")
            st=start+int(np.argmax(sums)); end=st+6; start=st
        seg=arr[start:end]
        candidates.append((float(seg.sum()),start,seg))
    total,start,seg=max(candidates,key=lambda z:z[0])
    dur=len(seg); idx=int(np.argmax(seg)); mu=float(seg.mean())
    features={"durasi_hujan_jam":float(dur), "hujan_puncak_60m_mm_jam":float(seg.max()),
              "total_hujan_mm":float(total), "posisi_puncak_hujan_norm":float(idx/(dur-1)) if dur>1 else 0.0,
              "koef_var_intensitas_hujan":float(seg.std(ddof=0)/mu) if mu>0 else 0.0}
    return features,"RAIN_EVENT"


class PriorClassifier:
    """Pickle-safe constant-prior classifier for sites/nodes with insufficient class variation."""
    def __init__(self, prior: float = 0.0):
        self.prior = float(np.clip(prior, 0.0, 1.0))
    def fit(self, X, y):
        y = np.asarray(y, dtype=int)
        self.prior = float(y.mean()) if y.size else self.prior
        return self
    def predict_proba(self, X):
        p = np.full(len(X), self.prior, dtype=float)
        return np.column_stack([1.0-p, p])
    def predict(self, X):
        return (self.predict_proba(X)[:,1] >= 0.5).astype(int)


class PriorRegressor:
    """Pickle-safe constant median regressor."""
    def __init__(self, value: float = 0.0): self.value = float(value)
    def fit(self, X, y):
        y = np.asarray(y, dtype=float)
        self.value = float(np.median(y)) if y.size else self.value
        return self
    def predict(self, X): return np.full(len(X), self.value, dtype=float)


class ProbabilityCalibrator:
    """Platt calibration on OOF probabilities; identity fallback for small/constant samples."""
    def __init__(self):
        self.model = None
        self.identity = True
    def fit(self, probabilities, y, min_each_class=10):
        from sklearn.linear_model import LogisticRegression
        p = np.asarray(probabilities, dtype=float).reshape(-1)
        y = np.asarray(y, dtype=int).reshape(-1)
        good = np.isfinite(p) & np.isfinite(y)
        p, y = p[good], y[good]
        if len(p) < 2*min_each_class or len(np.unique(y)) < 2 or len(np.unique(np.round(p,8))) < 2:
            self.model = None; self.identity = True; return self
        eps=1e-6
        z=np.log(np.clip(p,eps,1-eps)/(1-np.clip(p,eps,1-eps))).reshape(-1,1)
        self.model=LogisticRegression(solver="lbfgs",random_state=42).fit(z,y)
        self.identity=False
        return self
    def predict(self, probabilities):
        p=np.asarray(probabilities,dtype=float).reshape(-1)
        if self.identity or self.model is None: return np.clip(p,0,1)
        eps=1e-6
        z=np.log(np.clip(p,eps,1-eps)/(1-np.clip(p,eps,1-eps))).reshape(-1,1)
        return self.model.predict_proba(z)[:,1]


def verify_site_profile_integrity(profile: dict) -> bool:
    """Verify a profile created by the approved .inp parser or manual parameter builder."""
    source=profile.get("profile_source")
    if source == "manual_parameters":
        return verify_manual_profile_fingerprint(profile)
    if source != "inp_template":
        return False
    try:
        import hashlib
        from pathlib import Path
        path=Path(profile.get("template_path", ""))
        if not path.is_file(): return False
        digest=hashlib.sha256(path.read_bytes()).hexdigest()
        if digest != profile.get("template_sha256") or digest != profile.get("profile_sha256"):
            return False
        geo=profile.get("geographic_coordinates") or {}
        rebuilt=profile_from_inp(str(path),site_id=str(profile.get("site_id","NEW_SITE")),
            latitude=geo.get("latitude"),longitude=geo.get("longitude"),
            junction_coordinates=profile.get("junction_coordinates") or {})
        keys=[]
        for i in range(1,5):
            keys += [f"lebar_c{i}_m",f"tinggi_c{i}_m",f"s0_c{i}",f"panjang_c{i}",f"area_s{i}_ha",f"imperv_s{i}",
                     f"slope_s{i}",f"width_s{i}_m",f"panjang_aliran_s{i}_m"]
        if any(not np.isclose(float(profile[k]),float(rebuilt[k]),rtol=1e-10,atol=1e-12) for k in keys):
            return False
        for cid in (f"C{i}" for i in range(1,5)):
            ga,gb=profile["geometry_by_conduit"][cid],rebuilt["geometry_by_conduit"][cid]
            for k in ("shape","lebar","tinggi","talud_kiri","talud_kanan"):
                if k == "shape":
                    if str(ga.get(k)).upper()!=str(gb.get(k)).upper(): return False
                elif not np.isclose(float(ga[k]),float(gb[k]),rtol=1e-10,atol=1e-12):
                    return False
            if not np.isclose(float(profile["manning_by_conduit"][cid]),float(rebuilt["manning_by_conduit"][cid]),rtol=1e-10,atol=1e-12):
                return False
        return True
    except Exception:
        return False
