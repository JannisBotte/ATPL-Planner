"""Turns the L-1049H of github.com/FGMEMBERS/lockheed1049h (GPLv2) into src/ui/earth/models/CONI.bin.

python3 tools/aircraft/starliner.py <folder Models of that repository> <out>

Ours is the L-1649A Super Star: the same body and tail with a longer wing, whose engines sit farther out. So the wing is
stretched between the engines and beyond them. Parts are told apart by their names; the file written is the one that
convert.py describes. No picture of the files is used.
"""
import re
import struct
import sys
from pathlib import Path

import numpy as np

from convert import section, smooth

LENGTH, SPAN = 35.41, 45.72
# what a part is painted like; the first that fits
KINDS = [
    ('GlassC', 6),
    ('^(Fuselage|DoorCrewExt|LGNDoor)', 0),
    ('^(Vstabs|Rudder)', 2),
    ('^(EngCowls|EngOilCoolers|CowlFlap|PropShafts)', 3),
    ('^(EngExhausts)', 9),
    ('^EngineFaces', 4),
    ('^(Wing|Flaps|Aileron|Stabilizer|Elevator|LGmain[LR]Door)', 1),
]
# the engines there: side, height, and where they go
ENGINES = [(4.265, 0.08, 5.9), (9.095, 0.64, 11.7)]
STRETCH = [(0, 0), (1.9, 1.9), (3.2, 4.85), (5.35, 7.0), (8.0, 10.6), (10.2, 12.8), (18.8, SPAN / 2)]
PROP = 2.56


def read(path):
    """Every part of an AC3D file: its name and its triangles, in the file's own axes (x back, y up, z left)."""
    lines = path.read_text('latin1').split('\n')
    parts = []

    def part(i, turn, move):
        name, loc, rot, points, faces = '', np.zeros(3), np.eye(3), np.zeros((0, 3)), []
        flat = False
        while i < len(lines):
            w = lines[i].split(None, 1)
            i += 1
            if not w:
                continue
            if w[0] == 'name':
                name = w[1].strip().strip('"')
            elif w[0] == 'loc':
                loc = np.array(w[1].split(), float)
            elif w[0] == 'rot':
                rot = np.array(w[1].split(), float).reshape(3, 3).T
            elif w[0] == 'data':
                i += 1
            elif w[0] == 'numvert':
                n = int(w[1])
                points = np.array([lines[i + j].split()[:3] for j in range(n)], float).reshape(-1, 3)
                i += n
            elif w[0] == 'SURF':
                flat = int(w[1], 16) & 15 == 0
            elif w[0] == 'refs':
                n = int(w[1])
                r = [int(lines[i + j].split()[0]) for j in range(n)]
                i += n
                if flat:
                    faces += [(r[0], r[a], r[a + 1]) for a in range(1, n - 1)]
            elif w[0] == 'kids':
                here, at = turn @ rot, turn @ loc + move
                if faces:
                    parts.append((name, (points @ here.T + at)[np.array(faces)]))
                for _ in range(int(w[1])):
                    while not lines[i].startswith('OBJECT'):
                        i += 1
                    i = part(i + 1, here, at)
                return i
        return i

    first = next(i for i, l in enumerate(lines) if l.startswith('OBJECT'))
    part(first + 1, np.eye(3), np.zeros(3))
    return parts


def ring(x, y, z, r, n=36):
    a = np.linspace(0, 2 * np.pi, n, endpoint=False)
    return np.stack([np.full(n, x), y + np.cos(a) * r, z + np.sin(a) * r], 1)


def make(folder):
    P, kind, tail = [], [], []
    for name, tri in read(folder / 'mesh_airframe.ac'):
        k = next((k for rule, k in KINDS if re.search(rule, name)), None)
        if k is None:
            continue
        P.append(np.stack([-tri[..., 0], tri[..., 2], tri[..., 1]], -1))
        kind.append(np.full(len(tri), k))
        tail.append(np.full(len(tri), bool(re.match('Stab|Elev', name))))
    P, kind, tail = np.concatenate(P), np.concatenate(kind), np.concatenate(tail)
    F = np.cross(P[:, 1] - P[:, 0], P[:, 2] - P[:, 0])
    ok = np.linalg.norm(F, axis=1) > 1e-7
    P, kind, tail, F = P[ok], kind[ok], tail[ok], F[ok]
    # the wing of the L-1649A
    wide = ((kind == 1) & ~tail) | np.isin(kind, [3, 4, 9])
    a, b = np.array(STRETCH).T
    P[wide, :, 1] = np.sign(P[wide, :, 1]) * np.interp(np.abs(P[wide, :, 1]), a, b)
    F = np.cross(P[:, 1] - P[:, 0], P[:, 2] - P[:, 0])
    N = smooth(P, F / np.maximum(np.linalg.norm(F, axis=1, keepdims=True), 1e-9))

    # the body from nose to tail
    B = P[kind == 0]
    nose, end = P[..., 0].max(), P[..., 0].min()
    long = nose - end
    prof = np.full((65, 3), np.nan)
    for i, x in enumerate(nose - np.linspace(0, 1, 65) * long):
        q = section(B, x)
        if len(q) > 5:
            prof[i] = [(q[:, 1].max() + q[:, 1].min()) / 2, (q[:, 1].max() - q[:, 1].min()) / 2, np.abs(q[:, 0]).max()]
    good = np.isfinite(prof[:, 0])
    for c in range(3):
        prof[:, c] = np.interp(np.arange(65), np.arange(65)[good], prof[good, c])
    prof[0, 1:] = 0.02
    zero = np.median(prof[20:40, 0])
    P[..., 2] -= zero
    prof[:, 0] -= zero
    prof[:, 1:] = np.maximum(prof[:, 1:], 0.02)
    at = lambda c: np.interp(nose - P[..., 0], np.linspace(0, long, 65), prof[:, c])

    spot = np.zeros((len(P), 3, 2))
    b = kind == 0
    h = np.clip((P[..., 2] - at(0)) / at(1), -1, 1)
    spot[b] = np.stack([np.sqrt(1 - h[b] ** 2), h[b]], -1)
    spot[kind == 3, :, 0] = 0.3
    spot[kind == 9, :, 0] = 0.86
    kind[kind == 9] = 3
    C = P.mean(1)
    # how far along its chord a point of a wing lies, measured where no engine is
    for part in (tail, (kind == 1) & ~tail):
        q = np.abs(P[part][..., 1])
        ys = [y for y in np.linspace(q.min() + 0.1, q.max() - 0.1, 60) if part is tail or (y > 2.2 and not any(abs(y - e[2]) < 1.3 for e in ENGINES))]
        front, back = [], []
        for y in ys:
            s = section(P[part & (C[:, 1] > 0)][..., [1, 0, 2]], y)
            front.append(s[:, 0].max())
            back.append(s[:, 0].min())
        f, e = np.interp(q, ys, front), np.interp(q, ys, back)
        k = (f - P[part][..., 0]) / np.maximum(f - e, 0.2)
        spot[part, :, 0] = np.clip(k, 0, 1)
        if part is not tail:
            # what stands out of the wing behind an engine is its cowling
            near = np.min([np.abs(np.abs(C[part][:, 1]) - y) for _, _, y in ENGINES], axis=0) < 0.98
            steep = np.abs(N[part][..., 2]).mean(1) < 0.93
            pod = np.zeros(len(P), bool)
            pod[np.flatnonzero(part)[near & (steep | (k.mean(1) < 0.04))]] = True
            kind[pod] = 3
            spot[pod] = [0.3, 0]
    # the engines' faces, and the circles of the propellers
    more, mk, ms = [], [], []
    for _, z, y in ENGINES:
        z -= zero
        for s in (1, -1):
            f = (kind == 4) & (np.abs(C[:, 1] - s * y) < 1)
            spot[f] = np.stack([(P[f][..., 1] - s * y) / 0.75, (P[f][..., 2] - z) / 0.75], -1)
            x = P[(kind == 3) & (np.abs(C[:, 1] - s * y) < 1)][..., 0].max() - 0.55
            r0, r1 = ring(x, s * y, z, 0.25), ring(x, s * y, z, PROP)
            for i in range(36):
                j = (i + 1) % 36
                more += [[r0[i], r1[i], r1[j]], [r0[i], r1[j], r0[j]]]
    more = np.array(more)
    P = np.concatenate([P, more])
    N = np.concatenate([N, np.tile([1.0, 0, 0], (len(more), 3, 1))])
    kind = np.concatenate([kind, np.full(len(more), 5)])
    spot = np.concatenate([spot, np.zeros((len(more), 3, 2))])

    P[..., 0] = (P[..., 0] - (nose + end) / 2) * LENGTH / long
    step = SPAN / 2 / 32000
    pos = np.clip(np.round(P.reshape(-1, 3) / step), -32767, 32767).astype(np.int32)
    v = np.c_[pos, np.round(N.reshape(-1, 3) * 127).astype(np.int32), np.repeat(kind, 3), np.round(np.clip(spot.reshape(-1, 2), -1, 1) * 127).astype(np.int32)]
    # the circles are seen through, so they come last
    u, ix = np.unique(v, axis=0, return_inverse=True)
    ix = ix.ravel().reshape(-1, 3)
    rec = np.zeros(len(u), dtype=[('p', '<i2', 3), ('n', 'i1', 3), ('k', 'u1'), ('s', 'i1', 2), ('_', 'u1', 0)])
    rec['p'], rec['n'], rec['k'], rec['s'] = u[:, :3], u[:, 3:6], u[:, 6], u[:, 7:]
    print('CONI triangles', len(ix), 'points', len(u), {int(k): int((kind == k).sum()) for k in np.unique(kind)})
    head = struct.pack('<IIff', len(u), ix.size, step, LENGTH / 2) + prof.astype('<f4').tobytes()
    return head + rec.tobytes() + ix.astype('<u2').tobytes()


if __name__ == '__main__':
    (Path(sys.argv[2]) / 'CONI.bin').write_bytes(make(Path(sys.argv[1])))
