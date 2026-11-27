# Reproduce the replay

The [public WPCB archive](https://zenodo.org/records/12759617) is about 472 MB. Download it from Zenodo and save it as `WPCB_Database.zip` outside this source tree.

From this directory:

```sh
python -m pip install -r requirements.txt
python prepare.py --archive /path/to/WPCB_Database.zip --no-photos --output reproduced --pieces-per-lot 96 --selection-seed 20261122
```

This retrains both directions using RGB statistics and calibrated 2D geometry from the original archive. Compare the `inspection["0.2"]` results per lot to the included output. The only role of `--no-photos` is to omit photos from the sampled export; the RGB features still come from the archive. Model features do not include measured mass, density, thickness or sieve bin. The weights are used as training targets for the mass estimates and used only after ranking to evaluate target mass left. Minor variation across dependency versions should be reported, not taken as new evidence.

## Reproduce the experimental four-head result

The command above rebuilds the earlier likelihood × area comparison. To
independently reproduce the **experimental** figures displayed as 43.00 g
versus 27.78 g, use a separate command:

```sh
OPENBLAS_NUM_THREADS=2 OMP_NUM_THREADS=2 python replay_four_heads.py \
  --archive /path/to/WPCB_Database.zip --output reproduced-four-heads.json
```

Use the pinned package versions in `requirements.txt`. The replay validates
the publisher's archive checksum by default, reads the two measurement CSVs,
recomputes photo features from all 5,302 raw images, and fits each direction
using only the opposite lot. No raw archive, CSVs, caches or participant inputs
are included in this repository. Model inputs are the photograph and calibrated
2D geometry, not the evaluation weights or labels. The final Decimal arithmetic
compares both shortlist hashes, 440 and 620 fixed slots, and the nominal,
one-miss and two-miss backfill residuals against
`audit-frozen-mass-results.json`. It fails instead of silently accepting a
different ranking. The archive contains the same two lots used during iteration;
reproduction is not an independent validation.

For a local teaching or storage-constrained setup, the optional
`--sparse-archive` accepts the read-only byte-range copy produced by
`fetch_rgb_ranges.py`; it verifies the CRC of each required ZIP member,
the exact expected source CSV hashes and ranking outputs, rather than the
whole original ZIP checksum. Prefer the complete publisher archive above.

## Audit the 51 demo photos

With the same published archive and pinned Pillow version:

```sh
python audit_embedded_photo_lineage.py .. /path/to/WPCB_Database.zip > embedded-photo-check.json
```

Each guided photo is re-encoded and compared byte-for-byte to the released
JPEG. This also checks the opening and practice classifications, 45 visitor
rows against the original visual labels/mass/area, photo width where shown,
and the compiled HTML's two embedded photo payloads. It checks the two
source CSV checksums first. The photos are publicly sourced; there is no
private example tray data or new visual inspection in this audit.

To also reproduce **What if a missed piece still uses its slot?**, add
`--paid-attempt-stress` and choose a fresh output path. The verified
rankings and original two archive lots do not change. The optional check
holds both attempt lists fixed, charges failed slots, and exhausts effective
sets of up to one or two physically identical target IDs unidentifiable by
either method. This differs from the existing missed-pick example, which
fills the open slots with the next-ranked pieces. Exact integer mass arithmetic and rational comparisons determine
each minimum; once printed, these are worst-case sensitivities, not rates,
matched elapsed time, nor measured diversion.
