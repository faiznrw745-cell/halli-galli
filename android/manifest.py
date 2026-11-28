"""Encode the Android manifest as binary XML with framework attribute IDs."""

import struct
from icon_resources import ICON_ID

PACKAGE = 'id.belbuah.game'
ACTIVITY = PACKAGE + '.MainActivity'
MIN_SDK = 26
TARGET_SDK = 34

# Android framework resource IDs
ATTRS = {
    'theme': 0x01010000,
    'label': 0x01010001,
    'name': 0x01010003,
    'icon': 0x01010002,
    'exported': 0x01010010,
    'configChanges': 0x0101001f,
    'minSdkVersion': 0x0101020c,
    'versionCode': 0x0101021b,
    'versionName': 0x0101021c,
    'targetSdkVersion': 0x01010270,
    'allowBackup': 0x01010280,
    'usesCleartextTraffic': 0x010104ec,
}


def manifest(version_code, version_name):
    namespace = 'http://schemas.android.com/apk/res/android'
    android_attrs = sorted(ATTRS, key=ATTRS.get)
    strings = android_attrs.copy()
    chunks = []
    absent = 0xffffffff

    def index(value):
        if value not in strings:
            strings.append(value)
        return strings.index(value)

    def chunk(kind, header, payload):
        return struct.pack('<HHI', kind, 8 + len(header), 8 + len(header) + len(payload)) + header + payload

    def node(kind, payload):
        chunks.append(chunk(kind, struct.pack('<II', 1, absent), payload))

    def element(tag, attrs=()):
        encoded = []
        for key, value in attrs:
            ns = index(namespace) if key in ATTRS else absent
            raw = absent
            if isinstance(value, str):
                dtype, raw = 3, index(value)
                data = raw
            elif isinstance(value, bool):
                dtype, data = 18, absent if value else 0
            elif key in ('theme', 'icon'):
                dtype, data = 1, value
            else:
                dtype, data = 16, value
            encoded.append(struct.pack('<IIIHBBI', ns, index(key), raw, 8, 0, dtype, data))
        # Attribute resource IDs precede ordinary unnamespaced names.
        encoded.sort(key=lambda part: struct.unpack_from('<I', part, 4)[0])
        node(0x0102, struct.pack('<II6H', absent, index(tag), 20, 20, len(encoded), 0, 0, 0) + b''.join(encoded))

    def close(tag):
        node(0x0103, struct.pack('<II', absent, index(tag)))

    def empty(tag, *attrs):
        element(tag, attrs)
        close(tag)

    ns = struct.pack('<II', index('android'), index(namespace))
    node(0x0100, ns)
    element('manifest', [('package', PACKAGE), ('versionCode', version_code), ('versionName', version_name)])
    empty('uses-sdk', ('minSdkVersion', MIN_SDK), ('targetSdkVersion', TARGET_SDK))
    empty('uses-permission', ('name', 'android.permission.INTERNET'))
    # Theme.Material.NoActionBar, a built-in Android theme.
    element('application', [('label', 'Bel Buah'), ('icon', ICON_ID), ('theme', 0x0103022e),
                            ('usesCleartextTraffic', False), ('allowBackup', False)])
    # Keep the match alive on rotation or when the keyboard changes.
    element('activity', [('name', ACTIVITY), ('exported', True), ('configChanges', 0x4a0)])
    element('intent-filter')
    empty('action', ('name', 'android.intent.action.MAIN'))
    empty('category', ('name', 'android.intent.category.LAUNCHER'))
    for tag in ('intent-filter', 'activity', 'application', 'manifest'):
        close(tag)
    node(0x0101, ns)

    offsets = []
    string_data = bytearray()
    for value in strings:
        offsets.append(len(string_data))
        encoded = value.encode('utf-16le')
        string_data += struct.pack('<H', len(encoded) // 2) + encoded + b'\0\0'
    string_data += bytes(-len(string_data) % 4)
    pool = chunk(1, struct.pack('<5I', len(strings), 0, 0, 28 + 4 * len(strings), 0),
                 struct.pack(f'<{len(offsets)}I', *offsets) + string_data)
    resources = chunk(0x0180, b'', b''.join(struct.pack('<I', ATTRS[key]) for key in android_attrs))
    return chunk(3, b'', pool + resources + b''.join(chunks))
