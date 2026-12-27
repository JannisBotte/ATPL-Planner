"""Turns the aircraft of github.com/Flightradar24/fr24-3d-models (GPLv2) into src/ui/earth/models/*.bin.

python3 tools/aircraft/convert.py <folder models of that repository> <out> [type ...]

What it does: reads the triangles, leaves out what nobody sees (cabin, gear, what is inside the engines), finds out from
its place what a surface is (body, wing, fin, engine, fan, glass), changes the older sub-types into ours (sharklets and
larger engines, a longer body, raked tips), fits length and span to src/engine/fleet.ts and writes it small. No picture of
the files is used: the app paints its own liveries.

A file: uint32 vertices, uint32 indices, float32 metres per step, float32 half length, 65 x 3 float32 body (middle, half
height, half width, from nose to tail), then per vertex int16 x y z, int8 normal x3, uint8 paint, int8 spot x2 (12 bytes),
then uint16 indices.
"""
import re
import struct
import sys
from pathlib import Path

import numpy as np

from glb import load

# length, span; the file; engines as (y, height of the axis, radius of the cowling, its front, its back) in the file's
# metres, found by eye; glass: names of what is a cockpit window; leave: names nobody sees or our own livery paints
TYPES = {
    'A20N': dict(l=37.57, s=35.8, f='a320', e=[(6.3, 0.42, 1.06, 7.35, 2.3)], glass='Glass_002', near=4, leave='DoorInt', neo=1),
    'A21N': dict(l=44.51, s=35.8, f='a321', e=[(6.3, 0.28, 1.06, 6.0, 0.9)], glass='Glass_001', near=4, leave='DoorInt', neo=1),
    'A333': dict(l=63.66, s=60.3, f='a333', e=[(9.4, -2.65, 1.62, 9.4, 2.4)], glass='ac3dmat1_004', leave='ac3dmat3|ac3dmat1_008'),
    'A346': dict(l=75.36, s=63.45, f='a346', e=[(9.55, -2.8, 1.52, 10.4, 3.3), (20.6, -1.95, 1.52, 3.5, -3.6)], leave='(?!)'),
    'A359': dict(l=66.8, s=64.75, f='a359', e=[(10.6, 0.95, 1.95, 11.5, 3.6)], glass='Windshield|Material_002', leave='sensors|wiper|Cube_007'),
    'A35K': dict(l=73.79, s=64.75, f='a359', e=[(10.6, 0.95, 1.95, 11.5, 3.6)], glass='Windshield|Material_002', leave='sensors|wiper|Cube_007', plug=(4.0, 3.0)),
    'A388': dict(l=72.72, s=79.75, f='a380', e=[(14.85, 1.6, 1.9, 14.1, 6.0), (25.4, 2.6, 1.9, 5.8, -2.0)], glass='windscreen', leave='extras'),
    'B744': dict(l=70.66, s=64.44, f='b744', e=[(13.45, -2.6, 1.36, 10.0, 3.2), (21.3, -2.0, 1.36, 2.45, -4.4)], glass='cockpit_windows', leave='wiper|cockpitdoor|lav|wlg_left_door|fuselage_002_2'),
    'B748': dict(l=76.3, s=68.4, f='b748', e=[(12.0, 1.9, 1.75, 11.3, 2.0), (21.2, 3.0, 1.75, 2.7, -6.6)], glass='glass', leave='emit|DefaultWhite_006|rubber|DefaultWhite_007'),
    'B789': dict(l=62.81, s=60.12, f='b789', e=[(9.75, -0.8, 1.9, 11.3, 3.6)], glass='ac3dmat1_004', leave='Chrome_001wi:'),
    'B77F': dict(l=63.73, s=64.8, f='b772', e=[(9.9, 1.45, 1.85, 11.0, 2.5)], glass='Glass', leave='Fuselage_002|Fuselage_004|Wheelwell|wiper', rake=1),
    'AT76': dict(l=27.17, s=27.05, f='atr42', e=[], glass='fuselage_074|fuselage_00[67]', leave='cockpit|fuselage_07[23]', plug=(2.4, 2.1), props=1),
}


def welded(P):
    """The number of the connected piece each triangle belongs to."""
    k = np.round(P.reshape(-1, 3) * 200).astype(np.int64)
    _, inv = np.unique(k, axis=0, return_inverse=True)
    t = inv.reshape(-1, 3)
    lab = np.arange(inv.max() + 1)
    while True:
        new = lab.copy()
        np.minimum.at(new, t.ravel(), np.repeat(lab[t].min(1), 3))
        new = new[new]
        if (new == lab).all():
            return lab[t[:, 0]]
        lab = new


def section(P, x):
    """Where the plane at x cuts the triangles: the points' y and z."""
    out = []
    for a, b in ((0, 1), (1, 2), (2, 0)):
        A, B = P[:, a], P[:, b]
        hit = (A[:, 0] - x) * (B[:, 0] - x) < 0
        k = ((x - A[hit, 0]) / (B[hit, 0] - A[hit, 0]))[:, None]
        out.append((A[hit] + (B[hit] - A[hit]) * k)[:, 1:])
    return np.concatenate(out)


def smooth(P, F):
    """Normals: at each corner the mean of the faces that meet there within 40 degrees."""
    k = np.round(P.reshape(-1, 3) * 200).astype(np.int64)
    _, inv = np.unique(k, axis=0, return_inverse=True)
    inv = inv.ravel()
    area = np.linalg.norm(np.cross(P[:, 1] - P[:, 0], P[:, 2] - P[:, 0]), axis=1)
    order = np.argsort(inv, kind='stable')
    start = np.searchsorted(inv[order], np.arange(inv.max() + 2))
    size = (start[1:] - start[:-1])[inv]
    corner = np.repeat(np.arange(len(inv)), size)
    step = np.arange(len(corner)) - np.repeat(np.cumsum(size) - size, size)
    other = order[start[inv[corner]] + step] // 3
    d = np.einsum('ij,ij->i', F[corner // 3], F[other])
    ok = np.abs(d) > np.cos(np.radians(40))
    out = np.zeros((len(inv), 3))
    np.add.at(out, corner[ok], F[other[ok]] * (np.sign(d[ok]) * np.sqrt(area[other[ok]]))[:, None])
    out /= np.maximum(np.linalg.norm(out, axis=1, keepdims=True), 1e-9)
    return out.reshape(-1, 3, 3)


def read(folder, t):
    parts, mats, _, _ = load(folder / (t['f'] + '.glb'))
    parts = [p for p in parts if len(p['P'])]
    P = np.concatenate([p['P'] for p in parts])
    name = np.concatenate([[f"{p['node']}|{p['mesh']}|{mats[p['mat']]['name']}:"] * len(p['P']) for p in parts])
    mid = (P[..., 2].max() + P[..., 2].min()) / 2
    P = np.stack([mid - P[..., 2], -P[..., 0], P[..., 1]], -1)
    keep = np.array([not re.search(t['leave'], n) for n in name])
    # the same triangle twice, and those without an area
    k = np.sort(np.round(P * 500).astype(np.int64).reshape(len(P), 3, 3) @ np.array([1, 100003, 10000600009]), axis=1)
    _, first = np.unique(k, axis=0, return_index=True)
    once = np.zeros(len(P), bool)
    once[first] = True
    F = np.cross(P[:, 1] - P[:, 0], P[:, 2] - P[:, 0])
    keep &= once & (np.linalg.norm(F, axis=1) > 1e-6)
    P, name, F = P[keep], name[keep], F[keep]
    F /= np.linalg.norm(F, axis=1, keepdims=True)
    return P, smooth(P, F), name


def make(folder, id):
    t = TYPES[id]
    P, N, name = read(folder, t)
    lab = welded(P)
    span = {}
    for l in np.unique(lab):
        q = P[lab == l].reshape(-1, 3)
        span[l] = (q.min(0), q.max(0))
    long = P[..., 0].max() - P[..., 0].min()
    body = max(span, key=lambda l: (span[l][1][0] - span[l][0][0]) + 0.001 * (lab == l).sum())
    tail, nose = P[..., 0].min(), P[..., 0].max()
    B = P[lab == body]
    # the middle line
    cy = np.median([np.mean([q[:, 0].min(), q[:, 0].max()]) for q in (section(B, nose - f * long) for f in np.linspace(0.15, 0.27, 9)) if len(q)])
    P[..., 1] -= cy
    B = P[lab == body]
    xs = nose - np.linspace(0, 1, 65) * long
    prof = np.full((65, 3), np.nan)
    for i, x in enumerate(xs):
        q = section(B, x)
        q = q[np.abs(q[:, 0]) < 4.2] if len(q) else q
        if len(q) > 5:
            c = q[np.abs(q[:, 0]) < 0.35 * np.abs(q[:, 0]).max() + 0.05]
            prof[i] = [c[:, 1].max(), c[:, 1].min(), np.abs(q[:, 0]).max()]
    front = slice(10, 17)
    top, low, wide = np.nanmedian(prof[front], 0)
    f = np.arange(65) / 64
    deck = id in ('B744', 'B748')
    # the fin, the wing and what covers its root are not the body
    cyl = (f > 0.17) & (f < 0.66)
    prof[cyl, 1] = low
    prof[:, 2] = np.minimum(prof[:, 2], wide)
    prof[:, 1] = np.maximum(prof[:, 1], low)
    if deck:
        aft = np.nanmedian(prof[34:40, 0])
        prof[34:, 0] = np.minimum(prof[34:, 0], aft)
    else:
        prof[:, 0] = np.minimum(prof[:, 0], top)
        prof[cyl, 0] = top
        prof[cyl, 2] = wide
    last = np.isfinite(prof[:, 0])
    for c in range(3):
        prof[:, c] = np.interp(np.arange(65), np.arange(65)[last], prof[last, c])
    zero = (np.median(prof[front, 0]) + low) / 2 if not deck else low + wide
    P[..., 2] -= zero
    prof[:, :2] -= zero
    mid, half, side = (prof[:, 0] + prof[:, 1]) / 2, np.maximum((prof[:, 0] - prof[:, 1]) / 2, 0.02), np.maximum(prof[:, 2], 0.02)
    at = lambda x, a: np.interp(nose - x, np.linspace(0, long, 65), a)

    C = P.mean(1)
    n = len(P)
    kind = np.full(n, 1)
    spot = np.zeros((n, 3, 2))
    drop = np.zeros(n, bool)
    h = np.clip((P[..., 2] - at(P[..., 0], mid)) / at(P[..., 0], half), -1, 1)
    inside = np.hypot(C[:, 1] / at(C[:, 0], side), (C[:, 2] - at(C[:, 0], mid)) / at(C[:, 0], half))
    glass = np.array([bool(t.get('glass')) and bool(re.search(t['glass'], x)) for x in name])
    # the same glass covers the cabin windows of some: those are painted
    glass &= C[:, 0] > nose - t.get('near', 99)
    drop |= (inside < np.where(C[:, 0] < nose - 0.12 * long, 0.86, 0)) & ~glass & (C[:, 0] < nose - 0.03 * long)
    w = at(C[:, 0], side)
    # flap tracks: narrow, long pieces under the wing
    pod = np.array([(span[l][1] - span[l][0])[1] < 1.4 and (span[l][1] - span[l][0])[0] > 1 for l in lab]) & (np.abs(C[:, 1]) > w)
    kind[pod] = 3
    spot[pod] = [0.3, 0]
    isbody = np.abs(C[:, 1]) < w + (0.3 if long > 50 else 0.12)
    fin = (np.abs(C[:, 1]) < 0.85) & (C[:, 2] > at(C[:, 0], mid) + at(C[:, 0], half) * 0.98) & (C[:, 0] < tail + 0.36 * long) & (C[:, 0] < nose - 0.5 * long)
    fin &= (C[:, 2] > at(C[:, 0], prof[:, 0]) + 0.02) & ((np.abs(N[..., 1]).mean(1) > 0.35) | (C[:, 2] > top - zero + 0.4))
    flat = np.array([(span[l][1] - span[l][0])[1] > 4 and (span[l][1] - span[l][0])[0] < 0.25 * long and span[l][1][0] < tail + 0.3 * long for l in lab])
    isbody &= ~flat
    fin &= ~flat
    kind[isbody] = 0
    kind[fin] = 2
    b = kind == 0
    spot[b] = np.stack([np.sqrt(1 - h[b] ** 2), h[b]], -1)
    for y, z, r, x0, x1 in t['e']:
        z -= zero
        for s in (1, -1):
            d = np.hypot(C[:, 1] - s * y, C[:, 2] - z)
            k = (x0 - C[:, 0]) / (x0 - x1)
            zone = (d < r * 1.12) & (k > -0.03) & (k < 1.03)
            K = (x0 - P[..., 0]) / (x0 - x1)
            D = np.hypot(P[..., 1] - s * y, P[..., 2] - z)
            facing = np.abs(np.cross(P[:, 1] - P[:, 0], P[:, 2] - P[:, 0])[:, 0]) / np.linalg.norm(np.cross(P[:, 1] - P[:, 0], P[:, 2] - P[:, 0]), axis=1)
            fan = zone & (d < r * 0.88) & (k > 0.02) & (k < 0.45) & ((facing > 0.45) | (d < r * 0.4))
            hidden = zone & (d < r * 0.8) & (k > 0.4) & (k < 0.6)
            kind[zone] = 3
            back = zone & (d < r * 0.72) & (k > 0.55)
            spot[zone, :, 0] = np.clip(np.where(K[zone] < 0.5, K[zone] * 0.9, 0.5), 0, 0.72)
            spot[back, :, 0] = 0.86
            inner = zone & (d < r * 0.9) & (k > 0.03) & (k < 0.45) & ~fan
            spot[inner, :, 0] = 0.4
            kind[fan] = 4
            spot[fan] = np.stack([(P[fan][..., 1] - s * y) / r, (P[fan][..., 2] - z) / r], -1)
            drop |= hidden
    # how far along its chord a point of a wing lies
    for part in (flat, ~flat):
        v = part & (kind == 1)
        if not v.any():
            continue
        q = np.abs(P[v][..., 1])
        edges = np.linspace(q.min(), q.max() + 1e-6, 40)
        lead, trail = np.full(39, np.nan), np.full(39, np.nan)
        for i in range(39):
            for g in (P[v & (C[:, 1] > 0)],):
                m = (np.abs(g[..., 1]).min(1) <= edges[i + 1]) & (np.abs(g[..., 1]).max(1) >= edges[i])
                pts = section(np.abs(g[m][..., [1, 0, 2]]) * [1, 0, 0] + g[m][..., [1, 0, 2]] * [0, 1, 1], (edges[i] + edges[i + 1]) / 2)
                if len(pts):
                    lead[i], trail[i] = pts[:, 0].max(), pts[:, 0].min()
        ok = np.isfinite(lead)
        if not ok.any():
            continue
        mids = ((edges[1:] + edges[:-1]) / 2)[ok]
        a, z = np.interp(q, mids, lead[ok]), np.interp(q, mids, trail[ok])
        spot[v, :, 0] = np.clip((a - P[v][..., 0]) / np.maximum(a - z, 0.2), 0, 1)
        if part is not flat:
            wing = (mids, lead[ok], trail[ok])
    kind[glass] = 6
    P, N, kind, spot = P[~drop], N[~drop], kind[~drop], spot[~drop]
    # a longer body: a piece ahead of the wing and one behind it
    if 'plug' in t:
        a, z = t['plug']
        ref = kind == 1
        wingx = P[ref & (np.abs(P[..., 1]).mean(1) > w.max()) & (P[..., 0].mean(1) > tail + 0.3 * long)][..., 0]
        fore, aft = wingx.max() + 1.6, np.percentile(wingx, 2) - 0.8
        if t.get('props'):
            fore, aft = wingx.max() + 2.4, wingx.min() - 1.2
        old = np.interp(xs, [tail, aft - 1e-6, aft, fore, fore + 1e-6, nose], [tail - z, aft - z, aft, fore, fore + a, nose + a])
        # a triangle across the cut stretches with it: only the body does
        P[..., 0] = np.where(P[..., 0] > fore, P[..., 0] + a, np.where(P[..., 0] < aft, P[..., 0] - z, P[..., 0]))
        nxs = (nose + a) - np.linspace(0, 1, 65) * (long + a + z)
        order = np.argsort(old)
        mid, half, side = (np.interp(nxs, old[order], v[order]) for v in (mid, half, side))
        nose, tail, long = nose + a, tail - z, long + a + z
    far = np.abs(P[..., 1])
    if t.get('neo'):
        for y, z, r, x0, x1 in t['e']:
            z -= zero
            for s in (1, -1):
                m = ((kind == 3) | (kind == 4)) & (np.hypot(P[..., 1].mean(1) - s * y, P[..., 2].mean(1) - z) < r * 1.13) & (P[..., 0].mean(1) > x1 - 0.3)
                g = P[m]
                g[..., 1] = s * y + (g[..., 1] - s * y) * 1.2
                g[..., 2] = z - 0.16 + (g[..., 2] - z) * 1.2
                g[..., 0] = x1 + (g[..., 0] - x1) * 1.08
                P[m] = g
        reach = far.max() - 0.25
        cut = (kind == 1) & (far.mean(1) > reach) & (P[..., 0].mean(1) > tail + 0.25 * long)
        root = P[(kind == 1) & (np.abs(far.mean(1) - reach) < 0.7) & (P[..., 0].mean(1) > tail + 0.25 * long)]
        hi, lo, ztip = root[..., 0].max(), root[..., 0].min(), root[..., 2].mean()
        hi = np.interp(reach, wing[0], wing[1]); lo = np.interp(reach, wing[0], wing[2])
        P, N, kind, spot = P[~cut], N[~cut], kind[~cut], spot[~cut]
        chord, up = hi - lo, 2.35
        line = [(0, 0), (0.05, 0.55), (0.25, 1), (0.6, 0.7), (0.97, 0.09), (1, 0), (0.97, -0.06), (0.6, -0.45), (0.25, -0.6), (0.05, -0.4)]
        for s in (1, -1):
            rows = []
            for k in np.linspace(0, 1, 9):
                a = k * np.pi / 2 * 0.9
                yy, zz = reach + 1.05 * np.sin(a), ztip + up * (1 - np.cos(a)) / (1 - np.cos(np.pi / 2 * 0.9))
                c = chord * (1 - 0.62 * k)
                x = hi - up * (0.25 * k + 0.75 * k * k)
                th = 0.05 * c
                rows.append([(x - q * c, s * (yy - v * th * np.sin(a)), zz + v * th * np.cos(a)) for q, v in line])
            rows = np.array(rows)
            tri, sp = [], []
            for i in range(8):
                for j in range(10):
                    q = [(i, j), (i + 1, j), (i + 1, (j + 1) % 10), (i, (j + 1) % 10)]
                    for m in ((0, 1, 2), (0, 2, 3)):
                        tri.append([rows[q[u]] for u in m])
                        sp.append([(line[q[u][1]][0], 0) for u in m])
            tri = np.array(tri)
            fn = np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0])
            good = np.linalg.norm(fn, axis=1) > 1e-7
            tri, fn, sp = tri[good], fn[good], np.array(sp)[good]
            fn /= np.linalg.norm(fn, axis=1, keepdims=True)
            P = np.concatenate([P, tri]); N = np.concatenate([N, np.repeat(fn[:, None], 3, 1)])
            kind = np.concatenate([kind, np.full(len(tri), 1)]); spot = np.concatenate([spot, sp])
    if t.get('rake'):
        m = (kind == 1) & (P[..., 0].mean(1) > tail + 0.25 * long)
        g = P[m]
        far = np.abs(g[..., 1])
        y0 = far.max() * 0.93
        k = np.clip((far - y0) / (far.max() - y0), 0, 1)
        end = np.interp(far, wing[0], wing[2])
        g[..., 0] = end + (g[..., 0] - end) * (1 - 0.6 * k) - 2 * k * k
        g[..., 1] += np.sign(g[..., 1]) * 2.1 * k
        P[m] = g
    # fit
    sx, sy = t['l'] / long, t['s'] / 2 / np.abs(P[..., 1]).max()
    P[..., 0] = (P[..., 0] - (nose + tail) / 2) * sx
    P[..., 1] *= sy
    side *= sy
    # the body as wide as it is high again
    step = max(t['l'], t['s']) / 2 / 32000
    pos = np.round(P.reshape(-1, 3) / step).astype(np.int32)
    pos = np.clip(pos, -32767, 32767)
    nor = np.round(N.reshape(-1, 3) * 127).astype(np.int32)
    sp = np.round(np.clip(spot.reshape(-1, 2), -1, 1) * 127).astype(np.int32)
    v = np.c_[pos, nor, np.repeat(kind, 3), sp]
    u, ix = np.unique(v, axis=0, return_inverse=True)
    ix = ix.ravel().reshape(-1, 3)
    ix = ix[(ix[:, 0] != ix[:, 1]) & (ix[:, 1] != ix[:, 2]) & (ix[:, 0] != ix[:, 2])]
    assert len(u) < 65536, (id, len(u))
    rec = np.zeros(len(u), dtype=[('p', '<i2', 3), ('n', 'i1', 3), ('k', 'u1'), ('s', 'i1', 2), ('_', 'u1', 0)])
    rec['p'], rec['n'], rec['k'], rec['s'] = u[:, :3], u[:, 3:6], u[:, 6], u[:, 7:]
    raw = rec.tobytes()
    head = struct.pack('<IIff', len(u), ix.size, step, t['l'] / 2) + np.stack([mid, half, side], 1).astype('<f4').tobytes()
    print(id, 'triangles', len(ix), 'points', len(u), {int(k): int((kind == k).sum()) for k in np.unique(kind)}, 'r', round(float(side.max()), 2), 'half', round(float(half[16]), 2), rec.itemsize)
    return head + raw + ix.astype('<u2').tobytes()


if __name__ == '__main__':
    folder, out = Path(sys.argv[1]), Path(sys.argv[2])
    out.mkdir(parents=True, exist_ok=True)
    for id in sys.argv[3:] or TYPES:
        data = make(folder, id)
        (out / f'{id}.bin').write_bytes(data)
