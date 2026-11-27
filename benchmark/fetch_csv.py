"""Fetch only two CSVs and the original README from the published ZIP (about 335 kB)."""
import argparse
import io
import re
import struct
import subprocess
from pathlib import Path
import zlib
from concurrent.futures import ThreadPoolExecutor

URL = 'https://zenodo.org/records/12759617/files/WPCB_Database.zip'
SIZE = 471679306
FILES = {'PCB_Granulometric_Data.csv', 'Smartphone_Granulometric_Data.csv', 'ReadMe.txt'}


def fetch_range(start, end):
    # A bound and unique query keep an intermediary from returning a whole or
    # differently ranged cached representation.
    result = subprocess.check_output([
        'curl', '-fsS', '--max-time', '30', '--max-filesize', str(end-start+1),
        '--range', f'{start}-{end}', '--include', f'{URL}?part={start}-{end}',
    ])
    payload = io.BytesIO(result)
    while True:
        status = payload.readline()
        headers = {}
        for line in iter(payload.readline, b''):
            if not line.strip():
                break
            key, sep, value = line.partition(b':')
            if sep:
                headers[key.strip().lower()] = value.strip()
        if b' 206 ' in status:
            break
        if not status.startswith(b'HTTP/') or payload.tell() == len(result):
            raise RuntimeError(f'expected HTTP 206, got {status!r}')
    wanted = f'bytes {start}-{end}/{SIZE}'.encode()
    data = payload.read()
    if headers.get(b'content-range') != wanted or len(data) != end-start+1:
        raise RuntimeError(f'partial content does not match {wanted!r}')
    return data


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('output', type=Path, nargs='?', default=Path(__file__).parent/'source')
    args = parser.parse_args()
    tail_start = SIZE - 1_200_000
    tail = fetch_range(tail_start, SIZE-1)
    eocd = tail.rfind(b'PK\x05\x06')
    if eocd < 0:
        raise RuntimeError('missing ZIP end of central directory')
    _, disk, cddisk, _, n, cdsize, cdoff, _ = struct.unpack_from('<4s4H2IH', tail, eocd)
    if disk or cddisk:
        raise RuntimeError('unsupported multipart ZIP')
    i = cdoff-tail_start
    if i < 0 or i+cdsize != eocd:
        raise RuntimeError('ZIP central directory outside payload')
    wanted = {}
    for _ in range(n):
        h = struct.unpack_from('<4s6H3I5H2I', tail, i)
        if h[0] != b'PK\x01\x02':
            raise RuntimeError(f'invalid ZIP central entry at local offset {i}')
        lens = h[10:13]
        name = Path(tail[i+46:i+46+lens[0]].decode()).name
        if name in FILES:
            wanted[name] = (h[-1], h[8], h[9], h[7], h[4], lens[0])
        i += 46 + sum(lens)
    if set(wanted) != FILES:
        raise RuntimeError('archive file list changed')

    def save(row):
        name, (off, size, raw_size, crc, method, filename_len) = row
        data = fetch_range(off, off+size+filename_len+512)
        h = struct.unpack_from('<4s5H3I2H', data)
        assert h[0] == b'PK\x03\x04'
        start = 30 + h[-2] + h[-1]
        block = data[start:start+size]
        if method not in (0, 8):
            raise RuntimeError(f'unsupported compression method {method}')
        raw = zlib.decompress(block, -15) if method == 8 else block
        if len(raw) != raw_size or zlib.crc32(raw) != crc:
            raise RuntimeError(f'CRC or length check failed for {name}')
        (args.output/name).write_bytes(raw)
        print(f'{name}: {len(raw)} bytes')

    args.output.mkdir(parents=True, exist_ok=True)
    with ThreadPoolExecutor(3) as pool:
        list(pool.map(save, wanted.items()))

if __name__ == '__main__':
    main()
