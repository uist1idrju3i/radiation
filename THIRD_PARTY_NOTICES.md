# Third-party notices for the development mruby/WASM bundle

## IRBEM SHIELDOSE-2

[IRBEM at b33449232fffdf550a423e94878604bb0b0415b1](https://github.com/PRBEM/IRBEM/tree/b33449232fffdf550a423e94878604bb0b0415b1)
is distributed under the GNU Lesser General Public License version 3 or later.
The pinned, unmodified sources are in `tools/crates/rad-shieldose2/upstream/`:

| File | SHA-256 |
| --- | --- |
| [shieldose2.f](https://github.com/PRBEM/IRBEM/blob/b33449232fffdf550a423e94878604bb0b0415b1/source/shieldose2.f) | `b739e53445d2696917922df9289920613b1820eaf9de3fe716de5f13c1d62764` |
| [prot_and_elbr_bas2.f](https://github.com/PRBEM/IRBEM/blob/b33449232fffdf550a423e94878604bb0b0415b1/source/prot_and_elbr_bas2.f) | `0b51f107fcbd657ba2a6c88a5d976d3c9196f0d8f0dd2993ae13b6829316edfa` |
| [LICENCE](https://github.com/PRBEM/IRBEM/blob/b33449232fffdf550a423e94878604bb0b0415b1/LICENCE) | `c6a621ddf5b7ad1d9a2860ea80aad0df472b4c789b5560de53bd5e4eb5adf45e` |

Stephen M. Seltzer, National Institute of Standards and Technology (NIST),
*Updated Calculations for Routine Space-Shielding Radiation Dose Estimates:
SHIELDOSE-2*, [NISTIR 5477](https://doi.org/10.6028/NIST.IR.5477), 1994,
describes the `PROTBAS2.DAT` and `ELBRBAS2.DAT` databases. NIST is the
source of those data. Under [NIST's non-SRD data policy](https://www.nist.gov/open/license)
and 17 U.S.C. § 105, works created by NIST employees are not subject to
copyright protection in the United States; foreign copyright may apply.
NIST provides these data as a public service, “AS IS,” without warranty,
and its policy grants redistribution and modification rights subject to
the terms and acknowledgment stated there. The IRBEM transcription
includes its own changes, including the
[2013 correction to the bremsstrahlung tables](https://github.com/PRBEM/IRBEM/commit/acb2a46dcd090afa7ab7d4fb193bc8d2f307d917);
the combined source and extracted representation are not claimed to be
public domain.

Modification by the radiation.moe project, 2026-12-30: the Rust crate
`rad-shieldose2` ports the IRBEM calculation to binary64, restricts the
public input domain, integrates each component on a 301-point grid
spanning its input spectrum, and reports unwritten sphere output as
unevaluated. The table extractor serializes the unmodified IRBEM
`protbas2` and `elbrbas2` outputs as little-endian binary64 in Fortran
column order, selecting all attenuation settings, detectors and
geometries used by the model. The 516,328-byte file `src/tables.bin`
has SHA-256 `2bfc958470c6a52dc1a5d0df8b9fe2180bc83c1f7269e602606a86de2614118c`.
No IRENE data, binaries or source are included.

The browser's statically linked WASM uses this LGPL library. It is
accompanied by the [LGPL v3](https://radiation.moe/tools/shieldose2/lgpl-3.0/)
and [GPL v3](https://radiation.moe/tools/shieldose2/gpl-3.0/) texts and by
[the corresponding source, application code and relinking instructions](https://radiation.moe/tools/shieldose2/source/)
under LGPL v3 § 4(d)(0). The distribution does not restrict reverse
engineering for debugging user modifications of the library.

## NASA AE-8 / AP-8 (RADBELT)

Copyright © 2020 United States Government as represented by the Administrator
of the National Aeronautics and Space Administration. No copyright is claimed
in the United States under Title 17, U.S. Code. All Other Rights Reserved.
Licensed under the [NASA Open Source Agreement 1.3](tools/crates/rad-ae8-ap8/LICENSE-NASA.txt).
The browser distribution includes [the agreement](docs/tools/ae8-ap8/nasa-osa-1.3/index.html).
NASA does not endorse or warrant this modified distribution.

Source: [NASA RADBELT at da9235ed8624824b756074378038b80a626a96bc](https://github.com/nasa/radbelt/tree/da9235ed8624824b756074378038b80a626a96bc).
The following unmodified files in `tools/crates/rad-ae8-ap8/src/maps/` are
embedded in the shipped `docs/tools/lib/wasm/rad-wasm.mjs`:

| Upstream map | Bytes | SHA-256 |
| --- | ---: | --- |
| [ae8min.asc](https://raw.githubusercontent.com/nasa/radbelt/da9235ed8624824b756074378038b80a626a96bc/radbelt/extern/aep8/ae8min.asc) | 81,254 | `4cea68a560a98e3efab4ec3b02a78a026c077453f179606a9a598698cfa34734` |
| [ae8max.asc](https://raw.githubusercontent.com/nasa/radbelt/da9235ed8624824b756074378038b80a626a96bc/radbelt/extern/aep8/ae8max.asc) | 83,596 | `73cf3ad873c8adea48c27eb7628621a03937d9f6c17b55805d32692e636815e8` |
| [ap8min.asc](https://raw.githubusercontent.com/nasa/radbelt/da9235ed8624824b756074378038b80a626a96bc/radbelt/extern/aep8/ap8min.asc) | 102,318 | `e381b3aaa88a120e6ee9e8cc0645d0205ca947924d2bf32e86a105044749ebf8` |
| [ap8max.asc](https://raw.githubusercontent.com/nasa/radbelt/da9235ed8624824b756074378038b80a626a96bc/radbelt/extern/aep8/ap8max.asc) | 100,542 | `e21fced8e9c2e97d6bf4824173bed1af803b9f52ca261c49106b0c58e609a7de` |

The 367,710 bytes are ASCII fixed-width records (Fortran `1X,12I6`).
An eight-integer header gives the map identifiers, scale factors and payload
length. The payload has length-prefixed energy records containing scaled L
records and magnetic-field increments along log-flux contours.
The verification reference is [trmfun.f](https://raw.githubusercontent.com/nasa/radbelt/da9235ed8624824b756074378038b80a626a96bc/radbelt/extern/aep8/trmfun.f)
(SHA-256 `e07fe6c237dc79dccbc487ccd96f692838145739e75940ce8455829c4307ee3d`);
the Fortran file is not redistributed here.

Modification by the radiation.moe project, 2026-12-30:
`tools/crates/rad-ae8-ap8/src/{lib,trara}.rs` port TRARA1/TRARA2 to Rust
`f64`, validate the requested domain, represent the reference's zero
sentinel as unevaluated, and derive interval-average differential flux
from neighboring integral results. The corresponding source and this
notice are available in the [radiation.moe repository](https://github.com/uist1idrju3i/radiation).
No IRENE AE9/AP9/SPM software or data are included.

## IAGA IGRF-14 coefficients

International Association of Geomagnetism and Aeronomy (IAGA),
[IGRF-14](https://doi.org/10.5281/zenodo.14218973), 2024.
The coefficient dataset is licensed under [Creative Commons Attribution
4.0 International](https://creativecommons.org/licenses/by/4.0/).

`tools/crates/rad-igrf/src/igrf14coeffs.txt` is the unmodified
[NOAA/NCEI text distribution](https://www.ngdc.noaa.gov/IAGA/vmod/coeffs/igrf14coeffs.txt)
(SHA-256 `8f8d88403028fc4ee92c4f38d97b46e0a87e2cfc496045b43c9e26c1d6b0903c`).
It is embedded in `docs/tools/lib/wasm/rad-wasm.mjs` and evaluated by this
project's independent Rust implementation. NOAA's IGRF-14 Fortran source
is used as a verification reference and is not included in the bundle.

## NIST STAR 1.2 derived data

`tools/crates/rad-star/src/tables.bin` and the corresponding WASM data are
derived from NIST Standard Reference Database 124 (ESTAR, PSTAR, ASTAR),
version 1.2, by M. J. Berger, J. S. Coursey, M. A. Zucker and J. Chang.
Source: [NIST STAR 1.2](https://physics.nist.gov/PhysRefData/Star/Text/download.html),
[`STAR.tar.gz`](https://physics.nist.gov/PhysRefData/Star/STAR.tar.gz)
(SHA-256 `b8241beb0e721b6b89dd316e32b23ac6c80e9a8908bd43da1570216de51de2c6`).

Modified: the data are limited to aluminum, silicon and liquid water.
The build-time generator extracts total mass stopping power and CSDA range
from the native program outputs, adds intermediate PSTAR/ASTAR samples,
and packs them and the reference densities as little-endian binary64.
The browser uses its own log-linear interpolation and inverse range lookup.
No NIST Fortran executable or source is included in the browser bundle.

NIST's distribution notice states:

> You may redistribute and/or modify it freely provided that any derivative works
> bear some notice that they are derived from it, and any modified versions bear
> some notice that they have been modified.

NIST makes no guarantees regarding the database and does not endorse this tool.

## WASM build tools

emsdk and its bundled Node.js 24.19.0 are build tools only and are not
redistributed in `rad-mruby.mjs`. See the SDK's Node.js `LICENSE` or the
[pinned upstream license](https://github.com/nodejs/node/blob/v24.19.0/LICENSE).

## emsdk

https://github.com/emscripten-core/emsdk.git — 7.0.5 — `5ae2b4675db7bf3f066f9b2c74f6e45837e2c0dd`.

```text
Copyright (c) 2018 Emscripten authors (see AUTHORS in Emscripten)

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

----------------------------------------------------------------------------

This is the MIT/Expat Licence. For more information see:

1. http://www.opensource.org/licenses/mit-license.php

2. http://en.wikipedia.org/wiki/MIT_License
```

## Emscripten

https://github.com/emscripten-core/emscripten — 7.0.5 — `8a4769663e53a3b44b1da03809cb079b45e032a4`; emsdk bundle `0c579737e35d4ae5609d3984dbda51ac113f7dff`.

```text
Emscripten is available under 2 licenses, the MIT license and the
University of Illinois/NCSA Open Source License.

Both are permissive open source licenses, with little if any
practical difference between them.

The reason for offering both is that (1) the MIT license is
well-known, while (2) the University of Illinois/NCSA Open Source
License allows Emscripten's code to be integrated upstream into
LLVM, which uses that license, should the opportunity arise.

The full text of both licenses follows.

==============================================================================

Copyright (c) 2010-2014 Emscripten authors, see AUTHORS file.

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in
all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
THE SOFTWARE.

==============================================================================

Copyright (c) 2010-2014 Emscripten authors, see AUTHORS file.
All rights reserved.

Permission is hereby granted, free of charge, to any person obtaining a
copy of this software and associated documentation files (the
"Software"), to deal with the Software without restriction, including
without limitation the rights to use, copy, modify, merge, publish,
distribute, sublicense, and/or sell copies of the Software, and to
permit persons to whom the Software is furnished to do so, subject to
the following conditions:

    Redistributions of source code must retain the above copyright
    notice, this list of conditions and the following disclaimers.

    Redistributions in binary form must reproduce the above
    copyright notice, this list of conditions and the following disclaimers
    in the documentation and/or other materials provided with the
    distribution.

    Neither the names of Mozilla,
    nor the names of its contributors may be used to endorse
    or promote products derived from this Software without specific prior
    written permission.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS
OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF
MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT.
IN NO EVENT SHALL THE CONTRIBUTORS OR COPYRIGHT HOLDERS BE LIABLE FOR
ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT,
TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE
SOFTWARE OR THE USE OR OTHER DEALINGS WITH THE SOFTWARE.

==============================================================================

This program uses portions of Node.js source code located in src/library_path.js,
in accordance with the terms of the MIT license. Node's license follows:

    """
        Copyright Joyent, Inc. and other Node contributors. All rights reserved.
        Permission is hereby granted, free of charge, to any person obtaining a copy
        of this software and associated documentation files (the "Software"), to
        deal in the Software without restriction, including without limitation the
        rights to use, copy, modify, merge, publish, distribute, sublicense, and/or
        sell copies of the Software, and to permit persons to whom the Software is
        furnished to do so, subject to the following conditions:

        The above copyright notice and this permission notice shall be included in
        all copies or substantial portions of the Software.

        THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
        IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
        FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
        AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
        LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING
        FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS
        IN THE SOFTWARE.
    """

The musl libc project is bundled in this repo, and it has the MIT license, see
system/lib/libc/musl/COPYRIGHT

The third_party/ subdirectory contains code with other licenses. None of it is
used by default, but certain options use it (e.g., the optional closure compiler
flag will run closure compiler from third_party/).
```

## musl libc in Emscripten

https://musl.libc.org/ — As shipped in the pinned Emscripten SDK at `system/lib/libc/musl/COPYRIGHT`.

```text
musl as a whole is licensed under the following standard MIT license:

----------------------------------------------------------------------
Copyright © 2005-2020 Rich Felker, et al.

Permission is hereby granted, free of charge, to any person obtaining
a copy of this software and associated documentation files (the
"Software"), to deal in the Software without restriction, including
without limitation the rights to use, copy, modify, merge, publish,
distribute, sublicense, and/or sell copies of the Software, and to
permit persons to whom the Software is furnished to do so, subject to
the following conditions:

The above copyright notice and this permission notice shall be
included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND,
EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF
MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT.
IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY
CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT,
TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE
SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
----------------------------------------------------------------------

Authors/contributors include:

A. Wilcox
Ada Worcester
Alex Dowad
Alex Suykov
Alexander Monakov
Andre McCurdy
Andrew Kelley
Anthony G. Basile
Aric Belsito
Arvid Picciani
Bartosz Brachaczek
Benjamin Peterson
Bobby Bingham
Boris Brezillon
Brent Cook
Chris Spiegel
Clément Vasseur
Daniel Micay
Daniel Sabogal
Daurnimator
David Carlier
David Edelsohn
Denys Vlasenko
Dmitry Ivanov
Dmitry V. Levin
Drew DeVault
Emil Renner Berthing
Fangrui Song
Felix Fietkau
Felix Janda
Gianluca Anzolin
Hauke Mehrtens
He X
Hiltjo Posthuma
Isaac Dunham
Jaydeep Patil
Jens Gustedt
Jeremy Huntwork
Jo-Philipp Wich
Joakim Sindholt
John Spencer
Julien Ramseier
Justin Cormack
Kaarle Ritvanen
Khem Raj
Kylie McClain
Leah Neukirchen
Luca Barbato
Luka Perkov
Lynn Ochs
M Farkas-Dyck (Strake)
Mahesh Bodapati
Markus Wichmann
Masanori Ogino
Michael Clark
Michael Forney
Mikhail Kremnyov
Natanael Copa
Nicholas J. Kain
orc
Pascal Cuoq
Patrick Oppenlander
Petr Hosek
Petr Skocik
Pierre Carrier
Reini Urban
Rich Felker
Richard Pennington
Ryan Fairfax
Samuel Holland
Segev Finer
Shiz
sin
Solar Designer
Stefan Kristiansson
Stefan O'Rear
Szabolcs Nagy
Timo Teräs
Trutz Behn
Will Dietz
William Haddon
William Pitcock

Portions of this software are derived from third-party works licensed
under terms compatible with the above MIT license:

The TRE regular expression implementation (src/regex/reg* and
src/regex/tre*) is Copyright © 2001-2008 Ville Laurikari and licensed
under a 2-clause BSD license (license text in the source files). The
included version has been heavily modified by Rich Felker in 2012, in
the interests of size, simplicity, and namespace cleanliness.

Much of the math library code (src/math/* and src/complex/*) is
Copyright © 1993,2004 Sun Microsystems or
Copyright © 2003-2011 David Schultz or
Copyright © 2003-2009 Steven G. Kargl or
Copyright © 2003-2009 Bruce D. Evans or
Copyright © 2008 Stephen L. Moshier or
Copyright © 2017-2018 Arm Limited
and labelled as such in comments in the individual source files. All
have been licensed under extremely permissive terms.

The ARM memcpy code (src/string/arm/memcpy.S) is Copyright © 2008
The Android Open Source Project and is licensed under a two-clause BSD
license. It was taken from Bionic libc, used on Android.

The AArch64 memcpy and memset code (src/string/aarch64/*) are
Copyright © 1999-2019, Arm Limited.

The implementation of DES for crypt (src/crypt/crypt_des.c) is
Copyright © 1994 David Burren. It is licensed under a BSD license.

The implementation of blowfish crypt (src/crypt/crypt_blowfish.c) was
originally written by Solar Designer and placed into the public
domain. The code also comes with a fallback permissive license for use
in jurisdictions that may not recognize the public domain.

The smoothsort implementation (src/stdlib/qsort.c) is Copyright © 2011
Lynn Ochs and is licensed under an MIT-style license.

The x86_64 port was written by Nicholas J. Kain and is licensed under
the standard MIT terms.

The mips and microblaze ports were originally written by Richard
Pennington for use in the ellcc project. The original code was adapted
by Rich Felker for build system and code conventions during upstream
integration. It is licensed under the standard MIT terms.

The mips64 port was contributed by Imagination Technologies and is
licensed under the standard MIT terms.

The powerpc port was also originally written by Richard Pennington,
and later supplemented and integrated by John Spencer. It is licensed
under the standard MIT terms.

All other files which have no copyright comments are original works
produced specifically for use as part of this library, written either
by Rich Felker, the main author of the library, or by one or more
contibutors listed above. Details on authorship of individual files
can be found in the git version control history of the project. The
omission of copyright and license comments in each file is in the
interest of source tree size.

In addition, permission is hereby granted for all public header files
(include/* and arch/*/bits/*) and crt files intended to be linked into
applications (crt/*, ldso/dlstart.c, and arch/*/crt_arch.h) to omit
the copyright notice and permission notice otherwise required by the
license, and to use these files without any requirement of
attribution. These files include substantial contributions from:

Bobby Bingham
John Spencer
Nicholas J. Kain
Rich Felker
Richard Pennington
Stefan Kristiansson
Szabolcs Nagy

all of whom have explicitly granted such permission.

This file previously contained text expressing a belief that most of
the files covered by the above exception were sufficiently trivial not
to be subject to copyright, resulting in confusion over whether it
negated the permissions granted in the license. In the spirit of
permissive licensing, and of not having licensing issues being an
obstacle to adoption, that text has been removed.
```

## mruby

https://github.com/mruby/mruby.git — 4.1.1 — `350774d833c2f44dd3af5b128180e070443ee165`.

```text
Copyright (c) 2010- mruby developers

Permission is hereby granted, free of charge, to any person obtaining a
copy of this software and associated documentation files (the "Software"),
to deal in the Software without restriction, including without limitation
the rights to use, copy, modify, merge, publish, distribute, sublicense,
and/or sell copies of the Software, and to permit persons to whom the
Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in
all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING
FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER
DEALINGS IN THE SOFTWARE.
```

## mruby-compiler

https://github.com/mruby/mruby/tree/350774d833c2f44dd3af5b128180e070443ee165/mrbgems/mruby-compiler — As shipped in mruby 4.1.1.

```text
mruby-compiler-prism / mruby-compiler2

Copyright (c) HASUMI Hitoshi 2024

Permission is hereby granted, free of charge, to any person obtaining
a copy of this software and associated documentation files (the
"Software"), to deal in the Software without restriction, including
without limitation the rights to use, copy, modify, merge, publish,
distribute, sublicense, and/or sell copies of the Software, and to
permit persons to whom the Software is furnished to do so, subject to
the following conditions:

The above copyright notice and this permission notice shall be
included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND,
EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF
MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT.
IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY
CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT,
TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE
SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.

[ MIT license: http://www.opensource.org/licenses/mit-license.php ]
```

## Prism

https://github.com/ruby/prism — Pinned by mruby 4.1.1 to `c0e37816e97e23e92524a4070e1b99a4025bc63f`.

```text
Copyright 2022-present, Shopify Inc.

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
```

## UTF-8 decoder in Prism

https://github.com/ruby/prism/blob/c0e37816e97e23e92524a4070e1b99a4025bc63f/src/encoding.c — at the pinned Prism commit above.

```text
Copyright (c) 2008-2009 Bjoern Hoehrmann <bjoern@hoehrmann.de>

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in
all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## Unicode Character Database

https://www.unicode.org/Public/17.0.0/ucd/ — version 17.0.0; used by mruby's Unicode tables.

```text
UNICODE LICENSE V3

COPYRIGHT AND PERMISSION NOTICE

Copyright © 1991-2026 Unicode, Inc.

NOTICE TO USER: Carefully read the following legal agreement. BY
DOWNLOADING, INSTALLING, COPYING OR OTHERWISE USING DATA FILES, AND/OR
SOFTWARE, YOU UNEQUIVOCALLY ACCEPT, AND AGREE TO BE BOUND BY, ALL OF THE
TERMS AND CONDITIONS OF THIS AGREEMENT. IF YOU DO NOT AGREE, DO NOT
DOWNLOAD, INSTALL, COPY, DISTRIBUTE OR USE THE DATA FILES OR SOFTWARE.

Permission is hereby granted, free of charge, to any person obtaining a
copy of data files and any associated documentation (the "Data Files") or
software and any associated documentation (the "Software") to deal in the
Data Files or Software without restriction, including without limitation
the rights to use, copy, modify, merge, publish, distribute, and/or sell
copies of the Data Files or Software, and to permit persons to whom the
Data Files or Software are furnished to do so, provided that either (a)
this copyright and permission notice appear with all copies of the Data
Files or Software, or (b) this copyright and permission notice appear in
associated Documentation.

THE DATA FILES AND SOFTWARE ARE PROVIDED "AS IS", WITHOUT WARRANTY OF ANY
KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF
MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT OF
THIRD PARTY RIGHTS.

IN NO EVENT SHALL THE COPYRIGHT HOLDER OR HOLDERS INCLUDED IN THIS NOTICE
BE LIABLE FOR ANY CLAIM, OR ANY SPECIAL INDIRECT OR CONSEQUENTIAL DAMAGES,
OR ANY DAMAGES WHATSOEVER RESULTING FROM LOSS OF USE, DATA OR PROFITS,
WHETHER IN AN ACTION OF CONTRACT, NEGLIGENCE OR OTHER TORTIOUS ACTION,
ARISING OUT OF OR IN CONNECTION WITH THE USE OR PERFORMANCE OF THE DATA
FILES OR SOFTWARE.

Except as contained in this notice, the name of a copyright holder shall
not be used in advertising or otherwise to promote the sale, use or other
dealings in these Data Files or Software without prior written
authorization of the copyright holder.
```
