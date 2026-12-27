# Aircraft models

These files are under the **GNU General Public License, version 2** (`LICENSE` in this folder), unlike the rest of this
repository. They are changed copies of the 3D models of
[Flightradar24/fr24-3d-models](https://github.com/Flightradar24/fr24-3d-models) (commit `dd53267`), which come from the
[FlightGear project](https://www.flightgear.org/) and [FGMEMBERS](https://github.com/FGMEMBERS). Thanks to their authors.

| File                   | Model there | From                                                    |
| ---------------------- | ----------- | ------------------------------------------------------- |
| `A20N.bin`, `A21N.bin` | A320, A321  | [A320-family](https://github.com/FGMEMBERS/A320-family) |
| `A333.bin`             | A330-300    | [A330-300](https://github.com/FGMEMBERS/A330-300)       |
| `A346.bin`             | A340-600    | [A340-600HGW](https://github.com/FGMEMBERS/A340-600HGW) |
| `A359.bin`, `A35K.bin` | A350        | [A350XWB](https://github.com/FGMEMBERS/A350XWB)         |
| `A388.bin`             | A380        | [A380-omega](https://github.com/FGMEMBERS/A380-omega)   |
| `B744.bin`             | 747-400     | [747-400](https://github.com/FGMEMBERS/747-400)         |
| `B748.bin`             | 747-8i      | [747-8i](https://github.com/FGMEMBERS/747-8i)           |
| `B77F.bin`             | 777-200     | [777](https://github.com/FGMEMBERS/777)                 |
| `B789.bin`             | 787-9       | [787-9](https://github.com/FGMEMBERS/787-9)             |
| `AT76.bin`             | ATR 42      | [ATR-42-500](https://github.com/FGMEMBERS/ATR-42-500)   |

`CONI.bin` comes straight from [FGMEMBERS/lockheed1049h](https://github.com/FGMEMBERS/lockheed1049h) (commit `6a990b3`), the
L-1049H of Gary R. Neely, also under the GPLv2.

Changed in December 2026 by `tools/aircraft/convert.py`, which made every file here and says how: parts nobody sees and all
pictures left out, normals computed anew, length and span fitted; the A320 family given sharklets and larger engines, the
A350 and the ATR a longer body, the 777 raked tips. `tools/aircraft/starliner.py` made `CONI.bin`: gear, cabin and
pictures left out, the wing stretched to that of the L-1649A. The liveries are the app's own (`../liveries.ts`).

To make them again: clone that repository and run
`python3 tools/aircraft/convert.py <its folder models> src/ui/earth/models` (needs `numpy`);
for the Super Star `python3 tools/aircraft/starliner.py <folder Models of that repository> src/ui/earth/models`.
