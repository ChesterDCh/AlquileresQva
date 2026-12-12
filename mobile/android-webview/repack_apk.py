"""Reempaqueta el APK WebView de AlquileresQva sin Gradle.

- Parchea la URL de la API dentro de classes.dex (misma longitud).
- Reemplaza los iconos mipmap por los PNG generados.
- Sustituye assets/site por la nueva compilación web.
- Alinea resources.arsc a 4 bytes como hace zipalign.
- Elimina META-INF para que apksigner firme de nuevo.

Uso:
  python repack_apk.py --source app/build/outputs/apk/debug/AlquileresQva-1.2.apk \
      --output app/build/outputs/apk/debug/AlquileresQva-1.3-unsigned.apk
"""

from __future__ import annotations

import argparse
import hashlib
import re
import struct
import zipfile
import zlib
from pathlib import Path

OLD_URL = b"http://localhost:8088/AlquileresQva/"
NEW_URL = b"http://localhost:4000/AlquileresQva/"
MIPMAP_RE = re.compile(r"^res/mipmap-(mdpi|hdpi|xhdpi|xxhdpi|xxxhdpi)-v4/ic_launcher\.png$")

ROOT = Path(__file__).resolve().parent
RES = ROOT / "app" / "src" / "main" / "res"
SITE = ROOT / "app" / "src" / "main" / "assets" / "site"


def patch_dex(data: bytes) -> bytes:
    if len(OLD_URL) != len(NEW_URL):
        raise SystemExit("Las URLs deben medir lo mismo para parchear el DEX.")
    if OLD_URL not in data:
        raise SystemExit("No se encontró la URL antigua en classes.dex.")
    patched = bytearray(data.replace(OLD_URL, NEW_URL))
    if len(patched) != len(data):
        raise SystemExit("El parche cambió el tamaño del DEX.")
    # Cabecera DEX: checksum (8), firma SHA-1 (12), file_size (32)...
    patched[12:32] = hashlib.sha1(patched[32:]).digest()
    struct.pack_into("<I", patched, 8, zlib.adler32(bytes(patched[12:])) & 0xFFFFFFFF)
    return bytes(patched)


def icon_for(name: str) -> Path | None:
    match = MIPMAP_RE.match(name)
    if not match:
        return None
    return RES / f"mipmap-{match.group(1)}" / "ic_launcher.png"


def site_files() -> dict[str, Path]:
    if not SITE.is_dir():
        return {}
    return {
        "assets/site/" + path.relative_to(SITE).as_posix(): path
        for path in SITE.rglob("*")
        if path.is_file()
    }


def alignment_extra(offset: int, name: str) -> bytes:
    """Campo extra válido que alinea el inicio de los datos a 4 bytes."""
    name_len = len(name.encode("utf-8"))
    needed = (4 - ((offset + 30 + name_len) % 4)) % 4
    if needed == 0:
        return b""
    total = needed + 4  # cabecera TLV (4) + relleno
    return b"\x99\x99" + struct.pack("<H", total - 4) + b"\x00" * (total - 4)


def copy_entry(zout: zipfile.ZipFile, out, info: zipfile.ZipInfo, data: bytes, extra: bytes = b"") -> None:
    zi = zipfile.ZipInfo(info.filename, date_time=info.date_time)
    zi.compress_type = info.compress_type if info.compress_type in (zipfile.ZIP_STORED, zipfile.ZIP_DEFLATED) else zipfile.ZIP_DEFLATED
    zi.external_attr = info.external_attr
    zi.create_system = info.create_system
    zi.extra = extra
    zout.writestr(zi, data)


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--source", required=True, type=Path)
    parser.add_argument("--output", required=True, type=Path)
    parser.add_argument("--keep-site", action="store_true", help="No reemplazar assets/site")
    args = parser.parse_args()

    replacements = site_files()
    args.output.parent.mkdir(parents=True, exist_ok=True)

    with zipfile.ZipFile(args.source, "r") as zin, open(args.output, "wb") as out:
        with zipfile.ZipFile(out, "w", allowZip64=True) as zout:
            for info in zin.infolist():
                name = info.filename
                if name.startswith("META-INF/"):
                    continue
                if not args.keep_site and name.startswith("assets/site/"):
                    continue

                data = zin.read(name)
                icon = icon_for(name)
                if icon and icon.is_file():
                    data = icon.read_bytes()
                elif name == "classes.dex":
                    data = patch_dex(data)
                elif name in replacements:
                    data = replacements[name].read_bytes()
                    del replacements[name]

                extra = alignment_extra(out.tell(), name) if name == "resources.arsc" else b""
                copy_entry(zout, out, info, data, extra)

            if not args.keep_site:
                for name, path in sorted(replacements.items()):
                    zi = zipfile.ZipInfo(name)
                    zi.compress_type = zipfile.ZIP_DEFLATED
                    zout.writestr(zi, path.read_bytes())

    # Verifica la alineación final de resources.arsc.
    with zipfile.ZipFile(args.output) as check:
        arsc = check.getinfo("resources.arsc")
        offset = arsc.header_offset + 30 + len(arsc.filename.encode("utf-8")) + len(arsc.extra)
        print(f"resources.arsc: offset {offset} · alineado a 4: {offset % 4 == 0}")
        print(f"entradas: {len(check.infolist())} · tamaño: {args.output.stat().st_size} bytes")


if __name__ == "__main__":
    main()
