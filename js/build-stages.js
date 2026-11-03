// Build timelapse: the cabin assembles itself from footings to finished house.
// Loaded after house3d.js and reuses its scene, materials, GeoBuilder and house dimensions.
// Scene units are metres. Real ICF sizes are converted below so blocks read at true scale.

const COURSE_H = 0.4064;      // one 16" course
const BLOCK_L = 1.2192;       // one 48" block
const FOAM_T = 0.0635;        // 2.5" EPS panel on each face
const CORE_T = 0.152;         // 6" concrete core
const ICF_T = CORE_T + FOAM_T * 2;
const WEB_SPACING = 0.2032;   // plastic webs every 8"
const REBAR_D = 0.016;        // #5 bar
const REBAR_SPACING = 0.61;   // vertical bars 24" o.c.
const FOOTING_W = 0.51;       // 20" wide, 2" past each wall face and then some
const FOOTING_H = 0.25;
const ICF_BASE = 0.2;         // top of footing; course 1 sits here. 7 courses reach lowerTop.
const BRACE_SPACING = 1.8;    // alignment bracing every ~6 ft on the inside face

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
const footingMat = new THREE.MeshStandardMaterial({ color: 0x8e8981, roughness: 0.95 });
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
const icfWalls = [
    {   // front (+Z): entry door, two small windows; upper window
        axis: "x", fixed: HALF_D, half: HALF_W, out: 1,
        openings: [
            [sdX0 - 0.05, sdX1 + 0.05, ICF_BASE, BASE_H + sdOpenH + 0.05, "door"],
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
            [gZ0, gZ1, ICF_BASE, gTop, "garage"],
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
function buildCourse(c) {
    const fb = new GeoBuilder();
    const y0 = ICF_BASE + c * COURSE_H;
    const y1 = y0 + COURSE_H;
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
                if (b - a < 0.02) {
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

// Plastic webs across the open core of the top course, and the bar sitting in their saddles
function buildTopSteel(courses) {
    const top = ICF_BASE + courses * COURSE_H;
    const wb = new GeoBuilder();
    const rb = new GeoBuilder();
    icfWalls.forEach((wall) => {
        const ext = wall.half + ICF_T / 2 - FOAM_T;
        for (let s = -ext + WEB_SPACING / 2; s < ext; s += WEB_SPACING) {
            if (!insideOpening(wall, s, top - COURSE_H, top)) {
                wallBox(wb, wall, s - 0.012, s + 0.012, top - 0.035, top - 0.005, 0, CORE_T);
            }
        }
        // horizontal bar in the top course saddles, broken at openings
        cutOpenings([[-wall.half, wall.half, top - 0.07, top - 0.07 + REBAR_D]], wall).forEach(([a, b, q0, q1]) => {
            wallBox(rb, wall, a, b, q0, q1, 0.03, REBAR_D);
        });
        // vertical bars 24" o.c. from the footing to past the top, two each side of openings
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
    const braceTop = ICF_BASE + 7 * COURSE_H + 0.35;   // tall enough for the full storey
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
            if (insideOpening(wall, s, ICF_BASE, stackTop, 0.15)) {
                continue;
            }
            wallBox(sb, wall, s - 0.05, s + 0.05, ICF_BASE, braceTop, faceOff, 0.05);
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

function buildFooting() {
    const b = new GeoBuilder();
    const y0 = ICF_BASE - FOOTING_H;
    icfWalls.forEach((wall) => {
        const ext = wall.axis === "x" ? wall.half + FOOTING_W / 2 : wall.half - FOOTING_W / 2;
        wallBox(b, wall, -ext, ext, y0, ICF_BASE, 0, FOOTING_W);
    });
    const g = new THREE.Group();
    b.mesh(footingMat, g);
    // compacted gravel base inside the footprint, waiting for the slab
    slab(baseGravelMat, W - FOOTING_W, 0.1, D - FOOTING_W, 0, 0.07, 0, g);
    return g;
}

// Short #5 dowels cast into the footing, ready to lap with the wall's vertical bars
function buildDowels() {
    const b = new GeoBuilder();
    icfWalls.forEach((wall) => {
        for (let s = -wall.half + 0.2; s < wall.half - 0.1; s += REBAR_SPACING) {
            wallBox(b, wall, s - REBAR_D / 2, s + REBAR_D / 2, ICF_BASE - 0.15, ICF_BASE + 0.75, 0, REBAR_D);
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
function makeStage(name, note, steps) {
    const group = new THREE.Group();
    steps.forEach((s) => group.add(s));
    scene.add(group);
    return { name, note, group, steps };
}

const WALL_COURSES = 5;   // middle stage: 5 of 7 ground-floor courses stacked
const wallTop = ICF_BASE + WALL_COURSES * COURSE_H;

const BUILD_STAGES = [
    makeStage(
        "Footings and rebar dowels",
        "Footings are poured with #5 dowels every 24 in. Block pallets and rebar are staged on the pad.",
        [
            buildFooting(),
            buildDowels(),
            buildRebarBundle(1.5, HALF_D + 2.6),
            buildPallet(3.6, HALF_D + 3.2, 5),
            buildPallet(5.1, HALF_D + 3.2, 5),
            buildPallet(3.6, HALF_D + 4.4, 4)
        ]
    ),
    makeStage(
        "ICF walls going up",
        "Five 16 in courses stacked in running bond, with bucks, bracing and rebar set for the first 4 ft pour.",
        [
            buildFooting(),
            ...Array.from({ length: 3 }, (_, c) => buildCourse(c)),
            buildBucks(wallTop),
            buildBracing(wallTop),
            ...Array.from({ length: WALL_COURSES - 3 }, (_, c) => buildCourse(c + 3)),
            buildTopSteel(WALL_COURSES),
            buildPallet(4.4, HALF_D + 3.4, 3)
        ]
    ),
    { name: "Finished cabin", note: "Click the garage, truss, deck, doors, solar panels or tree to see what we offer.", group: house, steps: [] }
];

// Construction meshes link to New Construction and can be picked by the raycaster
BUILD_STAGES.forEach((st) => {
    if (st.group === house) {
        return;
    }
    st.group.traverse((child) => {
        if (child.isMesh) {
            child.userData.fallbackLink = "New-Construction.html";
            pickables.push(child);
        }
    });
});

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
    apron.visible = st.group === house;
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
