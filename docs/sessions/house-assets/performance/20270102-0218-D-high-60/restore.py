"""從本次 Git 紀錄還原缺少的檔案。解壓到記憶體驗證後才寫入，不覆蓋檔案。"""
import gzip
import hashlib
import tarfile

from diagnose import ROOT, SOURCE, verify_sources


def restore():
    catalog = SOURCE / 'SHA256SUMS.txt'
    if hashlib.sha256(catalog.read_bytes()).hexdigest() != 'c0db15e17dab9ed19cd69abfb4f337aba371b4c4805f0a41bd11076060aea244':
        raise ValueError('原始清冊與量測時不同，停止還原。')
    expected = {}
    for line in catalog.read_text(encoding='utf-8').splitlines():
        digest, name = line.split('  ', 1)
        expected[name] = digest

    with gzip.open(ROOT / '逐秒紀錄.csv.gz', 'rb') as f:
        unpacked = {'逐秒紀錄.csv': f.read(1_000_000)}
    with tarfile.open(ROOT / '原始量測.tar.xz', 'r:xz') as archive:
        for item in archive:
            if not item.isfile() or item.name not in expected or item.name in unpacked or item.size > 3_000_000:
                raise ValueError(f'封存項目異常，請核對 {item.name}')
            unpacked[item.name] = archive.extractfile(item).read()

    missing = {}
    for name, digest in expected.items():
        target = SOURCE / name
        if target.resolve() != target:
            raise ValueError(f'目的路徑包含連結，停止還原 {name}')
        if name in unpacked and hashlib.sha256(unpacked[name]).hexdigest() != digest:
            raise ValueError(f'壓縮內容校驗失敗 {name}')
        if target.exists():
            if hashlib.sha256(target.read_bytes()).hexdigest() != digest:
                raise ValueError(f'保留已變更的檔案，停止還原 {name}')
        elif name in unpacked:
            missing[target] = unpacked[name]
        else:
            raise FileNotFoundError(target)

    for path, data in missing.items():
        path.parent.mkdir(parents=True, exist_ok=True)
        with path.open('xb') as f:
            f.write(data)
    verify_sources()
    print(f'補回 {len(missing)} 個檔案。原始紀錄 {len(expected)} 個檔案全部通過 SHA-256 校驗。')


if __name__ == '__main__':
    restore()
