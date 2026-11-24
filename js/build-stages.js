// Build timelapse: the cabin assembles itself from footings to finished house.
// Loaded after house3d.js and reuses its scene, materials, GeoBuilder and house dimensions.
// Scene units are metres. Real ICF sizes are converted below so blocks read at true scale.

const COURSE_H = 0.4064;      // one 16" course
const BLOCK_L = 1.2192;       // one 48" block
const FOAM_T = 0.0635;        // 2.5" EPS panel on each face
const CORE_T = 0.2032;        // 8" concrete core
const ICF_T = CORE_T + FOAM_T * 2;   // 13" overall
const WEB_SPACING = 0.2032;   // plastic webs every 8"
const REBAR_D = 0.016;        // #5 bar
const REBAR_SPACING = 0.3048; // vertical bars 12" o.c.
const REBAR_PROUD = 0.6096;   // bars stand 2 ft above each pour
const FOOTING_W = ICF_T + 2 * 0.3048; // footing bag runs 12" past each wall face
const FOOTING_H = 0.4064;     // 16" fabric footing bag
const TRENCH_W = 1.2192;      // 4' x 4' trench centred on the wall lines
const TRENCH_D = 1.2192;
const ICF_BASE = -TRENCH_D + FOOTING_H;  // footing top, 2 courses below grade (y = 0)
const BRACE_SPACING = 1.8;    // alignment bracing every ~6 ft on the inside face
const TRUSS_SPACING = 0.6096; // 2x4 floor trusses 24" o.c.
const TRUSS_D = 0.3556;       // 14" deep floor truss
const PLY_T = 0.019;          // 3/4" floor sheathing
const TRUSS_TOP = lowerTop - PLY_T;

// Course heights from the footing up, as multiples of a 16" course. The foundation pour stops
// after 4 (2 above grade); the half course comes in the 1.5 stacked after backfill.
// 9.5 courses in all reach the second-floor line at lowerTop; the upper storey adds 10 more,
// cut down to the shed-roof slope.
const COURSE_PLAN = [1, 1, 1, 1, 1, 0.5, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1];
const FOUNDATION_COURSES = 4;
const LOWER_COURSES = 10;
const ALL_COURSES = COURSE_PLAN.length;

function courseY(c) {
    return ICF_BASE + COURSE_PLAN.slice(0, c).reduce((a, b) => a + b, 0) * COURSE_H;
}

const foundationTop = courseY(FOUNDATION_COURSES);
const floorLine = courseY(LOWER_COURSES);

// --- Materials ---
// EPS block face: off-white foam with web flange marks every 8" and dark seams at the block ends.
// One canvas = one 48" x 16" face; repeat.y = 3 maps it onto GeoBuilder's square UV tile.
function makeFoamTexture() {
    const c = document.createElement("canvas");
    c.width = 384;
    c.height = 128;
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#e7e3d8";
    ctx.fillRect(0, 0, c.width, c.height);
    // bead speckle
    for (let i = 0; i < 1400; i += 1) {
        ctx.fillStyle = i % 2 ? "rgba(255,255,255,0.35)" : "rgba(120,110,95,0.08)";
        ctx.fillRect((i * 53) % 384, (i * 29 + (i >> 4)) % 128, 2, 2);
    }
    // web flanges (furring strips) every 8" = 64 px
    for (let x = 32; x < c.width; x += 64) {
        ctx.fillStyle = "rgba(140,130,115,0.24)";
        ctx.fillRect(x - 6, 0, 12, c.height);
        ctx.fillStyle = "rgba(90,85,75,0.4)";
        ctx.fillRect(x - 1, 8, 2, 10);
    }
    // interlock teeth along the top, course seam at the bottom, block-end seams
    ctx.fillStyle = "rgba(80,75,65,0.75)";
    ctx.fillRect(0, 0, c.width, 4);
    ctx.fillRect(0, c.height - 3, c.width, 3);
    ctx.fillRect(0, 0, 4, c.height);
    ctx.fillRect(c.width - 4, 0, 4, c.height);
    ctx.fillStyle = "rgba(80,75,65,0.35)";
    for (let x = 0; x < c.width; x += 16) {
        ctx.fillRect(x, 4, 8, 3);
    }
    const tex = repeatTex(c);
    tex.repeat.set(1, 3);
    return tex;
}

const foamMat = new THREE.MeshStandardMaterial({ map: makeFoamTexture(), roughness: 0.95, metalness: 0 });
const lavenderFoamMat = new THREE.MeshStandardMaterial({ map: foamMat.map, color: 0x9c98e6, roughness: 0.9, metalness: 0 });
const webMat = new THREE.MeshStandardMaterial({ color: 0x3f4f5e, roughness: 0.6, metalness: 0.05 });
const rebarMat = new THREE.MeshStandardMaterial({ color: 0x5c4434, roughness: 0.7, metalness: 0.5 });
const buckMat = new THREE.MeshStandardMaterial({ color: 0xa79c6c, roughness: 0.85, metalness: 0.02 }); // pressure-treated
const braceMat = new THREE.MeshStandardMaterial({ color: 0x9aa0a6, roughness: 0.45, metalness: 0.7 });
const plankMat = new THREE.MeshStandardMaterial({ color: 0xb8996a, roughness: 0.85, metalness: 0.02 });
const footingMat = new THREE.MeshStandardMaterial({ color: 0xa9a49b, roughness: 0.9 });
const trenchMat = new THREE.MeshStandardMaterial({ color: 0x54473a, roughness: 1 });  // fresh-cut soil
const backfillMat = new THREE.MeshStandardMaterial({ color: 0x665846, roughness: 1 });
const palletMat = new THREE.MeshStandardMaterial({ color: 0x9c7e55, roughness: 0.9 });
const pourMat = new THREE.MeshStandardMaterial({ color: 0x9a968e, roughness: 0.95 });
const wetConcreteMat = new THREE.MeshStandardMaterial({ color: 0x7a766f, roughness: 0.6 });
const hangerMat = new THREE.MeshStandardMaterial({ color: 0xc3c7cb, roughness: 0.35, metalness: 0.8 });
const lumberMat = new THREE.MeshStandardMaterial({ color: 0xd4bb8a, roughness: 0.85, metalness: 0.02 });
const truckRedMat = new THREE.MeshStandardMaterial({ color: 0xb3362a, roughness: 0.5, metalness: 0.3 });
const boomMat = new THREE.MeshStandardMaterial({ color: 0xe4e1d8, roughness: 0.5, metalness: 0.4 });
const darkMetalMat = new THREE.MeshStandardMaterial({ color: 0x2a2c30, roughness: 0.6, metalness: 0.5 });
const tireMat = new THREE.MeshStandardMaterial({ color: 0x151515, roughness: 0.9 });
const hoseMat = new THREE.MeshStandardMaterial({ color: 0x1b1b1b, roughness: 0.7 });
const vibratorMat = new THREE.MeshStandardMaterial({ color: 0xd9a21b, roughness: 0.5, metalness: 0.3 });
const baseGravelMat = (() => {
    const tex = gravelMat.map.clone();
    tex.needsUpdate = true;
    tex.repeat.set(W / 1.6, D / 1.6);
    return new THREE.MeshStandardMaterial({ map: tex, roughness: 1, metalness: 0 });
})();
// Siding materials for GeoBuilder boxes, whose UVs run in metres
const sidingCedarMat = cedarMat(1, 1);
const sidingCorrMat = (() => {
    const tex = corrTex.clone();
    tex.needsUpdate = true;
    tex.repeat.set(2, 1);
    return new THREE.MeshStandardMaterial({ map: tex, roughness: 0.5, metalness: 0.45 });
})();

// --- Wall layout ---
// Each wall runs along one axis on the house centre lines. s = position along the wall.
// Openings are rough openings [s0, s1, y0, y1] matching the finished house's doors and windows.
// Below grade the wall is continuous; door and garage gaps start at grade.
// Rafter pockets at the top of the front wall let the six roof timbers run through to their tails.
const RAFTER_W = 0.26;
const RAFTER_H = 0.5;
const rafterXs = Array.from({ length: 6 }, (_, i) => -HALF_W + 0.3 + ((W - 0.6) / 5) * i);
const roofUnderY = (z) => topFront + (z - HALF_D) * slope;   // underside of the roof deck

const icfWalls = [
    {   // front (+Z): entry door, two small windows; upper window
        axis: "x", fixed: HALF_D, half: HALF_W, out: 1,
        openings: [
            [sdX0 - 0.05, sdX1 + 0.05, 0, BASE_H + sdOpenH + 0.05, "door"],
            [-2.3 - 0.33, -2.3 + 0.33, 1.95 - 0.33, 1.95 + 0.33, "window"],
            [2.3 - 0.33, 2.3 + 0.33, 1.95 - 0.33, 1.95 + 0.33, "window"],
            [2.85 - 0.43, 2.85 + 0.43, 4.85 - 0.8, 4.85 + 0.8, "window"],
            ...rafterXs.map((x) => [x - RAFTER_W / 2 - 0.02, x + RAFTER_W / 2 + 0.02, topFront - RAFTER_H - 0.1, topFront + 0.3, "pocket"])
        ]
    },
    {   // back (-Z): upper windows only (backFacade is mirrored, so local x -> world -x)
        axis: "x", fixed: -HALF_D, half: HALF_W, out: -1,
        openings: [
            [-0.7 - 0.36, -0.7 + 0.36, 4.45 - 0.36, 4.45 + 0.36, "window"],
            [-1.5 - 0.36, -1.5 + 0.36, 4.45 - 0.36, 4.45 + 0.36, "window"],
            [-3.0 - 0.35, -3.0 + 0.35, 4.4 - 0.51, 4.4 + 0.51, "window"]
        ]
    },
    {   // deck side (+X): small window low, slider and windows upstairs (sideFacade local x -> world -z)
        axis: "z", fixed: HALF_W, half: HALF_D, out: 1,
        openings: [
            [-2.0 - 0.31, -2.0 + 0.31, 1.85 - 0.28, 1.85 + 0.28, "window"],
            [slidingDoorZ - 0.93, slidingDoorZ + 0.93, lowerTop, lowerTop + 2.2, "slider"],
            [0.3 - 0.56, 0.3 + 0.56, 4.6 - 0.56, 4.6 + 0.56, "window"],
            [2.1 - 0.28, 2.1 + 0.28, 4.8 - 0.68, 4.8 + 0.68, "window"]
        ]
    },
    {   // garage side (-X): garage door, upper windows (garageFacade local x -> world +z)
        axis: "z", fixed: -HALF_W, half: HALF_D, out: -1,
        openings: [
            [gZ0, gZ1, 0, gTop, "garage"],
            [-2.05 - 0.36, -2.05 + 0.36, 5.05 - 0.36, 5.05 + 0.36, "window"],
            [-1.25 - 0.36, -1.25 + 0.36, 5.05 - 0.36, 5.05 + 0.36, "window"],
            [2.15 - 0.28, 2.15 + 0.28, 4.8 - 0.68, 4.8 + 0.68, "window"]
        ]
    }
];
const framedOpenings = (wall) => wall.openings.filter((o) => o[4] !== "pocket");

// Height of the finished wall top: flat front and back, side walls following the roof slope
function wallTopAt(wall, s) {
    if (wall.axis === "x") {
        return wall.out > 0 ? topFront : topBack;
    }
    return topBack + (s + HALF_D) * slope;
}

// Box in wall coordinates: s along the wall, off across it (+ = outward), y up
function wallBox(b, wall, s0, s1, y0, y1, off, thick) {
    const len = s1 - s0;
    const sm = (s0 + s1) / 2;
    const ym = (y0 + y1) / 2;
    const across = wall.fixed + wall.out * off;
    if (wall.axis === "x") {
        b.box(len, y1 - y0, thick, sm, ym, across);
    } else {
        b.box(thick, y1 - y0, len, across, ym, sm);
    }
}

// Quad wound to face along n, whichever order the corners come in
function orientedQuad(b, p0, p1, p2, p3, n, uvs) {
    const facing = new THREE.Vector3().subVectors(p1, p0).cross(new THREE.Vector3().subVectors(p2, p0)).dot(n);
    if (facing >= 0) {
        b.quad(p0, p1, p2, p3, n, uvs);
    } else {
        b.quad(p3, p2, p1, p0, n, [uvs[3], uvs[2], uvs[1], uvs[0]]);
    }
}

// Like wallBox, but the top runs from t0 at s0 to t1 at s1 (blocks cut to the roof slope)
function slopedWallBox(b, wall, s0, s1, y0, t0, t1, off, thick) {
    if (Math.abs(t0 - t1) < 1e-4) {
        wallBox(b, wall, s0, s1, y0, t0, off, thick);
        return;
    }
    const P = (s, y, o) => (wall.axis === "x"
        ? new THREE.Vector3(s, y, wall.fixed + wall.out * o)
        : new THREE.Vector3(wall.fixed + wall.out * o, y, s));
    const oa = off - thick / 2;
    const ob = off + thick / 2;
    const sv = wall.axis === "x" ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 0, 1);
    const ov = wall.axis === "x" ? new THREE.Vector3(0, 0, wall.out) : new THREE.Vector3(wall.out, 0, 0);
    const len = s1 - s0;
    [[ob, ov], [oa, ov.clone().negate()]].forEach(([o, n]) => {
        orientedQuad(b, P(s0, y0, o), P(s1, y0, o), P(s1, t1, o), P(s0, t0, o), n, [[0, 0], [len, 0], [len, t1 - y0], [0, t0 - y0]]);
    });
    [[s0, t0, sv.clone().negate()], [s1, t1, sv]].forEach(([s, t, n]) => {
        orientedQuad(b, P(s, y0, oa), P(s, y0, ob), P(s, t, ob), P(s, t, oa), n, [[0, 0], [thick, 0], [thick, t - y0], [0, t - y0]]);
    });
    orientedQuad(b, P(s0, y0, oa), P(s1, y0, oa), P(s1, y0, ob), P(s0, y0, ob), new THREE.Vector3(0, -1, 0), [[0, 0], [len, 0], [len, thick], [0, thick]]);
    const along = new THREE.Vector3().subVectors(P(s1, t1, oa), P(s0, t0, oa));
    const up = along.clone().cross(ov).normalize();
    if (up.y < 0) {
        up.negate();
    }
    const tl = along.length();
    orientedQuad(b, P(s0, t0, oa), P(s1, t1, oa), P(s1, t1, ob), P(s0, t0, ob), up, [[0, 0], [tl, 0], [tl, thick], [0, thick]]);
}

// Cut a hole out of a rectangle; returns the pieces left over (left, right, below, above)
function subtractRect(r, h) {
    const [s0, s1, y0, y1] = r;
    const [hs0, hs1, hy0, hy1] = h;
    if (hs1 <= s0 || hs0 >= s1 || hy1 <= y0 || hy0 >= y1) {
        return [r];
    }
    const out = [];
    if (hs0 > s0) out.push([s0, hs0, y0, y1]);
    if (hs1 < s1) out.push([hs1, s1, y0, y1]);
    const ms0 = Math.max(s0, hs0);
    const ms1 = Math.min(s1, hs1);
    if (hy0 > y0) out.push([ms0, ms1, y0, hy0]);
    if (hy1 < y1) out.push([ms0, ms1, hy1, y1]);
    return out;
}

function cutHoles(rects, holes) {
    return holes.reduce((acc, h) => acc.flatMap((r) => subtractRect(r, h)), rects);
}

function cutOpenings(rects, wall) {
    return cutHoles(rects, wall.openings);
}

// Rafter pockets don't count: nothing is framed or braced around them
function insideOpening(wall, s, y0, y1, pad = 0) {
    return framedOpenings(wall).some(([a, b, oy0, oy1]) => s > a - pad && s < b + pad && oy0 < y1 && oy1 > y0);
}

// Clip a wall piece to the roof slope. Returns [s0, s1, t0, t1] or null if nothing is left.
function clipToSlope(wall, s0, s1, y0, y1) {
    let a = s0;
    if (wall.axis === "z" && wallTopAt(wall, a) < y0) {
        a = (y0 - topBack) / slope - HALF_D;   // where the slope crosses the piece's bottom
    }
    const t0 = Math.min(y1, wallTopAt(wall, a));
    const t1 = Math.min(y1, wallTopAt(wall, s1));
    if (s1 - a < 0.02 || Math.max(t0, t1) - y0 < 0.01) {
        return null;
    }
    return [a, s1, Math.max(y0 + 0.002, t0), t1];
}

// One course of individual blocks on every wall. Corners reverse each course (running bond):
// on even courses the X walls run through the corners, on odd courses the Z walls do,
// and odd courses start with a half block so seams never line up.
// keep(wall, s) can leave blocks out to show a course part way through being laid,
// cut(wall, outer) adds extra holes to one face, and sloped trims blocks to the roof line.
function addCourse(outerB, innerB, c, keep, cut, sloped) {
    const y0 = courseY(c);
    const y1 = courseY(c + 1);
    const panelOff = CORE_T / 2 + FOAM_T / 2;
    const JOINT = 0.004;
    icfWalls.forEach((wall) => {
        const owner = (wall.axis === "x") === (c % 2 === 0);
        const outerExt = owner ? wall.half + ICF_T / 2 : wall.half + ICF_T / 2 - FOAM_T;
        const innerExt = owner ? wall.half + ICF_T / 2 - FOAM_T : wall.half - ICF_T / 2;
        const seams = [-outerExt];
        let s = -outerExt + (c % 2 ? BLOCK_L / 2 : BLOCK_L);
        while (s < outerExt - 0.05) {
            seams.push(s);
            s += BLOCK_L;
        }
        seams.push(outerExt);
        [[outerExt, panelOff, outerB, true], [innerExt, -panelOff, innerB, false]].forEach(([ext, off, b, outer]) => {
            const holes = wall.openings.concat(cut ? cut(wall, outer) : []);
            for (let i = 0; i < seams.length - 1; i += 1) {
                const a = Math.max(seams[i], -ext);
                const e = Math.min(seams[i + 1], ext);
                if (e - a < 0.02 || !keep(wall, (seams[i] + seams[i + 1]) / 2)) {
                    continue;
                }
                cutHoles([[a, e, y0, y1]], holes).forEach(([p0, p1, q0, q1]) => {
                    if (p1 - p0 <= 0.01 || q1 - q0 <= 0.01) {
                        return;
                    }
                    const s0 = p0 + JOINT / 2;
                    const s1 = p1 - JOINT / 2;
                    const top = q1 - JOINT;
                    if (!sloped) {
                        wallBox(b, wall, s0, s1, q0, top, off, FOAM_T);
                        return;
                    }
                    const clip = clipToSlope(wall, s0, s1, q0, top);
                    if (clip) {
                        slopedWallBox(b, wall, clip[0], clip[1], q0, clip[2], clip[3], off, FOAM_T);
                    }
                });
            }
        });
    });
}

// Courses c0..c1-1 as two meshes (outer and inner foam). Plain stacks are cached and their
// geometry shared, since most stages show the same finished walls.
const courseGeoCache = new Map();
function buildCourses(c0, c1, opts = {}) {
    const { keep = null, cut = null, outerMat = foamMat, innerMat = foamMat } = opts;
    const sloped = c1 > LOWER_COURSES;
    const key = keep || cut ? null : `${c0}:${c1}`;
    let geos = key ? courseGeoCache.get(key) : null;
    if (!geos) {
        const ob = new GeoBuilder();
        const ib = new GeoBuilder();
        for (let c = c0; c < c1; c += 1) {
            addCourse(ob, ib, c, keep || (() => true), cut, sloped);
        }
        geos = [ob.idx.length ? ob.build() : null, ib.idx.length ? ib.build() : null];
        if (key) {
            courseGeoCache.set(key, geos);
        }
    }
    const g = new THREE.Group();
    [[geos[0], outerMat], [geos[1], innerMat]].forEach(([geo, mat]) => {
        if (geo) {
            const m = new THREE.Mesh(geo, mat);
            m.castShadow = true;
            m.receiveShadow = true;
            g.add(m);
        }
    });
    return g;
}

function buildCourse(c, keep = null) {
    return buildCourses(c, c + 1, { keep });
}

// Plastic webs across the open core of the top course
function buildWebs(courses) {
    const top = courseY(courses);
    const wb = new GeoBuilder();
    icfWalls.forEach((wall) => {
        const ext = wall.half + ICF_T / 2 - FOAM_T;
        for (let s = -ext + WEB_SPACING / 2; s < ext; s += WEB_SPACING) {
            if (!insideOpening(wall, s, top - 0.1, top)) {
                wallBox(wb, wall, s - 0.012, s + 0.012, top - 0.035, top - 0.005, 0, CORE_T);
            }
        }
    });
    const g = new THREE.Group();
    wb.mesh(webMat, g);
    return g;
}

// Vertical #5 bars 12" o.c. running y0..y1, left out of openings in that range,
// with two extra bars each side of those openings. Horizontal rebar is deliberately not drawn.
function buildVerticals(y0, y1) {
    const rb = new GeoBuilder();
    icfWalls.forEach((wall) => {
        const verticals = [];
        for (let s = -wall.half + 0.2; s < wall.half - 0.1; s += REBAR_SPACING) {
            if (!insideOpening(wall, s, y0, y1, 0.08)) {
                verticals.push(s);
            }
        }
        framedOpenings(wall).forEach(([a, b, oy0, oy1]) => {
            if (oy0 < y1 && oy1 > y0) {
                [a - 0.1, a - 0.2, b + 0.1, b + 0.2].forEach((sv) => {
                    if (!insideOpening(wall, sv, y0, y1)) {
                        verticals.push(sv);
                    }
                });
            }
        });
        verticals.forEach((sv) => {
            wallBox(rb, wall, sv - REBAR_D / 2, sv + REBAR_D / 2, y0, y1, -0.03, REBAR_D);
        });
    });
    const g = new THREE.Group();
    rb.mesh(rebarMat, g);
    return g;
}

// Webs on the top course plus the vertical bars standing 2 ft above it
function buildTopSteel(courses) {
    const g = new THREE.Group();
    g.add(buildWebs(courses));
    g.add(buildVerticals(ICF_BASE - 0.15, courseY(courses) + REBAR_PROUD));
    return g;
}

// Pressure-treated bucks: windows are full frames, doors are two sides and a top,
// all set as pre-built units once the wall reaches their sill, with spreaders every ~24".
// Openings with sills in [fromY, toY) are framed; clipTop cuts door bucks down to plain
// end forms while the wall is still short of their header.
function buildBucks(fromY, toY, clipTop = Infinity) {
    const bb = new GeoBuilder();
    const T = 0.038;
    icfWalls.forEach((wall) => {
        framedOpenings(wall).forEach(([a, b, y0, y1, kind]) => {
            if (y0 < fromY - 0.01 || y0 >= toY) {
                return;
            }
            const top = Math.min(y1, clipTop);
            wallBox(bb, wall, a, a + T, y0, top, 0, ICF_T);
            wallBox(bb, wall, b - T, b, y0, top, 0, ICF_T);
            if (y1 <= clipTop) {
                wallBox(bb, wall, a, b, y1 - T, y1, 0, ICF_T);
            }
            if (kind === "window") {
                wallBox(bb, wall, a, b, y0, y0 + T, 0, ICF_T);
            }
            for (let y = y0 + 0.6; y < top - 0.3; y += 0.6) {
                wallBox(bb, wall, a + T, b - T, y, y + 0.09, -ICF_T / 2 + 0.02, 0.038);
            }
        });
    });
    const g = new THREE.Group();
    bb.mesh(buckMat, g);
    return g;
}

// Alignment bracing on the inside face: strongback, kicker to a stake, work platform and guard rail.
// base: where the strongbacks stand. kickBase: height of the ground or deck the kickers stake to.
// top(wall, s): strongback top. range: wall heights to keep clear of openings.
function buildBracing(opts = {}) {
    const {
        base = 0,
        kickBase = base,
        top = () => lowerTop + 0.35,
        kickTop = kickBase + 2.3,
        kickRun = 1.6,
        deckY = kickBase + 1.3,
        platform = true,
        range = [0, floorLine]
    } = opts;
    const sb = new GeoBuilder();
    const pb = new GeoBuilder();
    const faceOff = -(ICF_T / 2 + 0.03);
    const lo = kickBase + 0.15;
    const rise = kickTop - lo;
    const kickLen = Math.hypot(kickRun, rise);
    icfWalls.forEach((wall) => {
        const span = wall.half * 2 - 1.0;
        const n = Math.max(2, Math.ceil(span / BRACE_SPACING) + 1);
        for (let i = 0; i < n; i += 1) {
            const s = -span / 2 + (span / (n - 1)) * i;
            if (insideOpening(wall, s, range[0], range[1], 0.15)) {
                continue;
            }
            wallBox(sb, wall, s - 0.05, s + 0.05, base, top(wall, s), faceOff, 0.05);
            // kicker from the strongback down to a stake inside the footprint
            const midOff = faceOff - kickRun / 2;
            const midY = (kickTop + lo) / 2;
            const across = wall.fixed + wall.out * midOff;
            if (wall.axis === "x") {
                sb.box(0.05, 0.05, kickLen, s, midY, across, Math.atan2(-rise, wall.out * kickRun), 0, 0);
            } else {
                sb.box(kickLen, 0.05, 0.05, across, midY, s, 0, 0, Math.atan2(rise, wall.out * kickRun));
            }
            if (platform) {
                // platform bracket and guard-rail post
                wallBox(sb, wall, s - 0.025, s + 0.025, deckY - 0.05, deckY, faceOff - 0.35, 0.62);
                wallBox(sb, wall, s - 0.025, s + 0.025, deckY, deckY + 1.0, faceOff - 0.64, 0.04);
            }
        }
        if (platform) {
            // planks and guard rail run the length of the wall
            wallBox(pb, wall, -wall.half + 0.35, wall.half - 0.35, deckY, deckY + 0.05, faceOff - 0.35, 0.5);
            wallBox(pb, wall, -wall.half + 0.35, wall.half - 0.35, deckY + 0.92, deckY + 1.0, faceOff - 0.66, 0.03);
        }
    });
    const g = new THREE.Group();
    sb.mesh(braceMat, g);
    pb.mesh(plankMat, g);
    return g;
}

const lowerBracing = (deckY) => buildBracing({ base: ICF_BASE, kickBase: 0, deckY });
const upperBracing = () => buildBracing({
    base: floorLine,
    top: (wall, s) => wallTopAt(wall, s) + 0.35,
    range: [floorLine, topFront + 0.4]
});

// Struck concrete showing at the top of a pour between the foam faces. Each wall is filled
// from y0 up to top (or the roof slope for the upper storey), stopping under openings.
function buildPourTop(y0, top, sloped = false) {
    const b = new GeoBuilder();
    icfWalls.forEach((wall) => {
        const ext = wall.half + CORE_T / 2;
        const wallTop = sloped ? Math.max(wallTopAt(wall, -ext), wallTopAt(wall, ext)) : top;
        cutOpenings([[-ext, ext, y0, wallTop]], wall).forEach(([p0, p1, q0, q1]) => {
            if (p1 - p0 < 0.02) {
                return;
            }
            if (sloped && q1 >= wallTop - 1e-6) {
                const clip = clipToSlope(wall, p0, p1, q0, q1);
                if (clip) {
                    const bottom = Math.min(clip[2], clip[3]) - 0.03;
                    slopedWallBox(b, wall, clip[0], clip[1], bottom, clip[2] - 0.01, clip[3] - 0.01, 0, CORE_T - 0.004);
                }
                return;
            }
            wallBox(b, wall, p0, p1, q1 - 0.03, q1 - 0.01, 0, CORE_T - 0.004);
        });
    });
    const g = new THREE.Group();
    b.mesh(pourMat, g);
    return g;
}

// Fabric footing bag: concrete-filled fabric that slumps into a flat bottom, bulging sides
// and a narrower top. One extrusion per wall, overlapping at the corners like the real bag.
function footingProfile() {
    const w = FOOTING_W / 2;
    const h = FOOTING_H;
    const shape = new THREE.Shape();
    shape.moveTo(-w + 0.1, 0);
    shape.lineTo(w - 0.1, 0);
    shape.quadraticCurveTo(w + 0.05, h * 0.45, w - 0.08, h);
    shape.lineTo(-w + 0.08, h);
    shape.quadraticCurveTo(-w - 0.05, h * 0.45, -w + 0.1, 0);
    return shape;
}

function buildFooting() {
    const g = new THREE.Group();
    const profile = footingProfile();
    icfWalls.forEach((wall) => {
        const ext = wall.half + FOOTING_W / 2;
        const geo = new THREE.ExtrudeGeometry(profile, { depth: ext * 2, bevelEnabled: false, curveSegments: 6 });
        const mesh = new THREE.Mesh(geo, footingMat);
        if (wall.axis === "x") {
            mesh.rotation.y = Math.PI / 2;   // extrusion runs along world x
            mesh.position.set(-ext, ICF_BASE - FOOTING_H, wall.fixed);
        } else {
            mesh.position.set(wall.fixed, ICF_BASE - FOOTING_H, -ext);
        }
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        g.add(mesh);
    });
    return g;
}

// Compacted gravel base inside the footprint, waiting for the slab
function buildGravelBase() {
    const g = new THREE.Group();
    slab(baseGravelMat, W - ICF_T, 0.1, D - ICF_T, 0, 0.05, 0, g);
    return g;
}

// Ground-floor slab poured over the gravel, flush with the finished floor
function buildSlab() {
    const g = new THREE.Group();
    slab(slabMat, W - ICF_T - 0.01, BASE_H, D - ICF_T - 0.01, 0, 0.1 + BASE_H / 2, 0, g);
    return g;
}

// The pad in house3d.js is one solid box, so the trench stages swap in the same ground
// built around a 4' x 4' trench. Ground pieces are pickable but don't link anywhere.
function buildTrenchGround(withSpoil = true) {
    const g = new THREE.Group();
    const b = new GeoBuilder();
    const floor = new GeoBuilder();
    const bottom = -12;
    const ox = HALF_W + TRENCH_W / 2;
    const oz = HALF_D + TRENCH_W / 2;
    const ix = HALF_W - TRENCH_W / 2;
    const iz = HALF_D - TRENCH_W / 2;
    const padX0 = padEdgeX;
    const padX1 = padEdgeX + 90;
    const padZ0 = -70;
    const block = (bld, x0, x1, z0, z1, top) => bld.box(x1 - x0, top - bottom, z1 - z0, (x0 + x1) / 2, (top + bottom) / 2, (z0 + z1) / 2);
    block(b, padX0, -ox, padZ0, padEdgeZ, 0);
    block(b, ox, padX1, padZ0, padEdgeZ, 0);
    block(b, -ox, ox, padZ0, -oz, 0);
    block(b, -ox, ox, oz, padEdgeZ, 0);
    block(b, -ix, ix, -iz, iz, 0);
    block(floor, -ox, ox, -oz, oz, -TRENCH_D);
    b.mesh(dirtMat, g, false);
    floor.mesh(trenchMat, g, false);
    // darker freshly cut faces lining both sides of the trench
    const cut = new GeoBuilder();
    const ym = -TRENCH_D / 2;
    const e = 0.004;
    [[ox, oz], [ix, iz]].forEach(([hx, hz], inner) => {
        const k = inner ? e : -e;   // sit just inside the trench
        cut.box(hx * 2, TRENCH_D, 0.01, 0, ym, hz + k);
        cut.box(hx * 2, TRENCH_D, 0.01, 0, ym, -hz - k);
        cut.box(0.01, TRENCH_D, hz * 2, hx + k, ym, 0);
        cut.box(0.01, TRENCH_D, hz * 2, -hx - k, ym, 0);
    });
    cut.mesh(trenchMat, g, false);
    if (withSpoil) {
        // spoil pile from the dig, waiting to go back in as backfill
        const spoil = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 10), bankMat);
        spoil.scale.set(1.5, 0.95, 3.4);
        spoil.position.set(ox + 2.6, -0.1, -0.6);
        spoil.castShadow = true;
        spoil.receiveShadow = true;
        g.add(spoil);
    }
    markGround(g);
    return g;
}

function markGround(g) {
    g.traverse((child) => {
        child.userData.isGround = true;
    });
    return g;
}

// Freshly backfilled strip over the old trench, a shade darker than the settled pad
function buildBackfill() {
    const b = new GeoBuilder();
    const ox = HALF_W + TRENCH_W / 2;
    const oz = HALF_D + TRENCH_W / 2;
    const y = 0.006;
    b.box(ox * 2, 0.01, TRENCH_W, 0, y, HALF_D);
    b.box(ox * 2, 0.01, TRENCH_W, 0, y, -HALF_D);
    b.box(TRENCH_W, 0.01, oz * 2 - TRENCH_W * 2, HALF_W, y, 0);
    b.box(TRENCH_W, 0.01, oz * 2 - TRENCH_W * 2, -HALF_W, y, 0);
    const g = new THREE.Group();
    b.mesh(backfillMat, g, false);
    return markGround(g);
}

// #5 dowels cast into the footing, long enough to stand clear of the first two courses
// and lap with the wall's vertical bars. None in front of the garage door.
function buildDowels() {
    const b = new GeoBuilder();
    const garage = (wall, s) => wall.openings.some(([a, c, , , kind]) => kind === "garage" && s > a - 0.08 && s < c + 0.08);
    icfWalls.forEach((wall) => {
        for (let s = -wall.half + 0.2; s < wall.half - 0.1; s += REBAR_SPACING) {
            if (garage(wall, s)) {
                continue;
            }
            wallBox(b, wall, s - REBAR_D / 2, s + REBAR_D / 2, ICF_BASE - 0.15, ICF_BASE + 1.1, 0, REBAR_D);
        }
    });
    const g = new THREE.Group();
    b.mesh(rebarMat, g);
    return g;
}

// Pallet of blocks lying flat, two deep, `rows` high
function buildPallet(x, z, rows) {
    const g = new THREE.Group();
    const wood = new GeoBuilder();
    const foam = new GeoBuilder();
    wood.box(BLOCK_L + 0.05, 0.12, ICF_T * 2 + 0.08, x, 0.08, z);
    for (let r = 0; r < rows; r += 1) {
        [-1, 1].forEach((k) => {
            foam.box(BLOCK_L, COURSE_H, ICF_T, x, 0.14 + COURSE_H * (r + 0.5), z + k * (ICF_T / 2 + 0.005));
        });
    }
    wood.mesh(palletMat, g);
    foam.mesh(foamMat, g);
    return g;
}

function buildRebarBundle(x, z) {
    const b = new GeoBuilder();
    for (let i = 0; i < 7; i += 1) {
        b.box(6.1, REBAR_D, REBAR_D, x, 0.04 + (i % 2) * 0.017, z + i * 0.022);
    }
    const g = new THREE.Group();
    b.mesh(rebarMat, g);
    return g;
}

// --- Pump truck ---
// Mesh stretched between two points: geo is 1 unit long along +z
function stick(parent, geo, mat, p0, p1) {
    const m = new THREE.Mesh(geo, mat);
    m.scale.z = p0.distanceTo(p1);
    m.position.copy(p0).add(p1).multiplyScalar(0.5);
    parent.add(m);
    m.lookAt(p1);
    m.castShadow = true;
    return m;
}

const boomGeo = new THREE.BoxGeometry(0.4, 0.46, 1);
const hoseGeo = new THREE.CylinderGeometry(0.08, 0.08, 1, 10).rotateX(Math.PI / 2);
const thinHoseGeo = new THREE.CylinderGeometry(0.025, 0.025, 1, 8).rotateX(Math.PI / 2);

// Truck built along local x with the cab at -x, then parked at (cx, cz) turned by rotY.
// The boom folds up from the turret behind the cab and reaches over to the target wall,
// where the end hose drops into the core.
const TURRET_LOCAL = new THREE.Vector3(-2.4, 2.75, 0);

function buildPumpTruck(cx, cz, rotY) {
    const g = new THREE.Group();
    const body = new GeoBuilder();
    const red = new GeoBuilder();
    const dark = new GeoBuilder();
    dark.box(9.2, 0.35, 1.0, 0, 0.95, 0);                 // frame rails
    body.box(6.6, 0.9, 2.3, 1.2, 1.55, 0);                // pump body and boom rest
    red.box(2.0, 2.1, 2.4, -4.1, 1.95, 0);                // cab
    dark.box(0.05, 0.75, 2.1, -5.11, 2.4, 0);             // windshield
    red.box(1.3, 0.9, 1.9, 4.3, 1.5, 0);                  // hopper
    dark.box(1.1, 0.75, 1.1, TURRET_LOCAL.x, 2.35, 0);    // turret
    [-1.8, 3.2].forEach((ox) => {
        [-1, 1].forEach((k) => {
            dark.box(0.26, 0.26, 1.9, ox, 1.0, k * 2.1);
            dark.box(0.18, 1.0, 0.18, ox, 0.55, k * 2.95);
            dark.box(0.6, 0.1, 0.6, ox, 0.05, k * 2.95);
        });
    });
    body.mesh(boomMat, g);
    red.mesh(truckRedMat, g);
    dark.mesh(darkMetalMat, g);
    const wheelGeo = new THREE.CylinderGeometry(0.5, 0.5, 0.36, 16).rotateX(Math.PI / 2);
    [-3.9, 1.0, 2.3, 3.6].forEach((wx) => {
        [-1, 1].forEach((k) => {
            const w = new THREE.Mesh(wheelGeo, tireMat);
            w.position.set(wx, 0.5, k * 1.05);
            w.castShadow = true;
            g.add(w);
        });
    });
    g.position.set(cx, 0, cz);
    g.rotation.y = rotY;
    return g;
}

function buildBoom(cx, cz, rotY, target, hoseDrop = 1.4) {
    const g = new THREE.Group();
    const p0 = TURRET_LOCAL.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), rotY).add(new THREE.Vector3(cx, 0, cz));
    const p3 = new THREE.Vector3(target.x, target.y + hoseDrop + 0.5, target.z);
    const p1 = p0.clone().lerp(p3, 0.3).add(new THREE.Vector3(0, 4.6, 0));
    const p2 = p0.clone().lerp(p3, 0.72).add(new THREE.Vector3(0, 2.6, 0));
    const u = new THREE.Vector3(p3.x - p0.x, 0, p3.z - p0.z).normalize();
    const endA = p3.clone().addScaledVector(u, -0.3);
    const endB = p3.clone().addScaledVector(u, 0.3);
    stick(g, boomGeo, boomMat, p0, p1);
    stick(g, boomGeo, boomMat, p1, p2);
    stick(g, boomGeo, boomMat, p2, endA);
    // ram's-horn elbow turning the line back down, then the rubber end hose
    const elbow = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.09, 8, 16, Math.PI), darkMetalMat);
    elbow.position.copy(p3);
    elbow.rotation.y = Math.atan2(-u.z, u.x);
    elbow.castShadow = true;
    g.add(elbow);
    stick(g, hoseGeo, hoseMat, endB, new THREE.Vector3(endB.x, target.y + 0.15, endB.z));
    [p0, p1, p2].forEach((p) => {
        const joint = new THREE.Mesh(new THREE.SphereGeometry(0.3, 10, 8), darkMetalMat);
        joint.position.copy(p);
        g.add(joint);
    });
    return g;
}

// --- Floor framing ---
const innerHalfW = HALF_W - ICF_T / 2;
const innerHalfD = HALF_D - ICF_T / 2;
const trussXs = [];
for (let x = -innerHalfW + 0.12; x < innerHalfW - 0.05; x += TRUSS_SPACING) {
    trussXs.push(x);
}

// Metal hangers cut into the inside foam of the front and back walls, one at each end of
// every truss, sitting proud of the foam until the trusses drop in
function buildHangers() {
    const b = new GeoBuilder();
    [icfWalls[0], icfWalls[1]].forEach((wall) => {
        trussXs.forEach((x) => {
            const off = -ICF_T / 2 + FOAM_T / 2 + 0.004;
            wallBox(b, wall, x - 0.055, x - 0.045, TRUSS_TOP - TRUSS_D, TRUSS_TOP, off, FOAM_T + 0.008);
            wallBox(b, wall, x + 0.045, x + 0.055, TRUSS_TOP - TRUSS_D, TRUSS_TOP, off, FOAM_T + 0.008);
            wallBox(b, wall, x - 0.055, x + 0.055, TRUSS_TOP - TRUSS_D, TRUSS_TOP - TRUSS_D + 0.006, -ICF_T / 2 - 0.03, 0.08);
        });
    });
    const g = new THREE.Group();
    b.mesh(hangerMat, g);
    return g;
}

// 2x4 parallel-chord floor trusses spanning front to back between the hangers
function buildTrusses() {
    const b = new GeoBuilder();
    const z0 = -innerHalfD;
    const z1 = innerHalfD;
    const len = z1 - z0;
    const cw = 0.089;   // 2x4 laid flat
    const ch = 0.038;
    const webH = TRUSS_D - ch * 2;
    const panels = Math.round(len / 0.6);
    const pz = len / panels;
    const diag = Math.hypot(pz, webH);
    const ang = Math.atan2(webH, pz);
    trussXs.forEach((x) => {
        b.box(cw, ch, len, x, TRUSS_TOP - ch / 2, 0);
        b.box(cw, ch, len, x, TRUSS_TOP - TRUSS_D + ch / 2, 0);
        b.box(cw, webH, 0.089, x, TRUSS_TOP - TRUSS_D / 2, z0 + 0.045);
        b.box(cw, webH, 0.089, x, TRUSS_TOP - TRUSS_D / 2, z1 - 0.045);
        for (let i = 0; i < panels; i += 1) {
            b.box(0.06, 0.038, diag, x, TRUSS_TOP - TRUSS_D / 2, z0 + pz * (i + 0.5), i % 2 ? ang : -ang, 0, 0);
        }
    });
    const g = new THREE.Group();
    b.mesh(lumberMat, g);
    return g;
}

// One row of 4x8 sheets across the trusses, long side along x, joints staggered row to row
function buildSheathingRow(r) {
    const b = new GeoBuilder();
    const z0 = -innerHalfD + r * 1.2192;
    const z1 = Math.min(innerHalfD, z0 + 1.2192);
    if (z1 - z0 < 0.05) {
        return new THREE.Group();
    }
    let x = -innerHalfW - (r % 2 ? 1.2192 : 0);
    while (x < innerHalfW) {
        const a = Math.max(x, -innerHalfW);
        const e = Math.min(x + 2.4384, innerHalfW);
        // Leave the stair opening along the deck wall open
        const holeA = Math.max(a, innerStairX0);
        if (e - a > 0.05 && holeA < e && z1 > innerStairZ0) {
            if (holeA - a > 0.05) {
                b.box(holeA - a - 0.004, PLY_T, z1 - z0 - 0.004, (a + holeA) / 2, lowerTop - PLY_T / 2, (z0 + z1) / 2);
            }
            const zc = Math.min(z1, innerStairZ0);
            if (zc - z0 > 0.05) {
                b.box(e - holeA - 0.004, PLY_T, zc - z0 - 0.004, (holeA + e) / 2, lowerTop - PLY_T / 2, (z0 + zc) / 2);
            }
        } else if (e - a > 0.05) {
            b.box(e - a - 0.004, PLY_T, z1 - z0 - 0.004, (a + e) / 2, lowerTop - PLY_T / 2, (z0 + z1) / 2);
        }
        x += 2.4384;
    }
    const g = new THREE.Group();
    b.mesh(plyMat, g);
    return g;
}

const SHEET_ROWS = Math.ceil((innerHalfD * 2) / 1.2192);
function buildSheathing(rows = SHEET_ROWS) {
    const g = new THREE.Group();
    for (let r = 0; r < rows; r += 1) {
        g.add(buildSheathingRow(r));
    }
    return g;
}

// --- Roof ---
// Six big timbers from a ledger inside the low back wall, through pockets in the high front
// wall, ending in the exposed tails of the finished house
function buildRafters() {
    const b = new GeoBuilder();
    const z0 = -HALF_D + ICF_T / 2;
    const z1 = HALF_D + ovFront / 2 - 0.2 + (ovFront + 0.15) / 2;
    const zc = (z0 + z1) / 2;
    const len = (z1 - z0) / Math.cos(roofAngle);
    rafterXs.forEach((x) => {
        b.box(RAFTER_W, RAFTER_H, len, x, roofUnderY(zc) - 0.3, zc, -roofAngle, 0, 0);
    });
    b.box(W - ICF_T, 0.3, 0.1, 0, roofUnderY(z0) - 0.05 - RAFTER_H - 0.15, z0 + 0.05);   // ledger
    const g = new THREE.Group();
    b.mesh(timberMat, g);
    return g;
}

// Timber roof decking over the rafters, from the low eave up `share` of the roof
function buildRoofDeck(share) {
    const b = new GeoBuilder();
    const l = roofLen * share;
    const shift = (roofLen - l) / 2;   // keep the low edge where the full deck's is
    const cz = roofCZ - shift * Math.cos(roofAngle);
    const cy = roofCY + 0.01 - shift * Math.sin(roofAngle);
    b.box(roofW - 0.08, 0.05, l - 0.08, 0, cy, cz, -roofAngle, 0, 0);
    const g = new THREE.Group();
    b.mesh(timberMat, g);
    return g;
}

// New mesh sharing a finished-house mesh's geometry and material. Object3D.clone would also
// copy userData, which holds links back into the scene.
function copyMesh(src) {
    const m = new THREE.Mesh(src.geometry, src.material);
    m.position.copy(src.position);
    m.rotation.copy(src.rotation);
    m.scale.copy(src.scale);
    m.castShadow = src.castShadow;
    m.receiveShadow = src.receiveShadow;
    return m;
}

// Standing-seam metal and fascia: the finished house's roof pieces, minus solar and gutter
function buildRoofMetal() {
    const g = new THREE.Group();
    g.add(copyMesh(roofSlab));
    const f = new GeoBuilder();
    f.box(roofW, 0.34, 0.06, 0, topFront + ovFront * slope - 0.03, HALF_D + ovFront + 0.03);
    f.box(roofW, 0.14, 0.05, 0, topBack - 0.02, -HALF_D - 0.03);
    [-1, 1].forEach((s) => {
        f.box(0.06, 0.3, roofLen, s * (HALF_W + ovSide + 0.03), roofCY - 0.06, roofCZ, -roofAngle, 0, 0);
    });
    f.mesh(roofMetal, g);
    return g;
}

// --- Dry-in, cladding and deck ---
// Windows, doors and the garage door set in the bucks, toward the outside face
function buildWindowsAndDoors() {
    const g = new THREE.Group();
    const trim = new GeoBuilder();
    const glass = new GeoBuilder();
    const door = new GeoBuilder();
    const stem = new GeoBuilder();
    const face = ICF_T / 2;
    icfWalls.forEach((wall) => {
        framedOpenings(wall).forEach(([a, b, y0, y1, kind]) => {
            const T = 0.06;
            const frame = (fy0) => {
                wallBox(trim, wall, a - 0.03, a + T, fy0, y1 + 0.03, face, 0.05);
                wallBox(trim, wall, b - T, b + 0.03, fy0, y1 + 0.03, face, 0.05);
                wallBox(trim, wall, a - 0.03, b + 0.03, y1 - T, y1 + 0.03, face, 0.05);
            };
            if (kind === "window") {
                frame(y0 - 0.03);
                wallBox(trim, wall, a - 0.03, b + 0.03, y0 - 0.03, y0 + T, face, 0.05);
                wallBox(glass, wall, a + T, b - T, y0 + T, y1 - T, face - 0.05, 0.03);
            } else if (kind === "slider") {
                frame(y0);
                wallBox(trim, wall, a, b, y0, y0 + T, face, 0.05);
                wallBox(trim, wall, (a + b) / 2 - 0.04, (a + b) / 2 + 0.04, y0, y1, face, 0.05);
                wallBox(glass, wall, a + T, b - T, y0 + T, y1 - T, face - 0.05, 0.03);
            } else if (kind === "door") {
                frame(BASE_H);
                wallBox(door, wall, a + T, b - T, BASE_H, y1 - T, face - 0.04, 0.06);
                wallBox(stem, wall, a, b, 0, BASE_H, 0, ICF_T);
            } else if (kind === "garage") {
                frame(0);
                const h = y1 - T;
                const x = wall.fixed + wall.out * (face - 0.04);
                slab(garageDoorMat, 0.06, h, b - a - T * 2, x, h / 2, (a + b) / 2, g);
            }
        });
    });
    trim.mesh(trimMat, g);
    glass.mesh(glassMat, g, false);
    door.mesh(entryDoorMat, g);
    stem.mesh(concreteMat, g);
    return g;
}

// Corrugated wainscot and cedar lap siding over the foam, cut around the openings
function buildSiding(wallIndexes) {
    const corr = new GeoBuilder();
    const cedar = new GeoBuilder();
    const off = ICF_T / 2 + 0.012;
    const wainTop = BASE_H + WAINSCOT;
    wallIndexes.forEach((wi) => {
        const wall = icfWalls[wi];
        const ext = wall.half + ICF_T / 2 + 0.022;
        const top = Math.max(wallTopAt(wall, -ext), wallTopAt(wall, ext));
        cutHoles([[-ext, ext, 0, wainTop], [-ext, ext, wainTop, top]], framedOpenings(wall)).forEach(([p0, p1, q0, q1]) => {
            if (p1 - p0 < 0.01 || q1 - q0 < 0.01) {
                return;
            }
            if (q1 <= wainTop + 1e-6) {
                wallBox(corr, wall, p0, p1, q0, q1, off + 0.004, 0.02);
                return;
            }
            const clip = clipToSlope(wall, p0, p1, q0, q1);
            if (clip) {
                slopedWallBox(cedar, wall, clip[0], clip[1], q0, clip[2], clip[3], off, 0.02);
            }
        });
    });
    const g = new THREE.Group();
    corr.mesh(sidingCorrMat, g);
    cedar.mesh(sidingCedarMat, g);
    return g;
}

// Deck framing in deckGroup's local frame (deck surface at y = deckTop, grade at groundLocal)
function deckFrame() {
    const g = new THREE.Group();
    g.position.copy(deckGroup.position);
    return g;
}

function buildDeckPosts() {
    const g = deckFrame();
    const w = new GeoBuilder();
    const s = new GeoBuilder();
    const post = (x, z) => {
        const bottom = groundLocal + 0.55;
        const h = 1.15 - bottom;
        w.box(0.16, h, 0.16, x, bottom + h / 2, z);
        s.box(0.36, 0.55, 0.36, x, bottom - 0.275, z);
    };
    sidePostZs.forEach((z) => post(sidePostX, z));
    backPostXs.forEach((x) => post(x, backPostZ));
    post(landingPostX, landingZ0 + 0.1);
    post(landingPostX, landingZ1 - 0.1);
    // drop beams
    w.box(0.18, 0.24, sideLen - 0.3, deckX1 - 0.3, -0.25, sideMidZ - 0.15);
    w.box(backDeckW - 0.3, 0.24, 0.18, backMidX - 0.1, -0.25, deckZ1 + 0.3);
    w.mesh(woodMat, g);
    s.mesh(sonoMat, g);
    return g;
}

function buildDeckJoists() {
    const g = deckFrame();
    const w = new GeoBuilder();
    w.box(0.08, JOIST_H, HALF_D - deckZ0, deckX0 + 0.04, 0, (HALF_D + deckZ0) / 2);
    w.box(0.08, JOIST_H, sideLen, deckX1 - 0.04, 0, sideMidZ);
    w.box(deckOut, JOIST_H, 0.08, sideMidX, 0, deckFrontZ - 0.04);
    for (let z = deckFrontZ - 0.2; z > deckZ1 + 0.15; z -= JOIST_SPACING) {
        w.box(deckOut - 0.16, JOIST_H, 0.06, sideMidX, 0, z);
    }
    w.box(backDeckW, JOIST_H, 0.08, backMidX, 0, deckZ0 - 0.04);
    w.box(backDeckW, JOIST_H, 0.08, backMidX, 0, deckZ1 + 0.04);
    w.box(0.08, JOIST_H, backDeckOut, backDeckX0 + 0.04, 0, backMidZ);
    for (let x = backDeckX0 + 0.3; x < deckX1 - 0.1; x += JOIST_SPACING) {
        w.box(0.06, JOIST_H, backDeckOut - 0.16, x, 0, backMidZ);
    }
    w.box(landingOut, JOIST_H, landingW, landingCX, 0, landingZ);
    w.mesh(woodMat, g);
    return g;
}

// Garage portico timbers: stacked on the pad, then raised (the finished frame without its roof,
// pulled out to sit against the thicker ICF wall)
function buildPorticoStack(x, z) {
    const b = new GeoBuilder();
    for (let i = 0; i < 4; i += 1) {
        b.box(4.2, 0.26, 0.26, x, 0.13 + 0.27 * (i >> 1), z + (i % 2) * 0.3);
    }
    b.box(3.0, 0.3, 0.3, x - 0.4, 0.69, z + 0.15);
    b.box(3.0, 0.2, 0.2, x + 0.1, 0.94, z + 0.15);
    const g = new THREE.Group();
    b.mesh(trussMat, g);
    return g;
}

function buildPorticoFrame() {
    const p = new THREE.Group();
    p.position.copy(porticoGroup.position);
    p.rotation.copy(porticoGroup.rotation);
    p.position.x -= ICF_T / 2 + 0.03 - WALL_T / 2;
    porticoGroup.children.filter((ch) => ch.isMesh && ch.material !== roofMetal).forEach((ch) => p.add(copyMesh(ch)));
    return p;
}

// --- Stages ---
// Each stage is a group of steps revealed in order as the timeline moves through it.
// `hides` lists scene objects the stage replaces (the solid pad while the trench is open).
function makeStage(short, name, note, steps, hides = [apron]) {
    const group = new THREE.Group();
    steps.forEach((s) => group.add(s));
    scene.add(group);
    return { short, name, note, group, steps, hides };
}

function together(...parts) {
    const g = new THREE.Group();
    parts.forEach((p) => g.add(p));
    return g;
}

// Partial third course: laid from the front-left corner along the front and garage walls
const frontLeftRun = (wall, s) => (wall.axis === "x" && wall.out > 0 && s < 0) || (wall.axis === "z" && wall.out < 0 && s > 0);

const WALL_COURSES = 7;   // middle stage: foundation poured and backfilled, 6.5 of 9.5 courses up
const wallTop = courseY(WALL_COURSES);
const BACKFILL_COURSES = 6;
const backfillTop = courseY(BACKFILL_COURSES);

// Pump truck spot on the open pad off the deck side, cab toward the hill
const TRUCK_X = HALF_W + 6.8;
const TRUCK_Z = 0.4;
const TRUCK_ROT = -Math.PI / 2;

// Second pour cut-away: 1 m of the front wall's outer foam left off to show the first lift
const CUT_S0 = 0.85;
const CUT_S1 = 1.85;
const LIFT_TOP = foundationTop + 1.2192;   // one 4 ft lift
const frontCut = (wall, outer) => (outer && wall === icfWalls[0] ? [[CUT_S0, CUT_S1, 0.02, floorLine + 0.1]] : []);

function buildCutawayFill() {
    const wall = icfWalls[0];
    const c = new GeoBuilder();
    const w = new GeoBuilder();
    wallBox(c, wall, CUT_S0, CUT_S1, foundationTop, LIFT_TOP, 0, CORE_T - 0.006);
    for (let s = CUT_S0 + 0.08; s < CUT_S1; s += WEB_SPACING) {
        wallBox(w, wall, s - 0.012, s + 0.012, LIFT_TOP, floorLine - 0.005, 0, CORE_T);
    }
    const g = new THREE.Group();
    c.mesh(wetConcreteMat, g);
    w.mesh(webMat, g);
    return g;
}

// Internal vibrator: motor on the back-wall platform, hose up over the wall and down the core
function buildVibrator(x) {
    const g = new THREE.Group();
    const platZ = -HALF_D + ICF_T / 2 + 0.03 + 0.35;
    const motor = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.28, 0.3), vibratorMat);
    motor.position.set(x, 1.3 + 0.19, platZ);
    motor.castShadow = true;
    g.add(motor);
    const a = new THREE.Vector3(x, 1.5, platZ - 0.1);
    const b = new THREE.Vector3(x, floorLine + 0.45, -HALF_D + 0.05);
    const c = new THREE.Vector3(x, LIFT_TOP - 0.3, -HALF_D);
    stick(g, thinHoseGeo, hoseMat, a, b);
    stick(g, thinHoseGeo, hoseMat, b, c);
    return g;
}

const ICF_ALL = { outerMat: lavenderFoamMat };
const lowerWalls = (opts) => buildCourses(0, LOWER_COURSES, opts);
const upperWalls = (opts) => buildCourses(LOWER_COURSES, ALL_COURSES, opts);
const finishedFloor = () => together(buildGravelBase(), buildSlab(), buildHangers(), buildTrusses(), buildSheathing());

const BUILD_STAGES = [
    makeStage(
        "Trench",
        "Trench, footing and first courses",
        "A 16 in footing bag sits in the 4 ft trench, with two courses up to ground level and the third under way.",
        [
            buildTrenchGround(),
            buildFooting(),
            buildDowels(),
            buildCourse(0),
            buildCourse(1),
            buildCourse(2, frontLeftRun),
            buildRebarBundle(1.5, HALF_D + 2.6),
            buildPallet(3.6, HALF_D + 3.2, 5),
            buildPallet(5.1, HALF_D + 3.2, 3)
        ],
        [pad, apron]
    ),
    makeStage(
        "Foundation pour",
        "Foundation pour",
        "Four courses reach 2 ft above grade. The pump truck fills the cores, and the vertical bars are left 2 ft proud.",
        [
            together(buildTrenchGround(), buildFooting(), buildDowels(), buildCourses(0, 3)),
            buildCourse(3),
            buildBucks(-1, 0.5, foundationTop),
            buildBracing({ base: ICF_BASE, kickBase: 0, top: () => foundationTop + 0.6, kickTop: foundationTop + 0.3, kickRun: 1.1, platform: false, range: [0, foundationTop] }),
            buildWebs(FOUNDATION_COURSES),
            buildVerticals(ICF_BASE - 0.15, foundationTop + REBAR_PROUD),
            buildPallet(5.4, HALF_D + 3.2, 3),
            buildPumpTruck(TRUCK_X, TRUCK_Z, TRUCK_ROT),
            buildBoom(TRUCK_X, TRUCK_Z, TRUCK_ROT, new THREE.Vector3(HALF_W, foundationTop, 1.2)),
            buildPourTop(ICF_BASE, foundationTop)
        ],
        [pad, apron]
    ),
    makeStage(
        "Backfill",
        "Backfill and next courses",
        "The trench is backfilled to grade and 1.5 more courses, one of them an 8 in half course, sit on the poured wall.",
        [
            together(buildBackfill(), buildCourses(0, FOUNDATION_COURSES), buildBucks(-1, 0.5, backfillTop)),
            buildGravelBase(),
            buildCourse(4),
            buildCourse(5),
            buildWebs(BACKFILL_COURSES),
            buildVerticals(foundationTop - 0.3, backfillTop - 0.01),
            lowerBracing(Math.min(1.3, backfillTop - 0.9)),
            buildPallet(4.4, HALF_D + 3.4, 4),
            buildPallet(5.9, HALF_D + 3.4, 4)
        ]
    ),
    makeStage(
        "Walls rising",
        "ICF walls going up",
        "The bracing stays up while the walls climb in running bond. Window bucks go in as each sill is reached.",
        [
            together(buildBackfill(), buildCourses(0, BACKFILL_COURSES), buildGravelBase()),
            buildBucks(-1, wallTop),
            lowerBracing(Math.min(1.3, wallTop - 0.9)),
            buildCourse(6),
            buildTopSteel(WALL_COURSES),
            buildPallet(4.4, HALF_D + 3.4, 3)
        ]
    ),
    makeStage(
        "Ready to pour",
        "Ready for the second pour",
        "The wall reaches the second-floor line at 9.5 courses. Truss hangers are cut into the inside foam every 24 in.",
        [
            together(buildCourses(0, WALL_COURSES), buildGravelBase(), buildBucks(-1, wallTop), lowerBracing(1.3)),
            buildCourse(7),
            buildCourse(8),
            buildCourse(9),
            buildBucks(wallTop, floorLine),
            buildTopSteel(LOWER_COURSES),
            buildHangers()
        ]
    ),
    makeStage(
        "Second pour",
        "Second pour in progress",
        "The boom pours the walls in 4 ft lifts. A cut-away in the front wall shows the first lift filling the core.",
        [
            together(lowerWalls({ cut: frontCut }), buildGravelBase(), buildBucks(-1, floorLine), lowerBracing(1.3), buildTopSteel(LOWER_COURSES), buildHangers()),
            buildPumpTruck(TRUCK_X, TRUCK_Z, TRUCK_ROT),
            buildBoom(TRUCK_X, TRUCK_Z, TRUCK_ROT, new THREE.Vector3(1.0, floorLine, -HALF_D), 1.6),
            buildCutawayFill(),
            buildVibrator(2.2)
        ]
    ),
    makeStage(
        "Slab",
        "Walls poured and slab in",
        "The wall is struck flat at the floor line with dowels 2 ft proud, the hangers locked in, and the ground-floor slab poured.",
        [
            together(lowerWalls(), buildBucks(-1, floorLine), lowerBracing(1.3), buildHangers(), buildGravelBase()),
            buildPourTop(0, floorLine),
            buildVerticals(floorLine - 0.3, floorLine + REBAR_PROUD),
            buildSlab()
        ]
    ),
    makeStage(
        "Floor deck",
        "Second-floor deck",
        "The bracing is down. 2x4 floor trusses drop into the hangers every 24 in and the plywood goes on.",
        [
            together(lowerWalls(), buildBucks(-1, floorLine), buildPourTop(0, floorLine), buildGravelBase(), buildSlab(), buildHangers()),
            buildVerticals(floorLine - 0.3, floorLine + REBAR_PROUD),
            buildTrusses(),
            buildSheathingRow(0),
            buildSheathingRow(1),
            buildSheathingRow(2)
        ]
    ),
    makeStage(
        "Upper storey",
        "Upper storey stacked",
        "The second storey is stacked and braced from the deck, stepping up the side walls and cut to the roof slope.",
        [
            together(lowerWalls(), buildBucks(-1, floorLine), finishedFloor()),
            buildCourses(LOWER_COURSES, 13),
            buildBucks(floorLine, floorLine + 1.0),
            buildCourses(13, 16),
            buildBucks(floorLine + 1.0, topFront),
            upperBracing(),
            buildCourses(16, ALL_COURSES)
        ]
    ),
    makeStage(
        "Roof framing",
        "Roof framing",
        "The upper walls are poured and unbraced. Six big timbers run from the low wall out to the front tails, and the decking starts.",
        [
            together(lowerWalls(), upperWalls(), buildBucks(-1, topFront), finishedFloor()),
            buildPourTop(floorLine, topFront, true),
            buildRafters(),
            buildRoofDeck(0.25),
            buildRoofDeck(0.5)
        ]
    ),
    makeStage(
        "Dried in",
        "Dried in",
        "Metal roof on, windows and doors in, and the foam painted lavender. Deck posts on sonotubes and beams are up.",
        [
            together(lowerWalls(ICF_ALL), upperWalls(ICF_ALL), finishedFloor(), buildRafters(), buildRoofDeck(1)),
            buildRoofMetal(),
            buildWindowsAndDoors(),
            buildPorticoStack(-HALF_W - 2.2, HALF_D + 2.6),
            buildDeckPosts()
        ]
    ),
    makeStage(
        "Cladding",
        "Cladding and deck joists",
        "Corrugated wainscot and cedar siding go on three walls, the deck joists go on, and the portico frame is raised.",
        [
            together(lowerWalls(ICF_ALL), upperWalls(ICF_ALL), finishedFloor(), buildRafters(), buildRoofDeck(1), buildRoofMetal(), buildWindowsAndDoors(), buildDeckPosts()),
            buildSiding([0]),
            buildSiding([3]),
            buildSiding([1]),
            buildDeckJoists(),
            buildPorticoFrame()
        ]
    ),
    { short: "Finished", name: "Finished cabin", note: "Click the garage, truss, deck, doors, solar panels or tree to see what we offer.", group: house, steps: [], hides: [] }
];

// Construction meshes link to New Construction and can be picked by the raycaster
BUILD_STAGES.forEach((st) => {
    if (st.group === house) {
        return;
    }
    st.group.traverse((child) => {
        if (child.isMesh) {
            if (!child.userData.isGround && !child.userData.link) {
                child.userData.fallbackLink = "New-Construction.html";
            }
            pickables.push(child);
        }
    });
});
const swappedObjects = new Set(BUILD_STAGES.flatMap((st) => st.hides));

// --- Timeline ---
// buildPos runs 0..STAGE_COUNT: the whole number is the stage, the fraction is progress through it.
// The first REVEAL_SHARE of each stage plays its steps in, the rest holds the full scene.
// It plays through once and stops on the finished cabin; the button then offers a replay.
const STAGE_SECONDS = 3.5;
const REVEAL_SHARE = 0.7;
const STAGE_COUNT = BUILD_STAGES.length;

const ui = {
    slider: document.getElementById("buildSlider"),
    play: document.getElementById("buildPlay"),
    step: document.getElementById("buildStep"),
    name: document.getElementById("buildName"),
    note: document.getElementById("buildNote"),
    tickRow: document.getElementById("buildTicks"),
    ticks: []
};

// One tick per stage, spaced to line up with the slider
if (ui.tickRow) {
    ui.tickRow.style.gridTemplateColumns = `repeat(${STAGE_COUNT}, 1fr)`;
    ui.ticks = BUILD_STAGES.map((st, i) => {
        const tick = document.createElement("button");
        tick.type = "button";
        tick.title = st.short;
        tick.setAttribute("aria-label", `Stage ${i + 1}: ${st.name}`);
        ui.tickRow.appendChild(tick);
        return tick;
    });
}

const reduceMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const END_POS = STAGE_COUNT - 0.001;
let buildPos = reduceMotion ? END_POS : 0;
let buildPlaying = !reduceMotion;
let shownStage = -1;
let lastFrameT = null;

function applyBuildPos() {
    const idx = Math.min(STAGE_COUNT - 1, Math.floor(buildPos));
    const frac = buildPos - idx;
    BUILD_STAGES.forEach((st, i) => {
        st.group.visible = i === idx;
    });
    const st = BUILD_STAGES[idx];
    const shown = Math.max(1, Math.ceil(Math.min(1, frac / REVEAL_SHARE) * st.steps.length));
    st.steps.forEach((step, k) => {
        step.visible = k < shown;
    });
    swappedObjects.forEach((obj) => {
        obj.visible = !st.hides.includes(obj);
    });
    if (ui.slider) {
        ui.slider.value = buildPos.toFixed(3);
    }
    if (idx !== shownStage) {
        shownStage = idx;
        if (ui.step) ui.step.textContent = `Stage ${idx + 1} of ${STAGE_COUNT}`;
        if (ui.name) ui.name.textContent = st.name;
        if (ui.note) ui.note.textContent = st.note;
        ui.ticks.forEach((tick, i) => tick.classList.toggle("is-current", i === idx));
    }
}

const atBuildEnd = () => buildPos >= STAGE_COUNT - 1;

function setBuildPlaying(on) {
    buildPlaying = on;
    if (ui.play) {
        ui.play.textContent = on ? "Pause" : atBuildEnd() ? "Replay" : "Play";
        ui.play.setAttribute("aria-pressed", on ? "false" : "true");
    }
}

if (ui.slider) {
    ui.slider.max = String(STAGE_COUNT);
    ui.slider.addEventListener("input", () => {
        buildPos = Math.min(END_POS, parseFloat(ui.slider.value));
        setBuildPlaying(false);
        applyBuildPos();
    });
}
if (ui.play) {
    ui.play.addEventListener("click", () => {
        if (!buildPlaying && atBuildEnd()) {
            buildPos = 0;
            applyBuildPos();
        }
        setBuildPlaying(!buildPlaying);
    });
}
ui.ticks.forEach((tick, i) => {
    tick.addEventListener("click", () => {
        buildPos = i === STAGE_COUNT - 1 ? END_POS : i + REVEAL_SHARE;   // jump to the stage fully built
        setBuildPlaying(false);
        applyBuildPos();
    });
});

frameHooks.push((t) => {
    const dt = lastFrameT === null ? 0 : Math.min(0.1, t - lastFrameT);
    lastFrameT = t;
    if (buildPlaying) {
        buildPos += dt / STAGE_SECONDS;
        if (atBuildEnd()) {
            buildPos = END_POS;   // stop on the finished cabin
            setBuildPlaying(false);
        }
        applyBuildPos();
    }
});

setBuildPlaying(buildPlaying);
applyBuildPos();
