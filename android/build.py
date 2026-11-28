"""Build and verify the Bel Buah APK with Python 3 and a JDK."""

import argparse
import json
import hashlib
import io
import os
from pathlib import Path
import secrets
import struct
import subprocess
import tempfile
import zipfile

from activity import activity_dex
from bundle import page
from manifest import PACKAGE, manifest
from icon_resources import ICON_PATH, icon_table

HERE = Path(__file__).resolve().parent
MAGIC = b'APK Sig Block 42'
V2_ID = 0x7109871a
RSA_SHA256 = 0x0103
PKCS12_PASSWORD = 'BEL_BUAH_ANDROID_PASSWORD'


def uint(value):
    return struct.pack('<I', value)


def ulong(value):
    return struct.pack('<Q', value)


def lp(data):
    return uint(len(data)) + data


def sections(apk):
    # The APK ZIP has no comment and uses a standard, single-disk directory.
    eocd = apk[-22:]
    if not eocd.startswith(b'PK\x05\x06') or eocd[-2:] != b'\0\0':
        raise ValueError('Missing APK ZIP end record')
    central = struct.unpack_from('<I', eocd, 16)[0]
    return central, eocd


def digest(*parts):
    hashes = []
    size = 1024 * 1024
    for part in parts:
        for offset in range(0, len(part), size):
            chunk = part[offset:offset + size]
            hashes.append(hashlib.sha256(b'\xa5' + lp(chunk)).digest())
    return hashlib.sha256(b'\x5a' + uint(len(hashes)) + b''.join(hashes)).digest()


def signing_material():
    supplied = os.environ.get('BEL_BUAH_ANDROID_KEYSTORE')
    if supplied:
        return Path(supplied).resolve(), os.environ.copy()
    private = HERE / '.signing'
    private.mkdir(mode=0o700, exist_ok=True)
    key, password_file = private / 'bel-buah.p12', private / 'password.txt'
    if not password_file.exists():
        password_file.write_text(secrets.token_urlsafe(32), encoding='ascii')
        password_file.chmod(0o600)
    env = dict(os.environ)
    env[PKCS12_PASSWORD] = password_file.read_text(encoding='ascii')
    if not key.exists():
        subprocess.run(['keytool', '-genkeypair', '-alias', 'bel-buah', '-keyalg', 'RSA',
                        '-keysize', '2048', '-validity', '10000', '-storetype', 'PKCS12',
                        '-keystore', str(key), '-storepass:env', PKCS12_PASSWORD,
                        '-dname', 'CN=Bel Buah'], env=env, check=True)
        key.chmod(0o600)
    return key, env


def java(action, directory, key=None, env=None):
    tail = [str(key)] if key else []
    subprocess.run(['java', str(HERE / 'ApkSigning.java'), action, str(directory), *tail], env=env, check=True)


def sign_apk(unsigned):
    central, eocd = sections(unsigned)
    checksum = digest(unsigned[:central], unsigned[central:-22], eocd)
    key, env = signing_material()
    with tempfile.TemporaryDirectory() as temp:
        directory = Path(temp)
        data_file = directory / 'signed-data.bin'
        data_file.touch()
        java('certificate', directory, key, env)
        certificate = (directory / 'certificate.der').read_bytes()
        signed_data = lp(lp(uint(RSA_SHA256) + lp(checksum))) + lp(lp(certificate)) + lp(b'')
        data_file.write_bytes(signed_data)
        java('sign', directory, key, env)
        public = (directory / 'public-key.der').read_bytes()
        signature = (directory / 'signature.bin').read_bytes()
    signer = lp(signed_data) + lp(lp(uint(RSA_SHA256) + lp(signature))) + lp(public)
    value = lp(lp(signer))
    pair = ulong(4 + len(value)) + uint(V2_ID) + value
    size = len(pair) + 24
    block = ulong(size) + pair + ulong(size) + MAGIC
    new_eocd = eocd[:16] + uint(central + len(block)) + eocd[20:]
    return unsigned[:central] + block + unsigned[central:-22] + new_eocd


def take(data):
    size = struct.unpack_from('<I', data)[0]
    if size > len(data) - 4:
        raise ValueError('Invalid length in APK signing block')
    return data[4:4 + size], data[4 + size:]


def only(data):
    value, remainder = take(data)
    if remainder:
        raise ValueError('Unexpected bytes in APK signing block')
    return value


def verify_apk(apk):
    central, eocd = sections(apk)
    size = struct.unpack_from('<Q', apk, central - 24)[0]
    start = central - size - 8
    if (apk[central - 16:central] != MAGIC or apk[start:start + 8] != ulong(size)
            or apk[start + 8:start + 16] != ulong(size - 32)
            or apk[start + 16:start + 20] != uint(V2_ID)):
        raise ValueError('Invalid APK v2 signing block')
    signer = only(only(apk[start + 20:central - 24]))
    signed, tail = take(signer)
    signatures, tail = take(tail)
    public = only(tail)
    digests, tail = take(signed)
    certificates, tail = take(tail)
    signature = only(signatures)
    expected = only(digests)
    original_eocd = eocd[:16] + uint(start) + eocd[20:]
    actual = digest(apk[:start], apk[central:-22], original_eocd)
    if expected != uint(RSA_SHA256) + lp(actual) or signature[:4] != uint(RSA_SHA256) or only(tail):
        raise ValueError('APK content digest mismatch')
    with tempfile.TemporaryDirectory() as temp:
        directory = Path(temp)
        (directory / 'signed-data.bin').write_bytes(signed)
        (directory / 'certificate.der').write_bytes(only(certificates))
        (directory / 'public-key.der').write_bytes(public)
        (directory / 'signature.bin').write_bytes(only(signature[4:]))
        java('verify', directory)
    with zipfile.ZipFile(io.BytesIO(apk)) as archive:
        if archive.testzip():
            raise ValueError('Damaged APK ZIP entry')


def build(output, version_code, version_name):
    raw = io.BytesIO()
    with zipfile.ZipFile(raw, 'w', compression=zipfile.ZIP_DEFLATED) as archive:
        # Android requires an uncompressed, four-byte-aligned resource table.
        table = zipfile.ZipInfo('resources.arsc')
        padding = -(raw.tell() + 30 + len(table.filename)) % 4
        table.extra = struct.pack('<HH', 0xd935, padding) + bytes(padding)
        archive.writestr(table, icon_table(PACKAGE))
        archive.write(HERE.parent / 'public' / 'assets' / 'bel-buah-icon.png', ICON_PATH)
        archive.writestr('AndroidManifest.xml', manifest(version_code, version_name))
        archive.writestr('classes.dex', activity_dex(version_name))
        archive.writestr('assets/bel-buah.html', page().encode('utf-8'))
    signed = sign_apk(raw.getvalue())
    verify_apk(signed)
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_bytes(signed)
    print(f'{output.name} ({len(signed):,} bytes), APK v2 signature verified')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--output', type=Path, default=HERE / 'dist' / 'Bel_Buah.apk')
    parser.add_argument('--version-code', type=int, default=1)
    parser.add_argument('--version-name', default=json.loads((HERE.parent / 'package.json').read_text())['version'])
    parser.add_argument('--verify', type=Path, help='Verify an APK created by this builder')
    args = parser.parse_args()
    if args.verify:
        verify_apk(args.verify.read_bytes())
        print('APK v2 signature verified')
    else:
        if not 1 <= args.version_code <= 2_100_000_000:
            parser.error('version code is outside the Android range')
        build(args.output, args.version_code, args.version_name)
