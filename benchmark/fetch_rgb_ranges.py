"""Assemble a sparse ZIP from public byte ranges for the records used by SecondPass.

Only packed RawPictures and the corresponding CSVs are downloaded, straight into their
original offsets. Standard ZipFile checks the CRC of each image/CSV when prepare loads it.
This is meant to avoid downloading 180 MB of unused alternate cropped assets; it does not
modify the published archive or claim the sparse file has the original whole-file hash.
"""
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import os
import re
import subprocess
import tempfile
import sys
from fetch_csv import URL, SIZE, fetch_range

# Public archive layout pinned by record/version. Include the exact central directory
# and both CSVs along with all raw photographs used for RGB training.
INTERVALS = [(58_163_151, 78_000_000), (78_000_001, 98_000_000),
             (98_000_001, 118_000_000), (118_000_001, 138_000_000),
             (138_000_001, 157_360_000), (277_174_369, 300_000_000),
             (300_000_001, 323_000_000), (323_000_001, 346_000_000),
             (346_000_001, 369_000_000), (369_000_001, 392_000_000),
             (392_000_001, 415_000_000), (415_000_001, 438_000_000),
             (438_000_001, 461_000_000), (461_000_001, SIZE - 1)]


def main():
    out = Path(sys.argv[1])
    with tempfile.TemporaryDirectory(prefix='secondpass-ranges-') as work:
        fd = os.open(out, os.O_CREAT | os.O_RDWR | os.O_TRUNC, 0o644)
        try:
            os.ftruncate(fd, SIZE)

            def save(bounds):
                a, b = bounds
                name = Path(work)/f'{a}.bin'
                headers = Path(work)/f'{a}.headers'
                subprocess.run([
                    'curl', '-fsS', '--max-time', '120', '--max-filesize', str(b-a+1),
                    '--range', f'{a}-{b}', '-D', str(headers), '-o', str(name), f'{URL}?part={a}-{b}',
                ], check=True)
                wanted = f'content-range: bytes {a}-{b}/{SIZE}'
                if wanted not in headers.read_text().lower().splitlines() or name.stat().st_size != b-a+1:
                    raise RuntimeError(f'bad partial content {a}-{b}')
                with name.open('rb') as f:
                    offset = a
                    for block in iter(lambda: f.read(4 << 20), b''):
                        if os.pwrite(fd, block, offset)!=len(block):
                            raise RuntimeError(f'partial write at {offset}')
                        offset += len(block)
                print(f'saved {a}-{b}',flush=True)

            with ThreadPoolExecutor(7) as pool:
                list(pool.map(save, INTERVALS))
        finally:
            os.close(fd)


if __name__ == '__main__':
    main()
