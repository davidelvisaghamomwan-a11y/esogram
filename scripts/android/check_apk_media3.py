#!/usr/bin/env python3
"""Fail when the release APK still contains expo-video's Media3 1.8.0 methods.

The app ships Media3 1.9.0 (needed by the editor modules). expo-video must be
compiled with the 1.9.0 LoadControl signatures, or it crashes at startup with
AbstractMethodError. This reads the classes*.dex files of the APK and checks
expo-video's DefaultLoadControl class.
"""
import struct
import sys
import zipfile


def uleb(data, i):
    result = 0
    shift = 0
    while True:
        byte = data[i]
        i += 1
        result |= (byte & 0x7F) << shift
        if not (byte & 0x80):
            return result, i
        shift += 7


def class_methods(dex, class_name):
    def u32(off):
        return struct.unpack_from('<I', dex, off)[0]

    def u16(off):
        return struct.unpack_from('<H', dex, off)[0]

    str_off = u32(0x3C)
    type_off = u32(0x44)
    proto_off = u32(0x4C)
    meth_off = u32(0x5C)
    cls_n = u32(0x60)
    cls_off = u32(0x64)

    def getstr(idx):
        o = u32(str_off + idx * 4)
        _, i = uleb(dex, o)
        end = dex.index(b'\x00', i)
        return dex[i:end].decode('utf-8', 'replace')

    def gettype(idx):
        return getstr(u16(type_off + idx * 4))

    def getproto(idx):
        o = proto_off + idx * 12
        ret = gettype(u16(o + 4))
        po = u32(o + 8)
        params = []
        if po:
            n = u32(po)
            for k in range(n):
                params.append(gettype(u16(po + 4 + k * 2)))
        return '(' + ''.join(params) + ')' + ret

    found = None
    for c in range(cls_n):
        o = cls_off + c * 32
        if gettype(u16(o)) != class_name:
            continue
        found = []
        cd = u32(o + 24)
        if not cd:
            return found
        i = cd
        sf, i = uleb(dex, i)
        inf, i = uleb(dex, i)
        dm, i = uleb(dex, i)
        vm, i = uleb(dex, i)
        for _ in range(sf + inf):
            _, i = uleb(dex, i)
            _, i = uleb(dex, i)
        for count in (dm, vm):
            mid = 0
            for _ in range(count):
                diff, i = uleb(dex, i)
                mid += diff
                _, i = uleb(dex, i)
                _, i = uleb(dex, i)
                mo = meth_off + mid * 8
                name = getstr(u32(mo + 4))
                proto = getproto(u16(mo + 2))
                found.append((name, proto))
    return found


def main():
    apk = sys.argv[1]
    target = 'Lexpo/modules/video/player/DefaultLoadControl;'
    methods = None
    with zipfile.ZipFile(apk) as z:
        for name in z.namelist():
            if name.startswith('classes') and name.endswith('.dex'):
                found = class_methods(z.read(name), target)
                if found is not None:
                    methods = found
    if methods is None:
        print('FAIL: expo-video DefaultLoadControl is missing from the APK')
        sys.exit(1)
    sigs = {proto for name, proto in methods if name == 'getAllocator'}
    preload = {
        proto for name, proto in methods if name == 'shouldContinuePreloading'
    }
    want = '(Landroidx/media3/exoplayer/analytics/PlayerId;)Landroidx/media3/exoplayer/upstream/Allocator;'
    want_preload = (
        '(Landroidx/media3/exoplayer/analytics/PlayerId;Landroidx/media3/common/Timeline;'
        'Landroidx/media3/exoplayer/source/MediaSource$MediaPeriodId;J)Z'
    )
    if want not in sigs or want_preload not in preload:
        print('FAIL: expo-video DefaultLoadControl has the old Media3 1.8.0 methods')
        print('  getAllocator:', sorted(sigs))
        print('  shouldContinuePreloading:', sorted(preload))
        sys.exit(1)
    print('PASS: expo-video DefaultLoadControl uses the Media3 1.9.0 methods')


if __name__ == '__main__':
    main()
