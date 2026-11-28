"""Binary Android resource table for the bundled launcher icon."""

import struct

ICON_ID = 0x7f010000
ICON_PATH = 'res/drawable-nodpi/bel_buah.png'


def chunk(kind, header, data):
    return struct.pack('<HHI', kind, 8 + len(header), 8 + len(header) + len(data)) + header + data


def string_pool(value):
    encoded = value.encode('utf-16le')
    data = struct.pack('<IH', 0, len(encoded) // 2) + encoded + b'\0\0'
    return chunk(1, struct.pack('<5I', 1, 0, 0, 32, 0), data + bytes(-len(data) % 4))


def icon_table(package):
    types = string_pool('drawable')
    names = string_pool('bel_buah')
    package_name = (package + '\0').encode('utf-16le').ljust(256, b'\0')
    package_header = (struct.pack('<I', ICON_ID >> 24) + package_name
                      + struct.pack('<5I', 288, 1, 288 + len(types), 1, 0))
    type_id = (ICON_ID >> 16) & 0xff
    type_spec = chunk(0x0202, struct.pack('<B3xI', type_id, 1), struct.pack('<I', 0x40000000))
    config = bytearray(64)
    struct.pack_into('<I', config, 0, len(config))
    struct.pack_into('<H', config, 14, 0xffff)  # nodpi
    type_header = struct.pack('<B3xII', type_id, 1, 24 + len(config)) + config
    entry_offset = struct.pack('<I', 0)
    entry = struct.pack('<HHI', 8, 2, 0)
    file_value = struct.pack('<HBBI', 8, 0, 3, 0)
    resource_type = chunk(0x0201, type_header, entry_offset + entry + file_value)
    package_chunk = chunk(0x0200, package_header, types + names + type_spec + resource_type)
    return chunk(2, struct.pack('<I', 1), string_pool(ICON_PATH) + package_chunk)
