"""Create the DEX for the small WebView activity without a Gradle dependency."""

import hashlib
import struct
import zlib

from manifest import ACTIVITY


def words(*values):
    return struct.pack(f'<{len(values)}H', *values)


def uints(*values):
    return struct.pack(f'<{len(values)}I', *values)


def uleb(value):
    result = bytearray()
    while value > 0x7f:
        result.append((value & 0x7f) | 0x80)
        value >>= 7
    result.append(value)
    return result


class Dex:
    def __init__(self, activity, parent, interfaces=()):
        self.activity = activity
        self.parent = parent
        self.strings = set()
        self.interfaces = tuple(interfaces)
        self.types = {activity, parent, *interfaces}
        self.methods = set()
        self.fields = set()
        self.definitions = {}

    def method(self, owner, name, result='V', *params):
        method = (owner, name, result, params)
        self.methods.add(method)
        self.types.update((owner, result, *params))
        self.strings.add(name)
        return method

    def field(self, name, kind):
        field = (self.activity, name, kind)
        self.fields.add(field)
        self.types.add(kind)
        self.strings.add(name)
        return field

    def define(self, ref, flags, registers, ops):
        self.definitions[ref] = (flags, registers, ops)

    def write(self):
        def shorty(proto):
            result, params = proto
            return ''.join('L' if kind.startswith(('L', '[')) else kind for kind in (result, *params))

        protos = {(method[2], method[3]) for method in self.methods}
        strings = sorted(self.strings | self.types | {shorty(proto) for proto in protos})
        si = {value: idx for idx, value in enumerate(strings)}
        types = sorted(self.types, key=si.get)
        ti = {value: idx for idx, value in enumerate(types)}
        protos = sorted(protos, key=lambda ref: (ti[ref[0]], tuple(ti[p] for p in ref[1])))
        pi = {value: idx for idx, value in enumerate(protos)}
        fields = sorted(self.fields, key=lambda ref: (ti[ref[0]], si[ref[1]], ti[ref[2]]))
        fi = {value: idx for idx, value in enumerate(fields)}
        methods = sorted(self.methods, key=lambda ref: (ti[ref[0]], si[ref[1]], pi[ref[2:]]))
        mi = {value: idx for idx, value in enumerate(methods)}

        data = bytearray(112)
        data += bytes(4 * (len(strings) + len(types)) + 12 * len(protos)
                      + 8 * (len(fields) + len(methods)) + 32)
        map_entries = [(0x0000, 1, 0)]
        offset = 112

        def table(kind, count, size):
            nonlocal offset
            here = offset
            map_entries.append((kind, count, here))
            offset += count * size
            return here

        string_ids = table(0x0001, len(strings), 4)
        type_ids = table(0x0002, len(types), 4)
        proto_ids = table(0x0003, len(protos), 12)
        field_ids = table(0x0004, len(fields), 8)
        method_ids = table(0x0005, len(methods), 8)
        class_defs = table(0x0006, 1, 32)
        data_off = len(data)

        def align():
            data.extend(bytes(-len(data) % 4))

        def add_section(kind, items, aligned=False):
            offsets = []
            for payload in items:
                if aligned:
                    align()
                offsets.append(len(data))
                data.extend(payload)
            if offsets:
                map_entries.append((kind, len(offsets), offsets[0]))
            return offsets

        lists = {params for _, params in protos if params}
        if self.interfaces:
            lists.add(self.interfaces)
        lists = sorted(lists)
        type_list_offsets = dict(zip(lists, add_section(
            0x1001, [uints(len(params)) + words(*(ti[p] for p in params)) for params in lists], True)))
        string_offsets = add_section(0x2002, [uleb(len(s)) + s.encode('ascii') + b'\0' for s in strings])

        def code(ref):
            flags, registers, ops = self.definitions[ref]
            instructions = bytearray()
            outgoing = 0
            for op, *args in ops:
                if op in ('virtual', 'super', 'direct'):
                    target, *regs = args
                    outgoing = max(outgoing, len(regs))
                    c, d, e, f, g = (regs + [0] * 5)[:5]
                    opcode = {'virtual': 0x6e, 'super': 0x6f, 'direct': 0x70}[op]
                    instructions += words(opcode | len(regs) << 12 | g << 8, mi[target], c | d << 4 | e << 8 | f << 12)
                elif op in ('virtual-range', 'static'):
                    target, *regs = args
                    outgoing = max(outgoing, len(regs))
                    if op == 'virtual-range':
                        assert regs == list(range(regs[0], regs[0] + len(regs)))
                        instructions += words(0x74 | len(regs) << 8, mi[target], regs[0])
                    else:
                        assert len(regs) == 1
                        instructions += words(0x71 | 1 << 12, mi[target], regs[0])
                elif op == 'new':
                    reg, kind = args
                    instructions += words(0x22 | reg << 8, ti[kind])
                elif op in ('iget', 'iput'):
                    reg, owner, field = args
                    instructions += words((0x54 if op == 'iget' else 0x5b) | reg << 8 | owner << 12, fi[field])
                elif op == 'string':
                    reg, value = args
                    instructions += words(0x1a | reg << 8, si[value])
                elif op == 'literal':
                    reg, value = args
                    instructions += words(0x13 | reg << 8, value)
                elif op == 'move-object':
                    dest, source = args
                    instructions += words(0x07 | dest << 8 | source << 12)
                elif op == 'object':
                    instructions += words(0x0c | args[0] << 8)
                elif op == 'result':
                    instructions += words(0x0a | args[0] << 8)
                elif op == 'if-zero':
                    reg, distance = args
                    instructions += words(0x38 | reg << 8, distance)
                elif op == 'goto':
                    instructions += words(0x28 | (args[0] & 0xff) << 8)
                elif op == 'return':
                    instructions += words(0x0e)
                else:
                    raise ValueError(f'Unknown instruction {op}')
            incoming = 1 + sum(2 if param in ('J', 'D') else 1 for param in ref[3])
            return words(registers, incoming, outgoing, 0) + uints(0, len(instructions) // 2) + instructions

        defined = sorted(self.definitions, key=mi.get)
        codes = dict(zip(defined, add_section(0x2001, [code(ref) for ref in defined], True)))
        direct = [ref for ref in defined if ref[1] == '<init>']
        virtual = [ref for ref in defined if ref not in direct]
        class_data = bytearray(uleb(0) + uleb(len(fields)) + uleb(len(direct)) + uleb(len(virtual)))
        for index, _ in enumerate(fields):
            class_data.extend(uleb(1 if index else 0) + uleb(2))
        for group in (direct, virtual):
            previous = 0
            for ref in group:
                class_data.extend(uleb(mi[ref] - previous) + uleb(self.definitions[ref][0]) + uleb(codes[ref]))
                previous = mi[ref]
        class_off = add_section(0x2000, [class_data])[0]

        align()
        map_off = len(data)
        map_entries.append((0x1000, 1, map_off))
        data += uints(len(map_entries))
        for kind, count, address in map_entries:
            data += words(kind, 0) + uints(count, address)

        for index, address in enumerate(string_offsets):
            struct.pack_into('<I', data, string_ids + index * 4, address)
        for index, kind in enumerate(types):
            struct.pack_into('<I', data, type_ids + index * 4, si[kind])
        for index, (result, params) in enumerate(protos):
            struct.pack_into('<III', data, proto_ids + index * 12, si[shorty((result, params))],
                             ti[result], type_list_offsets.get(params, 0))
        for index, (owner, name, kind) in enumerate(fields):
            struct.pack_into('<HHI', data, field_ids + index * 8, ti[owner], ti[kind], si[name])
        for index, (owner, name, result, params) in enumerate(methods):
            struct.pack_into('<HHI', data, method_ids + index * 8, ti[owner], pi[result, params], si[name])
        struct.pack_into('<8I', data, class_defs, ti[self.activity], 1, ti[self.parent],
                         type_list_offsets.get(self.interfaces, 0),
                         0xffffffff, 0, class_off, 0)

        data[0:8] = b'dex\n035\0'
        data[32:112] = uints(len(data), 112, 0x12345678, 0, 0, map_off,
                             len(strings), string_ids, len(types), type_ids, len(protos), proto_ids,
                             len(fields), field_ids, len(methods), method_ids, 1, class_defs,
                             len(data) - data_off, data_off)
        data[12:32] = hashlib.sha1(data[32:]).digest()
        data[8:12] = uints(zlib.adler32(data[12:]))
        return bytes(data)


def activity_dex(version):
    main = 'L' + ACTIVITY.replace('.', '/') + ';'
    activity = 'Landroid/app/Activity;'
    view = 'Landroid/view/View;'
    window = 'Landroid/view/Window;'
    context = 'Landroid/content/Context;'
    bundle = 'Landroid/os/Bundle;'
    web = 'Landroid/webkit/WebView;'
    settings = 'Landroid/webkit/WebSettings;'
    client = 'Landroid/webkit/WebViewClient;'
    chrome = 'Landroid/webkit/WebChromeClient;'
    string = 'Ljava/lang/String;'
    downloader = 'Landroid/webkit/DownloadListener;'
    manager = 'Landroid/content/res/AssetManager;'
    stream = 'Ljava/io/InputStream;'
    scanner = 'Ljava/util/Scanner;'
    intent = 'Landroid/content/Intent;'
    uri = 'Landroid/net/Uri;'
    dex = Dex(main, activity, (downloader,))
    method = dex.method
    field = dex.field('game', web)
    page = 'bel-buah.html'
    origin = 'https://appassets.androidplatform.net/'
    release_prefix = 'https://github.com/faiznrw745-cell/halli-galli/releases/download/latest/'
    release_cdn = 'https://release-assets.githubusercontent.com/'
    user_agent = ' BelBuahAndroid/' + version
    dex.strings.update((page, origin, release_prefix, release_cdn, user_agent,
                        'UTF-8', '\\A', 'text/html', 'android.intent.action.VIEW'))

    # v6 and v7 are the incoming Activity and Bundle. v0 is the WebView.
    dex.define(method(main, '<init>'), 0x10001, 1, [
        ('direct', method(activity, '<init>'), 0),
        ('return',),
    ])
    dex.define(method(main, 'onCreate', 'V', bundle), 4, 8, [
        ('super', method(activity, 'onCreate', 'V', bundle), 6, 7),
        ('virtual', method(activity, 'getWindow', window), 6),
        ('object', 1),
        ('virtual', method(window, 'getDecorView', view), 1),
        ('object', 1),
        ('literal', 2, 4102),  # IMMERSIVE_STICKY | FULLSCREEN | HIDE_NAVIGATION
        ('virtual', method(view, 'setSystemUiVisibility', 'V', 'I'), 1, 2),
        ('new', 0, web),
        ('direct', method(web, '<init>', 'V', context), 0, 6),
        ('iput', 0, 6, field),
        ('virtual', method(web, 'getSettings', settings), 0),
        ('object', 1),
        ('literal', 2, 1),
        ('virtual', method(settings, 'setJavaScriptEnabled', 'V', 'Z'), 1, 2),
        ('virtual', method(settings, 'setDomStorageEnabled', 'V', 'Z'), 1, 2),
        ('literal', 2, 0),
        ('virtual', method(settings, 'setAllowFileAccess', 'V', 'Z'), 1, 2),
        ('virtual', method(settings, 'setAllowContentAccess', 'V', 'Z'), 1, 2),
        ('virtual', method(settings, 'getUserAgentString', string), 1),
        ('object', 2),
        ('string', 3, user_agent),
        ('virtual', method(string, 'concat', string, string), 2, 3),
        ('object', 2),
        ('virtual', method(settings, 'setUserAgentString', 'V', string), 1, 2),
        ('new', 1, client),
        ('direct', method(client, '<init>'), 1),
        ('virtual', method(web, 'setWebViewClient', 'V', client), 0, 1),
        ('new', 1, chrome),
        ('direct', method(chrome, '<init>'), 1),
        ('virtual', method(web, 'setWebChromeClient', 'V', chrome), 0, 1),
        ('virtual', method(web, 'setDownloadListener', 'V', downloader), 0, 6),
        ('virtual', method(activity, 'setContentView', 'V', view), 6, 0),
        ('virtual', method(context, 'getAssets', manager), 6),
        ('object', 1),
        ('string', 2, page),
        ('virtual', method(manager, 'open', stream, string), 1, 2),
        ('object', 2),
        ('new', 3, scanner),
        ('string', 4, 'UTF-8'),
        ('direct', method(scanner, '<init>', 'V', stream, string), 3, 2, 4),
        ('string', 4, '\\A'),
        ('virtual', method(scanner, 'useDelimiter', scanner, string), 3, 4),
        ('virtual', method(scanner, 'next', string), 3),
        ('object', 2),
        ('virtual', method(scanner, 'close'), 3),
        ('string', 1, origin),
        ('string', 3, 'text/html'),
        ('string', 4, 'UTF-8'),
        ('string', 5, origin),
        ('virtual-range', method(web, 'loadDataWithBaseURL', 'V', string, string, string, string, string), 0, 1, 2, 3, 4, 5),
        ('return',),
    ])
    # v3 = Activity, v4 = URL. Only externally open known release hosts.
    dex.define(method(main, 'onDownloadStart', 'V', string, string, string, string, 'J'), 1, 10, [
        ('string', 0, release_prefix),
        ('virtual', method(string, 'startsWith', 'Z', string), 4, 0),
        ('result', 0),
        ('if-zero', 0, 17),
        ('static', method(uri, 'parse', uri, string), 4),
        ('object', 1),
        ('new', 0, intent),
        ('string', 2, 'android.intent.action.VIEW'),
        ('direct', method(intent, '<init>', 'V', string, uri), 0, 2, 1),
        ('virtual', method(activity, 'startActivity', 'V', intent), 3, 0),
        ('return',),
        ('string', 0, release_cdn),
        ('virtual', method(string, 'startsWith', 'Z', string), 4, 0),
        ('result', 0),
        ('if-zero', 0, 3),
        ('goto', -23),
        ('return',),
    ])
    dex.define(method(main, 'onBackPressed'), 1, 3, [
        ('iget', 0, 2, field),
        ('virtual', method(web, 'canGoBack', 'Z'), 0),
        ('result', 1),
        ('if-zero', 1, 6),
        ('virtual', method(web, 'goBack'), 0),
        ('return',),
        ('super', method(activity, 'onBackPressed'), 2),
        ('return',),
    ])
    return dex.write()
