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
const FOOTING_W = ICF_T + 2 * 0.3048; // footing bag runs 12" past each wall face
const FOOTING_H = 0.4064;     // 16" fabric footing bag
const TRENCH_W = 1.2192;      // 4' x 4' trench centred on the wall lines
const TRENCH_D = 1.2192;
const ICF_BASE = -TRENCH_D + FOOTING_H;  // footing top, 2 courses below grade (y = 0)
const BRACE_SPACING = 1.8;    // alignment bracing every ~6 ft on the inside face

// Course heights from the footing up, as multiples of a 16" course. The foundation pour stops
// after 4 (2 above grade); the half course comes in the 1.5 stacked after backfill.
// 9.5 courses in all reach the second-floor line at lowerTop.
const COURSE_PLAN = [1, 1, 1, 1, 1, 0.5, 1, 1, 1, 1];

function courseY(c) {
    return ICF_BASE + COURSE_PLAN.slice(0, c).reduce((a, b) => a + b, 0) * COURSE_H;
}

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
const webMat = new THREE.MeshStandardMaterial({ color: 0x3f4f5e, roughness: 0.6, metalness: 0.05 });
const rebarMat = new THREE.MeshStandardMaterial({ color: 0x5c4434, roughness: 0.7, metalness: 0.5 });
const buckMat = new THREE.MeshStandardMaterial({ color: 0xa79c6c, roughness: 0.85, metalness: 0.02 }); // pressure-treated
const braceMat = new THREE.MeshStandardMaterial({ color: 0x9aa0a6, roughness: 0.45, metalness: 0.7 });
const plankMat = new THREE.MeshStandardMaterial({ color: 0xb8996a, roughness: 0.85, metalness: 0.02 });
const footingMat = new THREE.MeshStandardMaterial({ color: 0xa9a49b, roughness: 0.9 });
const trenchMat = new THREE.MeshStandardMaterial({ color: 0x54473a, roughness: 1 });  // fresh-cut soil
const palletMat = new THREE.MeshStandardMaterial({ color: 0x9c7e55, roughness: 0.9 });
const baseGravelMat = (() => {
    const tex = gravelMat.map.clone();
    tex.needsUpdate = true;
    tex.repeat.set(W / 1.6, D / 1.6);
    return new THREE.MeshStandardMaterial({ map: tex, roughness: 1, metalness: 0 });
})();

// --- Wall layout ---
// Each wall runs along one axis on the house centre lines. s = position along the wall.
// Openings are rough openings [s0, s1, y0, y1] matching the finished house's doors and windows.
// Below grade the wall is continuous; door and garage gaps start at grade.
const icfWalls = [
    {   // front (+Z): entry door, two small windows; upper window
        axis: "x", fixed: HALF_D, half: HALF_W, out: 1,
        openings: [
            [sdX0 - 0.05, sdX1 + 0.05, 0, BASE_H + sdOpenH + 0.05, "door"],
            [-2.3 - 0.33, -2.3 + 0.33, 1.95 - 0.33, 1.95 + 0.33, "window"],
            [2.3 - 0.33, 2.3 + 0.33, 1.95 - 0.33, 1.95 + 0.33, "window"],
            [2.85 - 0.43, 2.85 + 0.43, 4.85 - 0.8, 4.85 + 0.8, "window"]
        ]
    },
    {   // back (-Z): upper windows only (backFacade is mirrored, so local x -> world -x)
        axis: "x", fixed: -HALF_D, half: HALF_W, out: -1,
        openings: [
            [-0.7 - 0.36, -0.7 + 0.36, 4.45 - 0.36, 4.45 + 0.36, "window"],
            [-1.5 - 0.36, -1.5 + 0.36, 4.45 - 0.36, 4.45 + 0.36, "window"],
            [-2.0 - 0.35, -2.0 + 0.35, 4.4 - 0.51, 4.4 + 0.51, "window"]
        ]
    },
    {   // deck side (+X): small window low, slider and windows upstairs (sideFacade local x -> world -z)
        axis: "z", fixed: HALF_W, half: HALF_D, out: 1,
        openings: [
            [-2.0 - 0.31, -2.0 + 0.31, 1.85 - 0.28, 1.85 + 0.28, "window"],
            [slidingDoorZ - 0.93, slidingDoorZ + 0.93, lowerTop, lowerTop + 2.2, "door"],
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

function cutOpenings(rects, wall) {
    return wall.openings.reduce((acc, h) => acc.flatMap((r) => subtractRect(r, h)), rects);
}

function insideOpening(wall, s, y0, y1, pad = 0) {
    return wall.openings.some(([a, b, oy0, oy1]) => s > a - pad && s < b + pad && oy0 < y1 && oy1 > y0);
}

// One course of individual blocks on every wall. Corners reverse each course (running bond):
// on even courses the X walls run through the corners, on odd courses the Z walls do,
// and odd courses start with a half block so seams never line up.
// keep(wall, s) can leave blocks out to show a course part way through being laid.
function buildCourse(c, keep = () => true) {
    const fb = new GeoBuilder();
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
        [[outerExt, panelOff], [innerExt, -panelOff]].forEach(([ext, off]) => {
            for (let i = 0; i < seams.length - 1; i += 1) {
                const a = Math.max(seams[i], -ext);
                const b = Math.min(seams[i + 1], ext);
                if (b - a < 0.02 || !keep(wall, (seams[i] + seams[i + 1]) / 2)) {
                    continue;
                }
                cutOpenings([[a, b, y0, y1]], wall).forEach(([p0, p1, q0, q1]) => {
                    if (p1 - p0 > 0.01 && q1 - q0 > 0.01) {
                        wallBox(fb, wall, p0 + JOINT / 2, p1 - JOINT / 2, q0, q1 - JOINT, off, FOAM_T);
                    }
                });
            }
        });
    });
    const g = new THREE.Group();
    fb.mesh(foamMat, g);
    return g;
}

// Plastic webs across the open core of the top course, and the vertical bars standing in it.
// Horizontal rebar is deliberately not drawn.
function buildTopSteel(courses) {
    const top = courseY(courses);
    const wb = new GeoBuilder();
    const rb = new GeoBuilder();
    icfWalls.forEach((wall) => {
        const ext = wall.half + ICF_T / 2 - FOAM_T;
        for (let s = -ext + WEB_SPACING / 2; s < ext; s += WEB_SPACING) {
            if (!insideOpening(wall, s, top - 0.1, top)) {
                wallBox(wb, wall, s - 0.012, s + 0.012, top - 0.035, top - 0.005, 0, CORE_T);
            }
        }
        // vertical bars 12" o.c. from the footing to past the top, two each side of openings
        const verticals = [];
        for (let s = -wall.half + 0.2; s < wall.half - 0.1; s += REBAR_SPACING) {
            if (!insideOpening(wall, s, ICF_BASE, top, 0.08)) {
                verticals.push(s);
            }
        }
        wall.openings.forEach(([a, b, oy0]) => {
            if (oy0 < top) {
                verticals.push(a - 0.1, a - 0.2, b + 0.1, b + 0.2);
            }
        });
        verticals.forEach((sv) => {
            wallBox(rb, wall, sv - REBAR_D / 2, sv + REBAR_D / 2, ICF_BASE - 0.15, top + 0.6, -0.03, REBAR_D);
        });
    });
    const g = new THREE.Group();
    wb.mesh(webMat, g);
    rb.mesh(rebarMat, g);
    return g;
}

// Pressure-treated bucks: windows are full frames, doors are two sides and a top,
// all set as pre-built units once the wall reaches their sill, with spreaders every ~24"
function buildBucks(stackTop) {
    const bb = new GeoBuilder();
    const T = 0.038;
    icfWalls.forEach((wall) => {
        wall.openings.forEach(([a, b, y0, y1, kind]) => {
            if (y0 >= stackTop) {
                return;
            }
            wallBox(bb, wall, a, a + T, y0, y1, 0, ICF_T);
            wallBox(bb, wall, b - T, b, y0, y1, 0, ICF_T);
            wallBox(bb, wall, a, b, y1 - T, y1, 0, ICF_T);
            if (kind === "window") {
                wallBox(bb, wall, a, b, y0, y0 + T, 0, ICF_T);
            }
            for (let y = y0 + 0.6; y < y1 - 0.3; y += 0.6) {
                wallBox(bb, wall, a + T, b - T, y, y + 0.09, -ICF_T / 2 + 0.02, 0.038);
            }
        });
    });
    const g = new THREE.Group();
    bb.mesh(buckMat, g);
    return g;
}

// Alignment bracing on the inside face: strongback, kicker to grade, work platform and guard rail
function buildBracing(stackTop) {
    const sb = new GeoBuilder();
    const pb = new GeoBuilder();
    const braceTop = lowerTop + 0.35;   // stands on grade, tall enough for the full storey
    const faceOff = -(ICF_T / 2 + 0.03);
    const deckY = Math.min(1.3, stackTop - 0.9);
    const kickTop = 2.3;
    const kickRun = 1.6;
    const kickLen = Math.hypot(kickRun, kickTop - 0.15);
    icfWalls.forEach((wall) => {
        const span = wall.half * 2 - 1.0;
        const n = Math.max(2, Math.ceil(span / BRACE_SPACING) + 1);
        for (let i = 0; i < n; i += 1) {
            const s = -span / 2 + (span / (n - 1)) * i;
            if (insideOpening(wall, s, 0, stackTop, 0.15)) {
                continue;
            }
            wallBox(sb, wall, s - 0.05, s + 0.05, 0, braceTop, faceOff, 0.05);
            // kicker from the strongback down to a stake inside the footprint
            const midOff = faceOff - kickRun / 2;
            const midY = (kickTop + 0.15) / 2;
            const across = wall.fixed + wall.out * midOff;
            if (wall.axis === "x") {
                sb.box(0.05, 0.05, kickLen, s, midY, across, Math.atan2(-(kickTop - 0.15), wall.out * kickRun), 0, 0);
            } else {
                sb.box(kickLen, 0.05, 0.05, across, midY, s, 0, 0, Math.atan2(kickTop - 0.15, wall.out * kickRun));
            }
            // platform bracket and guard-rail post
            wallBox(sb, wall, s - 0.025, s + 0.025, deckY - 0.05, deckY, faceOff - 0.35, 0.62);
            wallBox(sb, wall, s - 0.025, s + 0.025, deckY, deckY + 1.0, faceOff - 0.64, 0.04);
        }
        // planks and guard rail run the length of the wall
        wallBox(pb, wall, -wall.half + 0.35, wall.half - 0.35, deckY, deckY + 0.05, faceOff - 0.35, 0.5);
        wallBox(pb, wall, -wall.half + 0.35, wall.half - 0.35, deckY + 0.92, deckY + 1.0, faceOff - 0.66, 0.03);
    });
    const g = new THREE.Group();
    sb.mesh(braceMat, g);
    pb.mesh(plankMat, g);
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

// The pad in house3d.js is one solid box, so the trench stage swaps in the same ground
// built around a 4' x 4' trench. Ground pieces are pickable but don't link anywhere.
function buildTrenchGround() {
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
    // spoil pile from the dig, waiting to go back in as backfill
    const spoil = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 10), bankMat);
    spoil.scale.set(1.5, 0.95, 3.4);
    spoil.position.set(ox + 2.6, -0.1, -0.6);
    spoil.castShadow = true;
    spoil.receiveShadow = true;
    g.add(spoil);
    g.traverse((child) => {
        child.userData.isGround = true;
    });
    return g;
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

// --- Stages ---
// Each stage is a group of steps revealed in order as the timeline moves through it.
// `hides` lists scene objects the stage replaces (the solid pad while the trench is open).
function makeStage(name, note, steps, hides = []) {
    const group = new THREE.Group();
    steps.forEach((s) => group.add(s));
    scene.add(group);
    return { name, note, group, steps, hides };
}

// Partial third course: laid from the front-left corner along the front and garage walls
const frontLeftRun = (wall, s) => (wall.axis === "x" && wall.out > 0 && s < 0) || (wall.axis === "z" && wall.out < 0 && s > 0);

const WALL_COURSES = 7;   // middle stage: foundation poured and backfilled, 6.5 of 9.5 courses up
const wallTop = courseY(WALL_COURSES);

const BUILD_STAGES = [
    makeStage(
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
        "ICF walls going up",
        "The foundation is poured and backfilled. 2.5 more courses are up in running bond, with bucks, bracing and rebar.",
        [
            (() => {
                // foundation courses, mostly below grade now
                const g = new THREE.Group();
                [0, 1, 2, 3].forEach((c) => g.add(buildCourse(c)));
                g.add(buildGravelBase());
                return g;
            })(),
            buildCourse(4),
            buildCourse(5),
            buildBucks(wallTop),
            buildBracing(wallTop),
            buildCourse(6),
            buildTopSteel(WALL_COURSES),
            buildPallet(4.4, HALF_D + 3.4, 3)
        ],
        [apron]
    ),
    { name: "Finished cabin", note: "Click the garage, truss, deck, doors, solar panels or tree to see what we offer.", group: house, steps: [], hides: [] }
];

// Construction meshes link to New Construction and can be picked by the raycaster
BUILD_STAGES.forEach((st) => {
    if (st.group === house) {
        return;
    }
    st.group.traverse((child) => {
        if (child.isMesh) {
            if (!child.userData.isGround) {
                child.userData.fallbackLink = "New-Construction.html";
            }
            pickables.push(child);
        }
    });
});
const swappedObjects = new Set(BUILD_STAGES.flatMap((st) => st.hides));

// --- Timeline ---
// buildPos runs 0..3: the whole number is the stage, the fraction is progress through it.
// The first REVEAL_SHARE of each stage plays its steps in, the rest holds the full scene.
const STAGE_SECONDS = 7;
const REVEAL_SHARE = 0.6;
const STAGE_COUNT = BUILD_STAGES.length;

const ui = {
    slider: document.getElementById("buildSlider"),
    play: document.getElementById("buildPlay"),
    step: document.getElementById("buildStep"),
    name: document.getElementById("buildName"),
    note: document.getElementById("buildNote"),
    ticks: document.querySelectorAll(".build-ticks button")
};

const reduceMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
let buildPos = reduceMotion ? STAGE_COUNT - 0.01 : 0;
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

function setBuildPlaying(on) {
    buildPlaying = on;
    if (ui.play) {
        ui.play.textContent = on ? "Pause" : "Play";
        ui.play.setAttribute("aria-pressed", on ? "false" : "true");
    }
}

if (ui.slider) {
    ui.slider.max = String(STAGE_COUNT);
    ui.slider.addEventListener("input", () => {
        setBuildPlaying(false);
        buildPos = Math.min(STAGE_COUNT - 0.001, parseFloat(ui.slider.value));
        applyBuildPos();
    });
}
if (ui.play) {
    ui.play.addEventListener("click", () => setBuildPlaying(!buildPlaying));
}
ui.ticks.forEach((tick, i) => {
    tick.addEventListener("click", () => {
        setBuildPlaying(false);
        buildPos = i + REVEAL_SHARE;   // jump to the stage fully built
        applyBuildPos();
    });
});

frameHooks.push((t) => {
    const dt = lastFrameT === null ? 0 : Math.min(0.1, t - lastFrameT);
    lastFrameT = t;
    if (buildPlaying) {
        buildPos = (buildPos + dt / STAGE_SECONDS) % STAGE_COUNT;
        applyBuildPos();
    }
});

setBuildPlaying(buildPlaying);
applyBuildPos();
