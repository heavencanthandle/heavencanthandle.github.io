// Upper floor of the Wind River cabin: one studio room that builds itself piece by piece,
// then settles into twilight. Scene units are metres, floor at y = 0.
// Layout (matches the exterior model in house3d.js):
//   +Z  tall wall: woodstove on a tiled pedestal, terracotta tile behind, two big windows
//   -Z  low wall: kitchen with live-edge counters; bathroom in the corner by the garage
//   -X  garage wall: queen bed with a log-and-slab headboard
//   +X  deck wall: sliding door, interior stair landing just before it
(function () {
    const container = document.getElementById("container");
    const isMobile = (window.matchMedia && window.matchMedia("(hover: none) and (pointer: coarse)").matches) || Math.min(window.innerWidth, window.innerHeight) < 600;
    const MAX_PIXEL_RATIO = isMobile ? 1.25 : 1.6;

    // ---------- Renderer / scene ----------
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x141a28);
    scene.fog = new THREE.Fog(0x1c2335, 14, 70);

    const renderer = new THREE.WebGLRenderer({ antialias: !isMobile, powerPreference: "high-performance" });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, MAX_PIXEL_RATIO));
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.outputEncoding = THREE.sRGBEncoding;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(renderer.domElement);

    function fitFov() {
        const aspect = window.innerWidth / window.innerHeight;
        return aspect < 1 ? Math.min(92, 64 / Math.sqrt(aspect)) : 64;
    }
    const camera = new THREE.PerspectiveCamera(fitFov(), window.innerWidth / window.innerHeight, 0.05, 400);

    // ---------- Room dimensions ----------
    // The real cabin is 32' x 28' outside. Logs span the 28' side (Z); the kitchen runs along a 32' wall.
    const WT = 0.33;              // 13" ICF wall
    const IX = 32 * 0.3048 / 2 - WT;   // inner face of the side walls (x)
    const IZ = 28 * 0.3048 / 2 - WT;   // inner face of the front / back walls (z)
    const SLOPE = 1.15 / (IZ * 2);     // shed roof pitch, rising to +Z
    const ceilY = (z) => 3.685 + (z - IZ) * SLOPE;   // underside of the ceiling boards
    const BEAM_R = 0.18;
    // An even number of logs, symmetric about the centre, so the stovepipe (x = 0) rises between two
    const BEAM_COUNT = 8;
    const BEAM_XS = Array.from({ length: BEAM_COUNT }, (_, i) => (i - (BEAM_COUNT - 1) / 2) * ((IX - 0.2) * 2 / (BEAM_COUNT - 1)));
    const LOWER_Y = -2.95;        // garage floor below
    const STAIR_X0 = IX - 0.98;   // stair opening along the deck wall
    // Window layout from W's photos and notes; the exterior model keeps its own layout around the sign
    const DOOR_Z0 = -1.5 - 0.875; // sliding door on the deck wall
    const DOOR_Z1 = -1.5 + 0.875;
    const STAIR_Z0 = DOOR_Z1 + 0.125;   // top of the stair, just before the sliding door
    const STAIR_RISERS = 15;
    const STAIR_RUN = 0.26;
    const STAIR_Z1 = IZ;          // the opening runs on to the front wall

    // ---------- Canvas textures ----------
    function canvasTex(w, h, draw, rx = 1, ry = 1) {
        const c = document.createElement("canvas");
        c.width = w;
        c.height = h;
        const ctx = c.getContext("2d");
        draw(ctx, w, h);
        const t = new THREE.CanvasTexture(c);
        t.wrapS = THREE.RepeatWrapping;
        t.wrapT = THREE.RepeatWrapping;
        t.repeat.set(rx, ry);
        t.encoding = THREE.sRGBEncoding;
        t.anisotropy = isMobile ? 2 : 4;
        return t;
    }

    // Deterministic noise so the room looks the same on every load
    let seed = 7;
    const rand = () => {
        seed = (seed * 16807) % 2147483647;
        return (seed - 1) / 2147483646;
    };

    function speckle(ctx, w, h, n, colors, size = 2) {
        for (let i = 0; i < n; i += 1) {
            ctx.fillStyle = colors[i % colors.length];
            const s = size * (0.5 + rand());
            ctx.fillRect(rand() * w, rand() * h, s, s);
        }
    }

    function blotches(ctx, w, h, n, rgb, aMax, rMin, rMax) {
        for (let i = 0; i < n; i += 1) {
            const x = rand() * w;
            const y = rand() * h;
            const r = rMin + rand() * (rMax - rMin);
            const g = ctx.createRadialGradient(x, y, 0, x, y, r);
            g.addColorStop(0, `rgba(${rgb},${aMax * rand()})`);
            g.addColorStop(1, `rgba(${rgb},0)`);
            ctx.fillStyle = g;
            ctx.fillRect(x - r, y - r, r * 2, r * 2);
        }
    }

    // Trowelled concrete finish, 2 m per tile
    const concreteTex = canvasTex(512, 512, (ctx, w, h) => {
        ctx.fillStyle = "#b3aea6";
        ctx.fillRect(0, 0, w, h);
        blotches(ctx, w, h, 70, "90,86,80", 0.2, 20, 90);
        blotches(ctx, w, h, 50, "190,184,175", 0.18, 20, 80);
        // trowel arcs
        ctx.lineWidth = 1.2;
        for (let i = 0; i < 90; i += 1) {
            ctx.strokeStyle = `rgba(${rand() > 0.5 ? "210,205,196" : "70,66,60"},${0.06 + rand() * 0.08})`;
            ctx.beginPath();
            const x = rand() * w;
            const y = rand() * h;
            const r = 30 + rand() * 80;
            const a = rand() * Math.PI * 2;
            ctx.arc(x, y, r, a, a + 0.6 + rand() * 0.8);
            ctx.stroke();
        }
        speckle(ctx, w, h, 2600, ["rgba(40,38,35,0.35)", "rgba(230,225,215,0.25)"], 1.6);
    }, 0.5, 0.5);

    // Quarter-sawn white oak, boards run along X; 1 m per tile
    const oakTex = canvasTex(512, 512, (ctx, w, h) => {
        const rows = 8;            // ~5" boards
        const rh = h / rows;
        for (let r = 0; r < rows; r += 1) {
            let x = -rand() * w;
            while (x < w) {
                const len = w * (0.45 + rand() * 0.7);
                const tone = 150 + rand() * 40;
                ctx.fillStyle = `rgb(${tone},${tone * 0.72},${tone * 0.45})`;
                ctx.fillRect(x, r * rh, len, rh);
                for (let g = 0; g < 14; g += 1) {
                    ctx.strokeStyle = `rgba(80,50,25,${0.08 + rand() * 0.14})`;
                    ctx.lineWidth = 0.6 + rand() * 1.2;
                    const gy = r * rh + rand() * rh;
                    ctx.beginPath();
                    ctx.moveTo(x, gy);
                    ctx.bezierCurveTo(x + len * 0.3, gy + (rand() - 0.5) * 6, x + len * 0.7, gy + (rand() - 0.5) * 6, x + len, gy);
                    ctx.stroke();
                }
                ctx.fillStyle = "rgba(40,25,12,0.55)";
                ctx.fillRect(x, r * rh, 1.5, rh);
                x += len;
            }
            ctx.fillStyle = "rgba(40,25,12,0.6)";
            ctx.fillRect(0, r * rh, w, 1.5);
        }
    });

    // Square terracotta tile, 4" with light grout: 1 m per tile = 10 x 10
    function terracottaDraw(ctx, w, h, n, grout) {
        ctx.fillStyle = grout;
        ctx.fillRect(0, 0, w, h);
        const s = w / n;
        for (let i = 0; i < n; i += 1) {
            for (let j = 0; j < n; j += 1) {
                const t = rand();
                const r = 150 + t * 40;
                ctx.fillStyle = `rgb(${r},${72 + t * 22},${48 + t * 14})`;
                ctx.fillRect(i * s + 2, j * s + 2, s - 4, s - 4);
                ctx.fillStyle = `rgba(90,35,20,${rand() * 0.25})`;
                ctx.fillRect(i * s + 2 + rand() * s * 0.5, j * s + 2 + rand() * s * 0.5, s * 0.4, s * 0.4);
            }
        }
        speckle(ctx, w, h, 1500, ["rgba(60,25,15,0.3)", "rgba(240,190,150,0.2)"], 1.5);
    }
    const terracottaTex = canvasTex(512, 512, (ctx, w, h) => terracottaDraw(ctx, w, h, 10, "#cfc6b8"));

    // Big slate-grey porcelain on the pedestal top, 12" squares
    const slateTex = canvasTex(256, 256, (ctx, w, h) => {
        ctx.fillStyle = "#3d3a36";
        ctx.fillRect(0, 0, w, h);
        const s = w / 3;
        for (let i = 0; i < 3; i += 1) {
            for (let j = 0; j < 3; j += 1) {
                const t = 80 + rand() * 18;
                ctx.fillStyle = `rgb(${t},${t * 0.95},${t * 0.9})`;
                ctx.fillRect(i * s + 2, j * s + 2, s - 4, s - 4);
            }
        }
        blotches(ctx, w, h, 30, "40,38,35", 0.25, 10, 40);
    });

    // Kitchen and shower: hand-made sandy, slightly red glazed tile, 3" x 6" in running bond
    const zelligeTex = canvasTex(512, 512, (ctx, w, h) => {
        ctx.fillStyle = "#e6dccb";
        ctx.fillRect(0, 0, w, h);
        const tw = w / 6;
        const th = h / 12;
        for (let r = 0; r < 12; r += 1) {
            for (let c = -1; c < 7; c += 1) {
                const x = c * tw + (r % 2 ? tw / 2 : 0);
                const t = rand();
                ctx.fillStyle = `rgb(${196 + t * 24},${142 + t * 22},${112 + t * 18})`;
                ctx.fillRect(x + 2, r * th + 2, tw - 4, th - 4);
                const g = ctx.createLinearGradient(x, r * th, x + tw, r * th + th);
                g.addColorStop(0, `rgba(255,255,255,${0.05 + rand() * 0.12})`);
                g.addColorStop(1, "rgba(0,0,0,0.12)");
                ctx.fillStyle = g;
                ctx.fillRect(x + 2, r * th + 2, tw - 4, th - 4);
            }
        }
    });

    // Weathered peeled log: pale, checked, with darker streaks; wraps around U, runs along V
    const logTex = canvasTex(256, 1024, (ctx, w, h) => {
        ctx.fillStyle = "#c4b293";
        ctx.fillRect(0, 0, w, h);
        for (let i = 0; i < 140; i += 1) {
            ctx.strokeStyle = `rgba(${rand() > 0.5 ? "95,80,60" : "225,215,195"},${0.1 + rand() * 0.2})`;
            ctx.lineWidth = 1 + rand() * 4;
            const x = rand() * w;
            ctx.beginPath();
            ctx.moveTo(x, rand() * h);
            ctx.lineTo(x + (rand() - 0.5) * 10, rand() * h);
            ctx.stroke();
        }
        // drying checks
        for (let i = 0; i < 10; i += 1) {
            ctx.strokeStyle = "rgba(45,35,25,0.7)";
            ctx.lineWidth = 1.5 + rand() * 2;
            const x = rand() * w;
            const y = rand() * h;
            ctx.beginPath();
            ctx.moveTo(x, y);
            ctx.lineTo(x + (rand() - 0.5) * 14, y + 150 + rand() * 300);
            ctx.stroke();
        }
        blotches(ctx, w, h, 40, "120,95,60", 0.25, 10, 50);
        speckle(ctx, w, h, 1200, ["rgba(60,45,30,0.4)"], 2);
    });

    // Tongue-and-groove pine ceiling boards, running along Z
    const pineTex = canvasTex(512, 512, (ctx, w, h) => {
        const n = 8;
        const bw = w / n;
        for (let i = 0; i < n; i += 1) {
            const t = rand();
            ctx.fillStyle = `rgb(${196 + t * 30},${150 + t * 24},${102 + t * 20})`;
            ctx.fillRect(i * bw, 0, bw, h);
            for (let g = 0; g < 10; g += 1) {
                ctx.strokeStyle = `rgba(150,90,40,${0.1 + rand() * 0.15})`;
                ctx.lineWidth = 0.8;
                const gx = i * bw + rand() * bw;
                ctx.beginPath();
                ctx.moveTo(gx, 0);
                ctx.bezierCurveTo(gx + 4, h * 0.3, gx - 4, h * 0.7, gx, h);
                ctx.stroke();
            }
            if (rand() > 0.5) {
                ctx.fillStyle = "rgba(110,60,25,0.6)";
                ctx.beginPath();
                ctx.ellipse(i * bw + bw / 2, rand() * h, 4, 6, 0, 0, Math.PI * 2);
                ctx.fill();
            }
            ctx.fillStyle = "rgba(60,35,15,0.55)";
            ctx.fillRect(i * bw, 0, 2, h);
        }
    });

    // Walnut slab for the live-edge counters, grain along X
    const walnutTex = canvasTex(1024, 256, (ctx, w, h) => {
        ctx.fillStyle = "#5a3b25";
        ctx.fillRect(0, 0, w, h);
        for (let i = 0; i < 120; i += 1) {
            ctx.strokeStyle = `rgba(${rand() > 0.5 ? "35,20,12" : "140,95,60"},${0.15 + rand() * 0.25})`;
            ctx.lineWidth = 0.8 + rand() * 2.5;
            const y = rand() * h;
            ctx.beginPath();
            ctx.moveTo(0, y);
            ctx.bezierCurveTo(w * 0.3, y + (rand() - 0.5) * 40, w * 0.6, y + (rand() - 0.5) * 40, w, y + (rand() - 0.5) * 10);
            ctx.stroke();
        }
        blotches(ctx, w, h, 20, "30,18,10", 0.3, 20, 60);
    });

    // Rift-sawn white oak for the cabinet faces, grain running vertically
    const cabinetTex = canvasTex(256, 256, (ctx, w, h) => {
        ctx.fillStyle = "#9c7448";
        ctx.fillRect(0, 0, w, h);
        for (let i = 0; i < 90; i += 1) {
            ctx.strokeStyle = `rgba(${rand() > 0.5 ? "70,45,22" : "190,150,105"},${0.12 + rand() * 0.2})`;
            ctx.lineWidth = 0.6 + rand() * 1.6;
            const x = rand() * w;
            ctx.beginPath();
            ctx.moveTo(x, 0);
            ctx.bezierCurveTo(x + (rand() - 0.5) * 8, h * 0.4, x + (rand() - 0.5) * 8, h * 0.7, x + (rand() - 0.5) * 4, h);
            ctx.stroke();
        }
    }, 2, 2);

    // Cognac leather
    const leatherTex = canvasTex(256, 256, (ctx, w, h) => {
        ctx.fillStyle = "#7a4426";
        ctx.fillRect(0, 0, w, h);
        blotches(ctx, w, h, 60, "45,22,10", 0.35, 8, 40);
        blotches(ctx, w, h, 30, "170,110,70", 0.25, 8, 30);
        speckle(ctx, w, h, 3000, ["rgba(30,15,5,0.25)", "rgba(200,140,90,0.12)"], 1.2);
    });

    // Wool rug: rust, cream and charcoal bands with a diamond row
    const rugTex = canvasTex(512, 512, (ctx, w, h) => {
        const bands = ["#7d3b24", "#2f2a26", "#d6c7aa", "#7d3b24", "#a7642f", "#2f2a26", "#d6c7aa", "#7d3b24"];
        const bh = h / bands.length;
        bands.forEach((c, i) => {
            ctx.fillStyle = c;
            ctx.fillRect(0, i * bh, w, bh);
        });
        ctx.fillStyle = "#d6c7aa";
        for (let x = 0; x < w; x += 64) {
            ctx.beginPath();
            ctx.moveTo(x + 32, h / 2 - 26);
            ctx.lineTo(x + 58, h / 2);
            ctx.lineTo(x + 32, h / 2 + 26);
            ctx.lineTo(x + 6, h / 2);
            ctx.fill();
        }
        speckle(ctx, w, h, 5000, ["rgba(0,0,0,0.18)", "rgba(255,240,220,0.1)"], 1.5);
    });

    // Plaid wool blanket for the bunks and the couch throw
    function plaidTex(base, a, b) {
        return canvasTex(256, 256, (ctx, w, h) => {
            ctx.fillStyle = base;
            ctx.fillRect(0, 0, w, h);
            ctx.globalAlpha = 0.55;
            ctx.fillStyle = a;
            for (let i = 0; i < 4; i += 1) {
                ctx.fillRect(i * 64 + 10, 0, 22, h);
                ctx.fillRect(0, i * 64 + 10, w, 22);
            }
            ctx.fillStyle = b;
            for (let i = 0; i < 4; i += 1) {
                ctx.fillRect(i * 64 + 44, 0, 4, h);
                ctx.fillRect(0, i * 64 + 44, w, 4);
            }
            ctx.globalAlpha = 1;
            speckle(ctx, w, h, 3000, ["rgba(0,0,0,0.12)"], 1.2);
        }, 2, 2);
    }

    // Flames behind the stove glass: dark firebox, glowing logs, tongues of flame
    const fireTex = canvasTex(128, 128, (ctx, w, h) => {
        ctx.fillStyle = "#050201";
        ctx.fillRect(0, 0, w, h);
        const bed = ctx.createLinearGradient(0, h, 0, h * 0.6);
        bed.addColorStop(0, "#ff7a1a");
        bed.addColorStop(1, "rgba(120,30,0,0)");
        ctx.fillStyle = bed;
        ctx.fillRect(0, h * 0.6, w, h * 0.4);
        for (let i = 0; i < 9; i += 1) {
            const x = 12 + rand() * (w - 24);
            const fh = h * (0.35 + rand() * 0.4);
            const g = ctx.createLinearGradient(0, h, 0, h - fh);
            g.addColorStop(0, "rgba(255,200,90,0.95)");
            g.addColorStop(0.5, "rgba(255,110,20,0.8)");
            g.addColorStop(1, "rgba(160,30,0,0)");
            ctx.fillStyle = g;
            ctx.beginPath();
            ctx.moveTo(x - 10, h);
            ctx.quadraticCurveTo(x - 6, h - fh * 0.5, x + (rand() - 0.5) * 8, h - fh);
            ctx.quadraticCurveTo(x + 6, h - fh * 0.5, x + 10, h);
            ctx.fill();
        }
        ctx.fillStyle = "#2a1308";
        ctx.fillRect(10, h - 22, w - 20, 9);
        ctx.fillRect(22, h - 32, w - 50, 8);
    });

    // Twilight sky: deep blue overhead, a last band of rose at the horizon
    const skyTex = canvasTex(16, 512, (ctx, w, h) => {
        const g = ctx.createLinearGradient(0, 0, 0, h);
        g.addColorStop(0.0, "#0b1226");
        g.addColorStop(0.32, "#1d2a4d");
        g.addColorStop(0.44, "#4a4a6e");
        g.addColorStop(0.49, "#b97a6a");
        g.addColorStop(0.52, "#d9a07a");
        g.addColorStop(0.56, "#262c38");
        g.addColorStop(1.0, "#0d1014");
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, w, h);
        for (let i = 0; i < 60; i += 1) {
            ctx.fillStyle = `rgba(255,255,255,${0.3 + rand() * 0.6})`;
            ctx.fillRect(rand() * w, rand() * h * 0.3, 0.6, 0.6);
        }
    });

    // Hog-wire panel: 4" x 6" grid, transparent between the wires
    const hogTex = (() => {
        const t = canvasTex(64, 64, (ctx, w, h) => {
            ctx.clearRect(0, 0, w, h);
            ctx.strokeStyle = "#3a3d42";
            ctx.lineWidth = 3;
            ctx.strokeRect(1.5, 1.5, w - 3, h - 3);
        });
        return t;
    })();

    // ---------- Materials ----------
    const M = {
        concrete: new THREE.MeshStandardMaterial({ map: concreteTex, roughness: 0.92, metalness: 0 }),
        concreteDark: new THREE.MeshStandardMaterial({ color: 0x55504a, roughness: 0.95 }),
        ply: new THREE.MeshStandardMaterial({ color: 0x9c7f58, roughness: 0.9 }),
        oak: new THREE.MeshStandardMaterial({ map: oakTex, roughness: 0.55, metalness: 0 }),
        pine: new THREE.MeshStandardMaterial({ map: pineTex, roughness: 0.75 }),
        log: new THREE.MeshStandardMaterial({ map: logTex, roughness: 0.85 }),
        timber: new THREE.MeshStandardMaterial({ color: 0x8a6842, roughness: 0.8 }),
        terracotta: new THREE.MeshStandardMaterial({ map: terracottaTex, roughness: 0.7 }),
        slate: new THREE.MeshStandardMaterial({ map: slateTex, roughness: 0.6 }),
        zellige: new THREE.MeshStandardMaterial({ map: zelligeTex, roughness: 0.25, metalness: 0.05 }),
        walnut: new THREE.MeshStandardMaterial({ map: walnutTex, roughness: 0.45 }),
        walnutEdge: new THREE.MeshStandardMaterial({ color: 0x3c2516, roughness: 0.8 }),
        cabinet: new THREE.MeshStandardMaterial({ map: cabinetTex, roughness: 0.55 }),
        brass: new THREE.MeshStandardMaterial({ color: 0xb08a4a, roughness: 0.3, metalness: 0.9 }),
        iron: new THREE.MeshStandardMaterial({ color: 0x1c1c1e, roughness: 0.55, metalness: 0.6 }),
        steel: new THREE.MeshStandardMaterial({ color: 0x5c6066, roughness: 0.35, metalness: 0.8 }),
        porcelain: new THREE.MeshStandardMaterial({ color: 0xe9e6df, roughness: 0.25 }),
        leather: new THREE.MeshStandardMaterial({ map: leatherTex, roughness: 0.48, metalness: 0.02 }),
        linen: new THREE.MeshStandardMaterial({ color: 0xd8d0c0, roughness: 0.95 }),
        mattress: new THREE.MeshStandardMaterial({ color: 0xe4ddd0, roughness: 0.95 }),
        blanketRed: new THREE.MeshStandardMaterial({ map: plaidTex("#7b2a22", "#2a2422", "#d8c08a"), roughness: 1 }),
        blanketGreen: new THREE.MeshStandardMaterial({ map: plaidTex("#2e3f33", "#1b1d1c", "#c99b54"), roughness: 1 }),
        rug: new THREE.MeshStandardMaterial({ map: rugTex, roughness: 1 }),
        frame: new THREE.MeshStandardMaterial({ color: 0xece9e2, roughness: 0.5 }),
        casing: new THREE.MeshStandardMaterial({ color: 0xb99366, roughness: 0.7 }),
        glass: new THREE.MeshStandardMaterial({ color: 0x8ea3bd, roughness: 0.05, metalness: 0.2, transparent: true, opacity: 0.16, depthWrite: false }),
        cutTop: new THREE.MeshStandardMaterial({ color: 0xcdb48a, roughness: 0.9 }),
        shade: new THREE.MeshStandardMaterial({ color: 0xe8dcc0, roughness: 0.9, emissive: 0xffb866, emissiveIntensity: 0, side: THREE.DoubleSide }),
        bulb: new THREE.MeshStandardMaterial({ color: 0xffe2b0, emissive: 0xffc07a, emissiveIntensity: 0 }),
        fire: new THREE.MeshStandardMaterial({ color: 0x120604, emissive: 0xffffff, emissiveMap: fireTex, emissiveIntensity: 0 }),
        firewood: new THREE.MeshStandardMaterial({ map: logTex, color: 0xb09070, roughness: 0.9 }),
        deck: new THREE.MeshStandardMaterial({ color: 0x3f2a1c, roughness: 0.8 }),
        hog: new THREE.MeshStandardMaterial({ map: hogTex, transparent: true, alphaTest: 0.4, side: THREE.DoubleSide, roughness: 0.5, metalness: 0.6 }),
        railMetal: new THREE.MeshStandardMaterial({ color: 0x2b2e33, roughness: 0.45, metalness: 0.7 }),
        ground: new THREE.MeshStandardMaterial({ color: 0x1e2219, roughness: 1 }),
        treeDark: new THREE.MeshStandardMaterial({ color: 0x14211b, roughness: 1 }),
        treeMid: new THREE.MeshStandardMaterial({ color: 0x1b2b22, roughness: 1 }),
        trunk: new THREE.MeshStandardMaterial({ color: 0x2a211b, roughness: 1 }),
        black: new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.4 }),
        jar: new THREE.MeshStandardMaterial({ color: 0xbfae8c, roughness: 0.5 }),
        jarDark: new THREE.MeshStandardMaterial({ color: 0x5a3b2a, roughness: 0.5 })
    };

    // Hog wire keeps a true 4" x 6" grid whatever the panel size (panel UVs run in metres)
    function hogMat() {
        const m = M.hog.clone();
        m.map = hogTex.clone();
        m.map.needsUpdate = true;
        m.map.repeat.set(1 / 0.1, 1 / 0.15);
        return m;
    }

    // ---------- Geometry helpers ----------
    // Merges many boxes into one mesh; UVs run in metres so tiled textures keep their scale.
    class Boxes {
        constructor() {
            this.geos = [];
        }

        box(w, h, d, x, y, z, rx = 0, ry = 0, rz = 0) {
            const g = new THREE.BoxGeometry(w, h, d);
            // Rescale UVs to metres per face
            const uv = g.attributes.uv;
            const sizes = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
            for (let f = 0; f < 6; f += 1) {
                for (let v = 0; v < 4; v += 1) {
                    const i = f * 4 + v;
                    uv.setXY(i, uv.getX(i) * sizes[f][0], uv.getY(i) * sizes[f][1]);
                }
            }
            g.rotateX(rx);
            g.rotateY(ry);
            g.rotateZ(rz);
            g.translate(x, y, z);
            this.geos.push(g.toNonIndexed());
            return this;
        }

        mesh(mat, parent, cast = true) {
            if (!this.geos.length) {
                return null;
            }
            const merged = mergeGeos(this.geos);
            const m = new THREE.Mesh(merged, mat);
            m.castShadow = cast;
            m.receiveShadow = true;
            parent.add(m);
            return m;
        }
    }

    function mergeGeos(geos) {
        let count = 0;
        geos.forEach((g) => { count += g.attributes.position.count; });
        const pos = new Float32Array(count * 3);
        const nor = new Float32Array(count * 3);
        const uvs = new Float32Array(count * 2);
        let o = 0;
        geos.forEach((g) => {
            pos.set(g.attributes.position.array, o * 3);
            nor.set(g.attributes.normal.array, o * 3);
            uvs.set(g.attributes.uv.array, o * 2);
            o += g.attributes.position.count;
        });
        const out = new THREE.BufferGeometry();
        out.setAttribute("position", new THREE.BufferAttribute(pos, 3));
        out.setAttribute("normal", new THREE.BufferAttribute(nor, 3));
        out.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
        return out;
    }

    function mesh(geo, mat, parent, x = 0, y = 0, z = 0, cast = true) {
        const m = new THREE.Mesh(geo, mat);
        m.position.set(x, y, z);
        m.castShadow = cast;
        m.receiveShadow = true;
        parent.add(m);
        return m;
    }

    function box(mat, w, h, d, x, y, z, parent) {
        const b = new Boxes();
        b.box(w, h, d, x, y, z);
        return b.mesh(mat, parent);
    }

    // Plane facing +Z in local space, UVs in metres
    function panel(mat, w, h, parent, x, y, z, ry = 0) {
        const g = new THREE.PlaneGeometry(w, h);
        const uv = g.attributes.uv;
        for (let i = 0; i < uv.count; i += 1) {
            uv.setXY(i, uv.getX(i) * w, uv.getY(i) * h);
        }
        const m = mesh(g, mat, parent, x, y, z, false);
        m.rotation.y = ry;
        return m;
    }

    // Cylinder between two points
    function rod(mat, r, a, b, parent, seg = 10) {
        const dir = new THREE.Vector3().subVectors(b, a);
        const len = dir.length();
        const g = new THREE.CylinderGeometry(r, r, len, seg);
        const m = mesh(g, mat, parent);
        m.position.copy(a).addScaledVector(dir, 0.5);
        m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
        return m;
    }

    // Extruded wall from an outline in (s, y) with rectangular holes [s0, s1, y0, y1]
    function wallShape(outline, holes) {
        const shape = new THREE.Shape();
        outline.forEach(([s, y], i) => (i ? shape.lineTo(s, y) : shape.moveTo(s, y)));
        shape.closePath();
        holes.forEach(([s0, s1, y0, y1]) => {
            const p = new THREE.Path();
            p.moveTo(s0, y0);
            p.lineTo(s0, y1);
            p.lineTo(s1, y1);
            p.lineTo(s1, y0);
            p.closePath();
            shape.holes.push(p);
        });
        return new THREE.ExtrudeGeometry(shape, { depth: WT, bevelEnabled: false });
    }

    // Live-edge slab: straight back edge at z0, wavy front edge around z1, extruded down by t
    function liveEdgeSlab(x0, x1, z0, z1, t, waviness, edgeEnds = false) {
        const shape = new THREE.Shape();
        const n = 28;
        // Shape coords: (x, -z) so that rotating -90 deg about X lays it flat
        const wav = (x) => {
            const u = (x - x0) / (x1 - x0);
            return Math.sin(u * 7.1 + 1.3) * waviness * 0.6 + Math.sin(u * 17.3) * waviness * 0.3 + Math.sin(u * 3.1) * waviness;
        };
        const endWav = (u) => (edgeEnds ? Math.sin(u * Math.PI) * waviness * 1.4 : 0);
        shape.moveTo(x0 - endWav(0), -z0);
        shape.lineTo(x1 + endWav(0), -z0);
        for (let i = 1; i <= 6; i += 1) {
            const u = i / 6;
            shape.lineTo(x1 + endWav(u) * (edgeEnds ? 1 : 0), -(z0 + (z1 - z0) * u));
        }
        for (let i = n; i >= 0; i -= 1) {
            const x = x0 + ((x1 - x0) * i) / n;
            shape.lineTo(x, -(z1 + wav(x)));
        }
        for (let i = 5; i >= 1; i -= 1) {
            const u = i / 6;
            shape.lineTo(x0 - endWav(u) * (edgeEnds ? 1 : 0), -(z0 + (z1 - z0) * u));
        }
        shape.closePath();
        const g = new THREE.ExtrudeGeometry(shape, { depth: t, bevelEnabled: true, bevelThickness: 0.006, bevelSize: 0.006, bevelSegments: 1 });
        g.rotateX(-Math.PI / 2);
        // UVs: ExtrudeGeometry caps use shape coords (metres) already
        return g;
    }

    // ---------- Build steps ----------
    // Each step is a group that drops into place when the timeline reaches it.
    const stages = [];
    function stage(short, name, note) {
        const st = { short, name, note, steps: [] };
        stages.push(st);
        return st;
    }
    function step(st) {
        const g = new THREE.Group();
        g.userData.appearAt = -Infinity;
        scene.add(g);
        st.steps.push(g);
        return g;
    }

    // ===== Outside: twilight forest, deck, hillside (always present) =====
    const outside = new THREE.Group();
    scene.add(outside);
    {
        const sky = new THREE.Mesh(new THREE.SphereGeometry(180, 32, 16), new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide, fog: false }));
        sky.position.y = -10;
        outside.add(sky);
        M.sky = sky.material;

        const ground = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), M.ground);
        ground.rotation.x = -Math.PI / 2;
        ground.position.y = LOWER_Y - 0.1;
        ground.receiveShadow = true;
        outside.add(ground);

        // Hillside rising behind the kitchen wall
        const hill = new THREE.Mesh(new THREE.PlaneGeometry(400, 60), M.ground);
        hill.rotation.x = -Math.PI / 2 + 0.32;
        hill.position.set(0, LOWER_Y + 5, -IZ - WT - 30);
        outside.add(hill);

        // Wrap-around deck beyond the sliding door
        const dx0 = IX + WT;
        const dx1 = dx0 + 3.0;
        const dz0 = -IZ - WT - 3.0;
        const dz1 = IZ + WT;
        const deck = new Boxes();
        for (let z = dz0; z < dz1; z += 0.15) {
            deck.box(dx1 - dx0, 0.03, 0.135, (dx0 + dx1) / 2, -0.02, z + 0.07);
        }
        for (let x = -IX - WT; x < dx0; x += 0.15) {
            deck.box(0.135, 0.03, 3.0, x + 0.07, -0.02, -IZ - WT - 1.5);
        }
        deck.mesh(M.deck, outside);
        const rail = new Boxes();
        const railH = 1.0;
        for (let z = dz0; z <= dz1 + 0.01; z += 1.4) {
            rail.box(0.06, railH, 0.06, dx1 - 0.05, railH / 2, z);
        }
        rail.box(0.08, 0.05, dz1 - dz0, dx1 - 0.05, railH, (dz0 + dz1) / 2);
        for (let x = -IX - WT; x <= dx1; x += 1.4) {
            rail.box(0.06, railH, 0.06, x, railH / 2, dz0 + 0.05);
        }
        rail.box(dx1 + IX + WT, 0.05, 0.08, (dx1 - IX - WT) / 2, railH, dz0 + 0.05);
        rail.mesh(M.railMetal, outside);
        panel(hogMat(), dz1 - dz0, railH - 0.1, outside, dx1 - 0.05, railH / 2, (dz0 + dz1) / 2, Math.PI / 2);
        panel(hogMat(), dx1 + IX + WT, railH - 0.1, outside, (dx1 - IX - WT) / 2, railH / 2, dz0 + 0.05);

        // Conifers: stacked cones in dark blue-greens, thinning out with distance
        const cone = new THREE.ConeGeometry(1, 1, 7);
        const trunkGeo = new THREE.CylinderGeometry(0.12, 0.2, 1, 6);
        const trees = [];
        for (let i = 0; i < 220; i += 1) {
            const a = rand() * Math.PI * 2;
            const r = 11 + Math.pow(rand(), 0.8) * 60;
            const x = Math.cos(a) * r;
            const z = Math.sin(a) * r;
            if (x > 3 && x < 15 && z > -11 && z < 7 && r < 16) {
                continue; // keep the deck view open
            }
            const hillLift = z < -IZ - 4 ? Math.min(14, (-IZ - 4 - z) * 0.33) : 0;
            trees.push([x, LOWER_Y - 0.1 + hillLift, z, 9 + rand() * 9]);
        }
        const layers = 4;
        const coneMesh = new THREE.InstancedMesh(cone, M.treeDark, trees.length * layers);
        const coneMesh2 = new THREE.InstancedMesh(cone, M.treeMid, trees.length * layers);
        const trunkMesh = new THREE.InstancedMesh(trunkGeo, M.trunk, trees.length);
        const mtx = new THREE.Matrix4();
        const q = new THREE.Quaternion();
        let ci = 0;
        trees.forEach(([x, y, z, h], ti) => {
            mtx.compose(new THREE.Vector3(x, y + h * 0.15, z), q, new THREE.Vector3(1, h * 0.3, 1));
            trunkMesh.setMatrixAt(ti, mtx);
            for (let l = 0; l < layers; l += 1) {
                const u = l / layers;
                const rad = (1 - u) * h * 0.2 + 0.4;
                const ch = h * 0.42;
                mtx.compose(new THREE.Vector3(x, y + h * 0.2 + u * h * 0.62 + ch / 2, z), q, new THREE.Vector3(rad, ch, rad));
                (l % 2 ? coneMesh2 : coneMesh).setMatrixAt(ci, mtx);
                if (l % 2) {
                    coneMesh.setMatrixAt(ci, new THREE.Matrix4().makeScale(0, 0, 0));
                } else {
                    coneMesh2.setMatrixAt(ci, new THREE.Matrix4().makeScale(0, 0, 0));
                }
                ci += 1;
            }
        });
        outside.add(coneMesh, coneMesh2, trunkMesh);
    }

    // Floor rectangles [x0, x1, z0, z1] covering z0..z1, leaving the stair opening out
    function floorPieces(z0, z1) {
        const out = [[-IX, STAIR_X0, z0, z1]];
        if (STAIR_Z0 > z0) {
            out.push([STAIR_X0, IX, z0, Math.min(z1, STAIR_Z0)]);
        }
        return out.filter(([a, b, c, d]) => b - a > 0.01 && d - c > 0.01);
    }

    // ===== Stage 1: concrete shell =====
    const sShell = stage("Shell", "Bare concrete shell", "The ICF walls get their trowelled concrete finish. The window and door openings are still raw.");
    const OPENINGS = {
        // Tall wall, deck end first: two tall double-hungs, the terracotta column (x = 0), a small window
        front: [[2.0, 2.75, 0.8, 2.3], [0.85, 1.6, 0.8, 2.3], [-3.4, -2.55, 0.95, 1.95]],  // s = x
        // Kitchen: one 40" slider over the sink; small window in the bath
        back: [[-0.81, 0.21, 1.15, 1.85], [-3.29, -2.71, 1.1, 1.8]],                        // s = x
        // Deck wall: sliding door, and one big fixed pane near the woodstove-wall corner
        deck: [[DOOR_Z0, DOOR_Z1, 0.05, 2.1], [IZ - 1.65, IZ - 0.4, 0.8, 2.3]],             // s = z
        // Garage wall: two small high windows, one either side of the bed headboard
        garage: [[-1.7, -1.1, 0.95, 1.95], [2.0, 2.6, 1.8, 2.3]]                            // s = z (world)
    };
    {
        const front = step(sShell);
        const g1 = wallShape([[-IX - WT, LOWER_Y], [IX + WT, LOWER_Y], [IX + WT, ceilY(IZ) + 0.4], [-IX - WT, ceilY(IZ) + 0.4]], OPENINGS.front);
        mesh(g1, M.concrete, front, 0, 0, IZ);

        const back = step(sShell);
        const g2 = wallShape([[-IX - WT, LOWER_Y], [IX + WT, LOWER_Y], [IX + WT, ceilY(-IZ) + 0.4], [-IX - WT, ceilY(-IZ) + 0.4]], OPENINGS.back);
        mesh(g2, M.concrete, back, 0, 0, -IZ - WT);

        // Side walls follow the roof slope. +X: local s = world z; -X: local s = -world z.
        const deckWall = step(sShell);
        const g3 = wallShape([[-IZ, LOWER_Y], [IZ, LOWER_Y], [IZ, ceilY(IZ) + 0.4], [-IZ, ceilY(-IZ) + 0.4]], OPENINGS.deck);
        const m3 = mesh(g3, M.concrete, deckWall, IX + WT, 0, 0);
        m3.rotation.y = -Math.PI / 2;

        const garageWall = step(sShell);
        const g4 = wallShape([[-IZ, LOWER_Y], [IZ, LOWER_Y], [IZ, ceilY(-IZ) + 0.4], [-IZ, ceilY(IZ) + 0.4]], OPENINGS.garage.map(([z0, z1, y0, y1]) => [-z1, -z0, y0, y1]));
        const m4 = mesh(g4, M.concrete, garageWall, -IX - WT, 0, 0);
        m4.rotation.y = Math.PI / 2;

        // Plywood subfloor with the stair opening, and the stairwell below
        const sub = step(sShell);
        const b = new Boxes();
        floorPieces(-IZ, IZ).forEach(([x0, x1, z0, z1]) => b.box(x1 - x0, 0.04, z1 - z0, (x0 + x1) / 2, -0.05, (z0 + z1) / 2));
        b.mesh(M.ply, sub);
        const well = new Boxes();
        const wl = STAIR_Z1 - STAIR_Z0;
        well.box(0.12, -LOWER_Y, wl, STAIR_X0 - 0.06, LOWER_Y / 2, (STAIR_Z0 + STAIR_Z1) / 2);     // stairwell side wall
        well.box(IX - STAIR_X0, 0.36, 0.05, (STAIR_X0 + IX) / 2, -0.25, STAIR_Z0 - 0.02);         // floor edge at the top
        well.box(IX - STAIR_X0 + 0.2, 0.05, wl + 0.4, (STAIR_X0 + IX) / 2, LOWER_Y, (STAIR_Z0 + STAIR_Z1) / 2);
        well.mesh(M.concreteDark, sub);
    }

    // ===== Stage 2: log beams and ceiling =====
    const sBeams = stage("Beams", "Log beams and ceiling", "Six peeled logs run from the low wall to the tall one, and the pine ceiling boards go on above them.");
    {
        const dirZ = new THREE.Vector3(0, SLOPE, 1).normalize();
        const len = (IZ * 2 + 0.5) / dirZ.z;
        BEAM_XS.forEach((x, i) => {
            const st = step(sBeams);
            const geo = new THREE.CylinderGeometry(BEAM_R, BEAM_R * 1.08, len, 18, 12);
            // Hand-peeled logs are never round: bulge and wander a little along the length
            const p = geo.attributes.position;
            for (let k = 0; k < p.count; k += 1) {
                const px = p.getX(k);
                const py = p.getY(k);
                const pz = p.getZ(k);
                const ang = Math.atan2(pz, px);
                const f = 1 + Math.sin(py * 1.7 + i * 2.1) * 0.05 + Math.sin(ang * 3 + py * 0.9 + i) * 0.035;
                p.setXYZ(k, px * f, py, pz * f);
            }
            geo.computeVertexNormals();
            const tex = M.log.map.clone();
            tex.needsUpdate = true;
            tex.repeat.set(1, len / 2.5);
            tex.offset.set(i * 0.37, i * 0.21);
            const mat = M.log.clone();
            mat.map = tex;
            const m = mesh(geo, mat, st);
            m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dirZ);
            m.position.set(x, ceilY(0) - BEAM_R + 0.02, 0);
            m.userData.beam = true;
        });
        // Ceiling boards in three runs
        const runs = 3;
        const span = IZ * 2;
        for (let r = 0; r < runs; r += 1) {
            const st = step(sBeams);
            const z0 = -IZ + (span / runs) * r;
            const z1 = z0 + span / runs;
            const zc = (z0 + z1) / 2;
            const runLen = (z1 - z0) / Math.cos(Math.atan(SLOPE));
            const g = new THREE.PlaneGeometry(IX * 2, runLen);
            const uv = g.attributes.uv;
            for (let k = 0; k < uv.count; k += 1) {
                uv.setXY(k, uv.getX(k) * IX * 2 * 0.8, uv.getY(k) * runLen * 0.4 + r * 0.3);
            }
            const m = mesh(g, M.pine, st, 0, ceilY(zc), zc, false);
            m.rotation.x = Math.PI / 2 - Math.atan(SLOPE);
        }
    }

    // ===== Stage 3: oak floor =====
    const sFloor = stage("Oak floor", "White oak floor", "Five-inch white oak boards are laid across the room, wall to wall.");
    {
        const strips = 4;
        for (let r = 0; r < strips; r += 1) {
            const st = step(sFloor);
            const z0 = -IZ + ((IZ * 2) / strips) * r;
            const z1 = z0 + (IZ * 2) / strips;
            const b = new Boxes();
            floorPieces(z0, z1).forEach(([a, e, c, d]) => b.box(e - a, 0.02, d - c, (a + e) / 2, -0.01, (c + d) / 2));
            b.mesh(M.oak, st, false);
        }
    }

    // ===== Stage 4: stair =====
    const sStair = stage("Stair", "Interior stair", "The stair climbs along the deck wall from the garage and lands just before the sliding door.");
    const stairGroup = new THREE.Group();
    {
        const risers = STAIR_RISERS;
        const rise = -LOWER_Y / risers;
        const run = STAIR_RUN;
        const w = IX - STAIR_X0 - 0.06;
        const cx = (STAIR_X0 + IX) / 2 + 0.03;
        const parts = 3;
        for (let p = 0; p < parts; p += 1) {
            const st = step(sStair);
            const treads = new Boxes();
            const stringers = new Boxes();
            const k0 = Math.round((p * (risers - 1)) / parts) + 1;
            const k1 = Math.round(((p + 1) * (risers - 1)) / parts);
            for (let k = k0; k <= k1; k += 1) {
                const y = -k * rise;
                const z = STAIR_Z0 + (k - 0.5) * run;
                treads.box(w, 0.045, run + 0.03, cx, y - 0.0225, z);
            }
            treads.mesh(M.oak, st);
            const ang = Math.atan2(rise, run);
            const za = STAIR_Z0 + (k0 - 1) * run;
            const zb = STAIR_Z0 + k1 * run;
            const ya = -(k0 - 1) * rise - 0.25;
            const yb = -k1 * rise - 0.25;
            const len = Math.hypot(zb - za, ya - yb);
            stringers.box(0.07, 0.3, len, STAIR_X0 + 0.05, (ya + yb) / 2, (za + zb) / 2, ang, 0, 0);
            stringers.mesh(M.timber, st);
            stairGroup.add(st);
        }
        // Guard along the open side of the stairwell: timber posts, rail and hog wire like the deck
        const st = step(sStair);
        const gr = new Boxes();
        const gx = STAIR_X0 - 0.03;
        const gl = STAIR_Z1 - STAIR_Z0;
        // One straight run from the stair head to the front wall
        const posts = [STAIR_Z0 + 0.06, STAIR_Z0 + gl / 3, STAIR_Z0 + (gl * 2) / 3, STAIR_Z1 - 0.06];
        posts.forEach((z) => gr.box(0.1, 1.0, 0.1, gx, 0.5, z));
        gr.box(0.12, 0.06, gl, gx, 1.02, (STAIR_Z0 + STAIR_Z1) / 2);
        gr.mesh(M.timber, st);
        panel(hogMat(), gl - 0.1, 0.88, st, gx, 0.5, (STAIR_Z0 + STAIR_Z1) / 2, Math.PI / 2);
        stairGroup.add(st);
    }

    // ===== Stage 5: kitchen =====
    const sKitchen = stage("Kitchen", "Kitchen", "Cabinets, green glazed tile, live-edge walnut counters and an island to gather around.");
    const kitchenGroup = new THREE.Group();
    const KX0 = -2.4;
    const KX1 = 2.2;
    const BACK = -IZ;
    {
        const ctrH = 0.9;
        // Base cabinets with shaker doors and brass pulls
        const cab = step(sKitchen);
        const b = new Boxes();
        b.box(KX1 - KX0, 0.1, 0.52, (KX0 + KX1) / 2, 0.05, BACK + 0.28);          // toe kick
        b.box(KX1 - KX0, ctrH - 0.14, 0.58, (KX0 + KX1) / 2, 0.1 + (ctrH - 0.14) / 2, BACK + 0.29);
        const doorW = (KX1 - KX0) / 6;
        for (let i = 0; i < 6; i += 1) {
            const x = KX0 + doorW * (i + 0.5);
            if (i === 4) {
                continue; // range goes here
            }
            b.box(doorW - 0.02, ctrH - 0.18, 0.02, x, 0.12 + (ctrH - 0.18) / 2, BACK + 0.59);
            b.box(doorW - 0.14, ctrH - 0.32, 0.02, x, 0.12 + (ctrH - 0.18) / 2, BACK + 0.6);
        }
        b.mesh(M.cabinet, cab);
        const pulls = new Boxes();
        for (let i = 0; i < 6; i += 1) {
            if (i !== 4) {
                pulls.box(0.12, 0.015, 0.025, KX0 + doorW * (i + 0.5), ctrH - 0.12, BACK + 0.625);
            }
        }
        pulls.mesh(M.brass, cab);
        // Range in the gap
        const rx = KX0 + doorW * 4.5;
        const range = new Boxes();
        range.box(doorW - 0.02, ctrH - 0.02, 0.6, rx, (ctrH - 0.02) / 2, BACK + 0.3);
        range.mesh(M.iron, cab);
        box(M.black, doorW - 0.14, 0.38, 0.01, rx, 0.42, BACK + 0.605, cab);
        rod(M.steel, 0.012, new THREE.Vector3(rx - 0.2, 0.7, BACK + 0.63), new THREE.Vector3(rx + 0.2, 0.7, BACK + 0.63), cab);
        // Counter-depth fridge at the stair end
        const fridge = new Boxes();
        fridge.box(0.6, 1.85, 0.62, KX1 + 0.32, 0.925, BACK + 0.31);
        fridge.mesh(M.steel, cab);
        rod(M.iron, 0.012, new THREE.Vector3(KX1 + 0.08, 0.5, BACK + 0.64), new THREE.Vector3(KX1 + 0.08, 1.5, BACK + 0.64), cab);
        kitchenGroup.add(cab);

        // Backsplash tile from the counter to just above the window heads, cut around both windows
        const tile = step(sKitchen);
        const top = 1.95;
        const bs = new THREE.Shape();
        bs.moveTo(KX0, ctrH);
        bs.lineTo(KX1, ctrH);
        bs.lineTo(KX1, top);
        bs.lineTo(KX0, top);
        bs.closePath();
        OPENINGS.back.slice(0, 1).forEach(([a, b, y0, y1]) => {
            const h = new THREE.Path();
            h.moveTo(a, y0);
            h.lineTo(a, y1);
            h.lineTo(b, y1);
            h.lineTo(b, y0);
            h.closePath();
            bs.holes.push(h);
        });
        mesh(new THREE.ShapeGeometry(bs), M.zellige, tile, 0, 0, BACK + 0.004, false);
        kitchenGroup.add(tile);
        const [wx0, wx1] = OPENINGS.back[0];

        // Live-edge walnut counter with a sink under the window
        const ctr = step(sKitchen);
        const cGeo = liveEdgeSlab(KX0, KX1, BACK, BACK + 0.62, 0.05, 0.03);
        mesh(cGeo, M.walnut, ctr, 0, ctrH - 0.05, 0);
        const sinkX = (wx0 + wx1) / 2;
        box(M.steel, 0.6, 0.012, 0.42, sinkX, ctrH + 0.003, BACK + 0.32, ctr);
        box(M.black, 0.54, 0.01, 0.36, sinkX, ctrH + 0.007, BACK + 0.32, ctr);
        rod(M.brass, 0.014, new THREE.Vector3(sinkX, ctrH, BACK + 0.08), new THREE.Vector3(sinkX, ctrH + 0.32, BACK + 0.08), ctr);
        rod(M.brass, 0.012, new THREE.Vector3(sinkX, ctrH + 0.32, BACK + 0.08), new THREE.Vector3(sinkX, ctrH + 0.32, BACK + 0.26), ctr);
        rod(M.brass, 0.012, new THREE.Vector3(sinkX, ctrH + 0.32, BACK + 0.26), new THREE.Vector3(sinkX, ctrH + 0.22, BACK + 0.26), ctr);
        box(M.black, 0.5, 0.01, 0.5, rx, ctrH + 0.003, BACK + 0.32, ctr);   // cooktop glass
        kitchenGroup.add(ctr);

        // Open walnut shelves with jars, right of the window
        const shelves = step(sKitchen);
        [1.45, 1.78].forEach((y, si) => {
            const sg = liveEdgeSlab(0.5, 1.8, BACK, BACK + 0.24, 0.04, 0.015);
            mesh(sg, M.walnut, shelves, 0, y, 0);
            [0.7, 1.15].forEach((bx) => box(M.iron, 0.03, 0.12, 0.2, bx, y - 0.06, BACK + 0.1, shelves));
            for (let j = 0; j < 5; j += 1) {
                const h = 0.1 + rand() * 0.12;
                mesh(new THREE.CylinderGeometry(0.045, 0.045, h, 12), j % 2 ? M.jar : M.jarDark, shelves, 0.6 + j * 0.24 + si * 0.08, y + 0.04 + h / 2, BACK + 0.12);
            }
        });
        kitchenGroup.add(shelves);

        // Island: dark base, big live-edge top overhanging toward the room for stools
        const islandBase = step(sKitchen);
        const IX0 = -1.5;
        const IX1 = 1.7;
        const IZ0 = -IZ + 1.75;
        box(M.cabinet, IX1 - IX0, ctrH - 0.05, 0.55, (IX0 + IX1) / 2, (ctrH - 0.05) / 2, IZ0 + 0.3, islandBase);
        const panels = new Boxes();
        for (let i = 0; i < 4; i += 1) {
            const w = (IX1 - IX0) / 4;  // four panels
            panels.box(w - 0.03, ctrH - 0.2, 0.02, IX0 + w * (i + 0.5), 0.1 + (ctrH - 0.2) / 2, IZ0 + 0.015);
        }
        panels.mesh(M.cabinet, islandBase);
        kitchenGroup.add(islandBase);

        const islandTop = step(sKitchen);
        const tGeo = liveEdgeSlab(IX0 - 0.12, IX1 + 0.12, IZ0 - 0.04, IZ0 + 0.88, 0.06, 0.045, true);
        mesh(tGeo, M.walnut, islandTop, 0, ctrH - 0.06, 0);
        kitchenGroup.add(islandTop);
    }

    // ===== Stage 6: bathroom (cut away) =====
    const sBath = stage("Bath", "Bathroom, cut away", "The bath tucks into the corner by the garage. The shower drops straight out of one of the big logs.");
    const bathGroup = new THREE.Group();
    {
        const BX1 = -IX + 2.0;      // partition along x
        const BZ1 = -IZ + 1.9;      // partition along z
        const cutH = 1.15;          // cut-away height
        const parts = step(sBath);
        const p = new Boxes();
        p.box(BX1 + IX, cutH, 0.1, (BX1 - IX) / 2, cutH / 2, BZ1);
        p.box(0.1, cutH, 0.42, BX1, cutH / 2, -IZ + 0.21);                    // stub beside the back wall
        p.box(0.1, cutH, 0.38, BX1, cutH / 2, BZ1 - 0.19);                    // door gap between
        p.mesh(M.concrete, parts);
        const cut = new Boxes();
        cut.box(BX1 + IX + 0.1, 0.012, 0.1, (BX1 - IX) / 2 + 0.05, cutH + 0.006, BZ1);
        cut.box(0.1, 0.012, 0.42, BX1, cutH + 0.006, -IZ + 0.21);
        cut.box(0.1, 0.012, 0.38, BX1, cutH + 0.006, BZ1 - 0.19);
        cut.mesh(M.cutTop, parts);
        bathGroup.add(parts);

        // Shower: green tile on the two outside walls, a glass panel, and the floor pan
        const SX1 = -IX + 0.93;
        const SZ1 = -IZ + 0.83;
        const sh = step(sBath);
        panel(M.zellige, SX1 + IX, 2.1, sh, (SX1 - IX) / 2, 1.05, -IZ + 0.004);
        panel(M.zellige, SZ1 + IZ, 2.1, sh, -IX + 0.004, 1.05, (SZ1 - IZ) / 2, Math.PI / 2);
        box(M.slate, SX1 + IX, 0.04, SZ1 + IZ, (SX1 - IX) / 2, 0.02, (SZ1 - IZ) / 2, sh);
        const gl = box(M.glass, 0.012, 1.95, 0.8, SX1, 1.0, -IZ + 0.42, sh);
        gl.castShadow = false;
        box(M.brass, 0.02, 1.95, 0.02, SX1, 1.0, -IZ + 0.82, sh);
        bathGroup.add(sh);

        // Shower pipe straight down from the wall-side log, rain head and valve
        const fix = step(sBath);
        const bx = BEAM_XS[0];
        const hz = -IZ + 0.38;
        const logBottom = ceilY(hz) - BEAM_R * 2 + 0.03;
        const a = new THREE.Vector3(bx, logBottom + 0.02, hz);
        const b = new THREE.Vector3(bx, 2.25, hz);
        const c = new THREE.Vector3(-IX + 0.48, 2.25, hz);
        rod(M.brass, 0.016, a, b, fix);
        rod(M.brass, 0.016, b, c, fix);
        mesh(new THREE.SphereGeometry(0.022, 8, 8), M.brass, fix, b.x, b.y, b.z);
        mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.015, 24), M.brass, fix, c.x, c.y - 0.04, c.z);
        rod(M.brass, 0.012, new THREE.Vector3(c.x, c.y, c.z), new THREE.Vector3(c.x, c.y - 0.04, c.z), fix);
        mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.02, 16), M.brass, fix, -IX + 0.01, 1.1, -IZ + 0.53).rotation.z = Math.PI / 2;
        box(M.brass, 0.08, 0.015, 0.015, -IX + 0.05, 1.1, -IZ + 0.53, fix);
        bathGroup.add(fix);

        // Toilet and live-edge vanity with a vessel sink and round mirror
        const ware = step(sBath);
        const tx = -IX + 0.38;
        const tz = -IZ + 1.28;
        box(M.porcelain, 0.36, 0.38, 0.18, -IX + 0.1, 0.62, tz, ware);
        mesh(new THREE.CylinderGeometry(0.19, 0.15, 0.4, 20), M.porcelain, ware, tx + 0.05, 0.2, tz);
        mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.03, 20), M.porcelain, ware, tx + 0.05, 0.41, tz);
        const VX = -3.0;            // vanity centre, under the bathroom window
        const vGeo = liveEdgeSlab(VX - 0.29, VX + 0.29, -IZ, -IZ + 0.46, 0.05, 0.02);
        mesh(vGeo, M.walnut, ware, 0, 0.82, 0);
        [VX - 0.21, VX + 0.22].forEach((x) => box(M.iron, 0.03, 0.8, 0.03, x, 0.4, -IZ + 0.36, ware));
        mesh(new THREE.SphereGeometry(0.16, 20, 12, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), M.porcelain, ware, VX, 0.99, -IZ + 0.24).rotation.x = Math.PI;
        rod(M.brass, 0.01, new THREE.Vector3(VX + 0.15, 0.87, -IZ + 0.1), new THREE.Vector3(VX + 0.15, 1.12, -IZ + 0.1), ware);
        rod(M.brass, 0.008, new THREE.Vector3(VX + 0.15, 1.12, -IZ + 0.1), new THREE.Vector3(VX + 0.05, 1.12, -IZ + 0.2), ware);
        bathGroup.add(ware);
    }

    // ===== Stage 7: queen bed with a log-and-slab headboard on the garage wall =====
    const sBunks = stage("Bed", "Timber bed", "A queen bed with a headboard of peeled log posts and a live-edge walnut slab, set against the wall above the garage door.");
    const bunkGroup = new THREE.Group();
    {
        const zc = 0.45;                 // centred between the two high windows
        const wallX = -IX;
        const bw = 1.62;                 // frame width (queen mattress 60" + rails)
        const bl = 2.12;                 // frame length (80" + rails)
        const x0 = wallX + 0.16;
        const x1 = x0 + bl;
        const z0 = zc - bw / 2;
        const z1 = zc + bw / 2;

        // Headboard: two peeled log posts, a live-edge walnut slab between them, pegged rails
        const head = step(sBunks);
        const postZ = [zc - 1.08, zc + 1.08];
        postZ.forEach((z) => {
            mesh(new THREE.CylinderGeometry(0.125, 0.14, 1.78, 16), M.log, head, wallX + 0.17, 0.89, z);
            mesh(new THREE.CylinderGeometry(0.13, 0.11, 0.06, 16), M.log, head, wallX + 0.17, 1.8, z);
        });
        const slab = liveEdgeSlab(zc - 0.97, zc + 0.97, 0.5, 1.4, 0.075, 0.07, true);
        slab.rotateX(-Math.PI / 2);
        slab.rotateY(-Math.PI / 2);
        mesh(slab, M.walnut, head, wallX + 0.13, 0, 0);
        const hb = new Boxes();
        hb.box(0.12, 0.16, 2.16, wallX + 0.17, 0.42, zc);          // lower rail
        hb.box(0.1, 0.1, 2.16, wallX + 0.05, 1.62, zc);            // wall cleat the slab hangs from
        [zc - 0.98, zc + 0.98].forEach((z) => hb.box(0.05, 0.05, 0.05, wallX + 0.25, 0.42, z));   // pegs
        hb.mesh(M.timber, head);
        bunkGroup.add(head);

        // Frame: heavy timber rails on short legs
        const frame = step(sBunks);
        const f = new Boxes();
        f.box(bl, 0.22, 0.12, (x0 + x1) / 2, 0.27, z0 + 0.06);
        f.box(bl, 0.22, 0.12, (x0 + x1) / 2, 0.27, z1 - 0.06);
        f.box(0.14, 0.3, bw + 0.08, x1 - 0.07, 0.31, zc);           // footboard beam
        [[x1 - 0.07, z0 + 0.06], [x1 - 0.07, z1 - 0.06], [(x0 + x1) / 2, z0 + 0.06], [(x0 + x1) / 2, z1 - 0.06]].forEach(([x, z]) => f.box(0.14, 0.16, 0.14, x, 0.08, z));
        f.box(bl - 0.2, 0.03, bw - 0.24, (x0 + x1) / 2, 0.36, zc);  // slat deck
        f.mesh(M.timber, frame);
        bunkGroup.add(frame);

        // Bedding
        const beds = step(sBunks);
        box(M.mattress, bl - 0.14, 0.24, bw - 0.1, (x0 + x1) / 2 - 0.02, 0.5, zc, beds);
        box(M.linen, bl - 0.2, 0.06, bw - 0.02, (x0 + x1) / 2 + 0.04, 0.64, zc, beds);
        box(M.blanketRed, 0.62, 0.05, bw + 0.04, x1 - 0.42, 0.68, zc, beds);
        box(M.blanketRed, 0.62, 0.32, 0.03, x1 - 0.42, 0.53, z0 - 0.01, beds);
        box(M.blanketRed, 0.62, 0.32, 0.03, x1 - 0.42, 0.53, z1 + 0.01, beds);
        [zc - 0.38, zc + 0.38].forEach((z) => box(M.linen, 0.36, 0.16, 0.66, x0 + 0.28, 0.75, z, beds));
        box(M.blanketGreen, 0.3, 0.12, 0.5, x0 + 0.42, 0.73, zc, beds);
        bunkGroup.add(beds);

        // Nightstands: small timber boxes with walnut tops
        const lad = step(sBunks);
        const ns = new Boxes();
        [zc - 1.45, zc + 1.45].forEach((z) => {
            ns.box(0.44, 0.5, 0.44, wallX + 0.3, 0.25, z);
        });
        ns.mesh(M.timber, lad);
        [zc - 1.45, zc + 1.45].forEach((z) => {
            box(M.walnut, 0.5, 0.04, 0.5, wallX + 0.3, 0.52, z, lad);
            box(M.iron, 0.16, 0.22, 0.12, wallX + 0.28, 0.65, z, lad);    // stack of books / clock stand-in
        });
        bunkGroup.add(lad);
    }

    // ===== Stage 8: hearth =====
    const sHearth = stage("Hearth", "Woodstove and terracotta", "Square terracotta tile climbs the tall wall behind a tiled pedestal, and the woodstove goes on top.");
    const hearthGroup = new THREE.Group();
    const STOVE_Y = 0.42;
    const PED_D = 0.82;
    {
        const wall = step(sHearth);
        // Tiled column standing 4" off the wall; the returns are tiled too, running the other way
        const tw = 1.4;
        const th = ceilY(IZ);
        const off = 0.1;
        const col = new Boxes();
        col.box(tw, th, off, 0, th / 2, IZ - off / 2);
        col.mesh(M.terracotta, wall);
        hearthGroup.add(wall);

        const ped = step(sHearth);
        const pW = 1.75;
        const sides = new Boxes();
        sides.box(pW, STOVE_Y - 0.03, PED_D, 0, (STOVE_Y - 0.03) / 2, IZ - PED_D / 2);
        sides.mesh(M.terracotta, ped);
        box(M.slate, pW + 0.04, 0.03, PED_D + 0.02, 0, STOVE_Y - 0.015, IZ - PED_D / 2 - 0.01, ped);
        hearthGroup.add(ped);

        const stove = step(sHearth);
        const sx = 0;
        const sz = IZ - 0.45;
        const legH = 0.14;
        const bw = 0.56;
        const bh = 0.62;
        const bd = 0.5;
        const sb = new Boxes();
        [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([a, c]) => sb.box(0.05, legH, 0.05, sx + a * (bw / 2 - 0.05), STOVE_Y + legH / 2, sz + c * (bd / 2 - 0.05)));
        sb.box(bw, bh, bd, sx, STOVE_Y + legH + bh / 2, sz);
        sb.box(bw + 0.06, 0.04, bd + 0.06, sx, STOVE_Y + legH + bh + 0.02, sz);
        sb.box(bw + 0.04, 0.03, bd + 0.04, sx, STOVE_Y + legH, sz);
        sb.mesh(M.iron, stove);
        // Fire window: glows once the stove is lit
        const fireGeo = new THREE.PlaneGeometry(0.38, 0.3);
        const fire = mesh(fireGeo, M.fire, stove, sx, STOVE_Y + legH + bh * 0.48, sz - bd / 2 - 0.003, false);
        fire.rotation.y = Math.PI;
        box(M.iron, 0.44, 0.03, 0.02, sx, STOVE_Y + legH + bh * 0.48 + 0.17, sz - bd / 2 - 0.01, stove);
        box(M.iron, 0.44, 0.03, 0.02, sx, STOVE_Y + legH + bh * 0.48 - 0.17, sz - bd / 2 - 0.01, stove);
        rod(M.brass, 0.01, new THREE.Vector3(sx + 0.22, STOVE_Y + legH + bh * 0.48, sz - bd / 2 - 0.03), new THREE.Vector3(sx + 0.22, STOVE_Y + legH + bh * 0.48 + 0.08, sz - bd / 2 - 0.03), stove);
        // Black stovepipe to the ceiling
        const pipeTop = ceilY(sz);
        mesh(new THREE.CylinderGeometry(0.08, 0.08, pipeTop - (STOVE_Y + legH + bh + 0.04), 20), M.iron, stove, sx, (pipeTop + STOVE_Y + legH + bh + 0.04) / 2, sz + 0.05);
        hearthGroup.add(stove);

        // Split firewood stacked on the pedestal beside the stove
        const wood = step(sHearth);
        const logGeo = new THREE.CylinderGeometry(0.055, 0.06, 0.42, 7);
        for (let row = 0; row < 3; row += 1) {
            for (let i = 0; i < 4 - row; i += 1) {
                const m = mesh(logGeo, M.firewood, wood, 0.52 + i * 0.12 + row * 0.06, STOVE_Y + 0.06 + row * 0.1, IZ - 0.42);
                m.rotation.x = Math.PI / 2;
                m.rotation.y = rand() * 0.2;
            }
        }
        hearthGroup.add(wood);
    }

    // ===== Stage 9: windows, sliding door, twilight =====
    const sWindows = stage("Windows", "Windows in, twilight falls", "Windows and the sliding door go in. Outside, the forest goes blue as the sun drops behind the ridge.");
    const windowGroup = new THREE.Group();
    {
        // frames: 2 = slider (vertical mullion); tall windows are double-hung with a meeting rail
        function windowUnit(parent, w, h, cx, cy, frames = 1) {
            const g = new THREE.Group();
            const fb = new Boxes();
            const t = 0.06;
            const zo = WT / 2 - 0.08;   // toward the outside face
            fb.box(w, t, 0.08, 0, h / 2 - t / 2, zo);
            fb.box(w, t, 0.08, 0, -h / 2 + t / 2, zo);
            fb.box(t, h, 0.08, -w / 2 + t / 2, 0, zo);
            fb.box(t, h, 0.08, w / 2 - t / 2, 0, zo);
            for (let i = 1; i < frames; i += 1) {
                fb.box(0.05, h, 0.07, -w / 2 + (w * i) / frames, 0, zo - 0.01);
            }
            if (frames === 1 && h > w * 1.3) {
                fb.box(w, 0.05, 0.07, 0, 0, zo - 0.01);
            }
            fb.mesh(M.frame, g);
            if (h < 2) {
                const st = new Boxes();
                st.box(w + 0.06, 0.03, WT - 0.1, 0, -h / 2 - 0.015, -0.04);
                st.mesh(M.casing, g);
            }
            const gl = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.1, h - 0.1), M.glass);
            gl.position.z = zo;
            g.add(gl);
            // As in the photos: white vinyl units set toward the outside, with plain concrete returns
            // and a thin wood stool at the sill
            g.position.set(cx, cy, 0);
            parent.add(g);
            return g;
        }
        const wFront = step(sWindows);
        const front = new THREE.Group();
        front.position.set(0, 0, IZ + WT / 2);
        wFront.add(front);   // casing and sill sit on local -z, the room side
        OPENINGS.front.forEach(([s0, s1, y0, y1]) => windowUnit(front, s1 - s0, y1 - y0, (s0 + s1) / 2, (y0 + y1) / 2, 1));
        windowGroup.add(wFront);

        const wBack = step(sWindows);
        const back = new THREE.Group();
        back.position.set(0, 0, -IZ - WT / 2);
        back.rotation.y = Math.PI;   // local x -> world -x
        wBack.add(back);
        OPENINGS.back.forEach(([s0, s1, y0, y1], i) => windowUnit(back, s1 - s0, y1 - y0, -(s0 + s1) / 2, (y0 + y1) / 2, i === 0 ? 2 : 1));
        windowGroup.add(wBack);

        const wDeck = step(sWindows);
        const side = new THREE.Group();
        side.position.set(IX + WT / 2, 0, 0);
        side.rotation.y = Math.PI / 2;     // local +x -> world -z, local -z -> world -x (room side)
        wDeck.add(side);
        OPENINGS.deck.forEach(([s0, s1, y0, y1], i) => {
            const u = windowUnit(side, s1 - s0, y1 - y0, -(s0 + s1) / 2, (y0 + y1) / 2, i === 0 ? 2 : 1);
            if (i === 0) {
                rod(M.iron, 0.012, new THREE.Vector3(-0.08, -0.15, -0.06), new THREE.Vector3(-0.08, 0.25, -0.06), u);
            }
        });
        windowGroup.add(wDeck);

        const wGarage = step(sWindows);
        const gside = new THREE.Group();
        gside.position.set(-IX - WT / 2, 0, 0);
        gside.rotation.y = -Math.PI / 2;   // local +x -> world +z, local -z -> world +x (room side)
        wGarage.add(gside);
        OPENINGS.garage.forEach(([z0, z1, y0, y1]) => windowUnit(gside, z1 - z0, y1 - y0, (z0 + z1) / 2, (y0 + y1) / 2, 1));
        windowGroup.add(wGarage);
    }

    // ===== Stage 10: furniture and light =====
    const sFurn = stage("Furnished", "Furnished and lit", "A leather couch faces the fire, stools pull up to the island, and the lamps come on.");
    const livingGroup = new THREE.Group();
    const pendantGroup = new THREE.Group();
    {
        const rug = step(sFurn);
        const rm = panel(M.rug, 3.2, 2.4, rug, 0, 0.006, 1.65);
        rm.rotation.x = -Math.PI / 2;
        livingGroup.add(rug);

        // Couch: back toward the island, facing the stove
        const couch = step(sFurn);
        const cz = 1.45;
        const cw = 2.3;
        const cb = new Boxes();
        cb.box(cw, 0.22, 0.9, 0, 0.17, cz);                       // base
        cb.box(cw - 0.32, 0.16, 0.66, 0, 0.36, cz + 0.08);         // seat cushion
        cb.box(cw, 0.5, 0.22, 0, 0.53, cz - 0.34);                 // back
        cb.box(0.18, 0.36, 0.9, -cw / 2 + 0.09, 0.42, cz);         // arms
        cb.box(0.18, 0.36, 0.9, cw / 2 - 0.09, 0.42, cz);
        cb.box(0.02, 0.15, 0.6, 0, 0.37, cz + 0.08);               // seam between seat cushions
        const cm = cb.mesh(M.leather, couch);
        const backCush = new Boxes();
        backCush.box((cw - 0.4) / 2 - 0.02, 0.36, 0.14, -(cw - 0.4) / 4, 0.62, cz - 0.17, -0.12, 0, 0);
        backCush.box((cw - 0.4) / 2 - 0.02, 0.36, 0.14, (cw - 0.4) / 4, 0.62, cz - 0.17, -0.12, 0, 0);
        backCush.mesh(M.leather, couch);
        [-1, 1].forEach((s) => [-1, 1].forEach((t) => box(M.iron, 0.04, 0.06, 0.04, s * (cw / 2 - 0.08), 0.03, cz + t * 0.38, couch)));
        box(M.blanketRed, 0.5, 0.03, 0.95, cw / 2 - 0.2, 0.61, cz, couch).rotation.z = 0.08;
        livingGroup.add(couch);

        // End table: a round of log on three iron legs, with a lamp
        const table = step(sFurn);
        const tx = -1.6;
        const tz = 1.55;
        mesh(new THREE.CylinderGeometry(0.26, 0.27, 0.06, 24), M.walnut, table, tx, 0.55, tz);
        for (let i = 0; i < 3; i += 1) {
            const a = (i / 3) * Math.PI * 2;
            rod(M.iron, 0.012, new THREE.Vector3(tx + Math.cos(a) * 0.18, 0.52, tz + Math.sin(a) * 0.18), new THREE.Vector3(tx + Math.cos(a) * 0.24, 0, tz + Math.sin(a) * 0.24), table);
        }
        mesh(new THREE.SphereGeometry(0.1, 16, 12), new THREE.MeshStandardMaterial({ color: 0x4f5a4e, roughness: 0.35 }), table, tx, 0.67, tz);
        rod(M.brass, 0.008, new THREE.Vector3(tx, 0.75, tz), new THREE.Vector3(tx, 0.92, tz), table);
        mesh(new THREE.CylinderGeometry(0.12, 0.19, 0.22, 24, 1, true), M.shade, table, tx, 0.98, tz);
        mesh(new THREE.SphereGeometry(0.03, 8, 8), M.bulb, table, tx, 0.93, tz);
        livingGroup.add(table);

        // Three stools on the island's open side
        const stools = step(sFurn);
        [-0.8, 0.1, 1.0].forEach((x) => {
            const sz = -IZ + 2.85;
            mesh(new THREE.CylinderGeometry(0.19, 0.18, 0.05, 20), M.walnut, stools, x, 0.66, sz);
            [[1, 1], [1, -1], [-1, 1], [-1, -1]].forEach(([a, b]) => {
                rod(M.iron, 0.012, new THREE.Vector3(x + a * 0.1, 0.64, sz + b * 0.1), new THREE.Vector3(x + a * 0.16, 0, sz + b * 0.16), stools);
            });
            const ring = mesh(new THREE.TorusGeometry(0.14, 0.008, 6, 20), M.iron, stools, x, 0.24, sz);
            ring.rotation.x = Math.PI / 2;
        });
        livingGroup.add(stools);

        // Two pendants over the island
        const pend = step(sFurn);
        [-0.6, 0.8].forEach((x) => {
            const z = -IZ + 2.2;
            const y = 1.75;
            rod(M.black, 0.004, new THREE.Vector3(x, y + 0.15, z), new THREE.Vector3(x, ceilY(z), z), pend, 4);
            const dome = mesh(new THREE.SphereGeometry(0.17, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x3a3f3a, roughness: 0.5, metalness: 0.3, side: THREE.DoubleSide }), pend, x, y, z);
            mesh(new THREE.SphereGeometry(0.05, 10, 8), M.bulb, pend, x, y - 0.02, z);
            dome.castShadow = false;
        });
        pendantGroup.add(pend);
    }

    // Region groups hold their steps; they must be in the scene for the steps to render
    scene.add(stairGroup, kitchenGroup, bathGroup, bunkGroup, hearthGroup, windowGroup, livingGroup, pendantGroup);

    stage("Finished", "Finished", "Drag to look around. Click the beams, kitchen, bath, bed, hearth or windows to see what we do.");

    // ---------- Lighting ----------
    // Two moods: flat work light while it is built, then twilight with the lamps and fire on.
    const hemi = new THREE.HemisphereLight(0xc9d2e8, 0x4a3a2c, 0.9);
    scene.add(hemi);
    const ambient = new THREE.AmbientLight(0xfff2e0, 0.35);
    scene.add(ambient);

    const work = new THREE.PointLight(0xfff4e6, 0.9, 14, 1.5);
    work.position.set(0, 2.6, 0);
    scene.add(work);

    // Cool sky light pouring in through the front windows and the sliding door
    const skyLight = new THREE.DirectionalLight(0x9fb3e0, 0.55);
    skyLight.position.set(6, 7, 10);
    skyLight.target.position.set(0, 0, 0);
    skyLight.castShadow = true;
    skyLight.shadow.mapSize.set(isMobile ? 512 : 1024, isMobile ? 512 : 1024);
    skyLight.shadow.camera.left = -6;
    skyLight.shadow.camera.right = 6;
    skyLight.shadow.camera.top = 6;
    skyLight.shadow.camera.bottom = -6;
    skyLight.shadow.camera.near = 1;
    skyLight.shadow.camera.far = 30;
    skyLight.shadow.bias = -0.0008;
    scene.add(skyLight, skyLight.target);

    const fireLight = new THREE.PointLight(0xff8a3a, 0, 7, 1.6);
    fireLight.position.set(0, STOVE_Y + 0.5, IZ - 0.9);
    scene.add(fireLight);

    const islandSpot = new THREE.SpotLight(0xffc98a, 0, 7, 1.0, 0.6, 1.3);
    islandSpot.position.set(0.1, 2.2, -IZ + 2.2);
    islandSpot.target.position.set(0.1, 0, -IZ + 2.4);
    islandSpot.castShadow = !isMobile;
    islandSpot.shadow.mapSize.set(512, 512);
    islandSpot.shadow.bias = -0.001;
    scene.add(islandSpot, islandSpot.target);

    // Warm fill over the kitchen run and a sconce glow in the bath
    const kitchenLight = new THREE.PointLight(0xffc48a, 0, 7, 1.5);
    kitchenLight.position.set(0, 2.4, -IZ + 0.9);
    scene.add(kitchenLight);
    const bathLight = new THREE.PointLight(0xffc48a, 0, 4, 1.6);
    bathLight.position.set(-3.0, 1.9, -IZ + 0.7);
    scene.add(bathLight);

    const lampLight = new THREE.PointLight(0xffb66b, 0, 5, 1.6);
    lampLight.position.set(-1.6, 1.0, 1.55);
    scene.add(lampLight);

    // ---------- Camera: standing by the sliding door, looking toward the woodstove ----------
    const EYE = new THREE.Vector3(IX - 0.65, 1.62, -IZ + 1.6);
    camera.position.copy(EYE);
    const look = { yaw: 0, pitch: 0 };
    {
        const target = new THREE.Vector3(-0.2, 1.15, IZ);
        const d = target.clone().sub(EYE);
        look.yaw = Math.atan2(-d.x, d.z);   // yaw 0 = looking +Z; positive turns toward -X
        look.pitch = Math.atan2(d.y, Math.hypot(d.x, d.z));
    }
    const baseYaw = look.yaw;
    const basePitch = look.pitch;
    let idleSince = 0;
    let dragging = null;
    let swayYaw = baseYaw;
    let swayPitch = basePitch;

    function applyLook() {
        const cp = Math.cos(look.pitch);
        const dir = new THREE.Vector3(-Math.sin(look.yaw) * cp, Math.sin(look.pitch), Math.cos(look.yaw) * cp);
        camera.lookAt(camera.position.clone().add(dir));
    }

    // ---------- Click regions ----------
    function makeLabel(text) {
        const canvas = document.createElement("canvas");
        canvas.width = 512;
        canvas.height = 128;
        const ctx = canvas.getContext("2d");
        ctx.fillStyle = "rgba(8, 10, 16, 0.82)";
        ctx.strokeStyle = "rgba(215, 177, 111, 0.92)";
        ctx.lineWidth = 4;
        ctx.beginPath();
        if (ctx.roundRect) {
            ctx.roundRect(6, 6, 500, 116, 22);
        } else {
            ctx.rect(6, 6, 500, 116);
        }
        ctx.fill();
        ctx.stroke();
        ctx.font = "600 42px Segoe UI, Arial, sans-serif";
        ctx.fillStyle = "#efe3d0";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(text, 256, 66);
        const tex = new THREE.CanvasTexture(canvas);
        tex.encoding = THREE.sRGBEncoding;
        // Fixed on-screen size, whatever the distance
        const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, depthTest: false, opacity: 0, sizeAttenuation: false }));
        sprite.renderOrder = 10;
        const k = isMobile ? 0.3 : 0.2;
        sprite.scale.set(k, k / 4, 1);
        return sprite;
    }

    const regions = [];
    const LIT = new Set([M.fire, M.shade, M.bulb, M.glass]);   // driven by the lighting, never highlighted
    function region(groups, link, label, labelPos) {
        const meshes = [];
        groups.forEach((g) => g.traverse((c) => {
            if (c.isMesh) {
                meshes.push(c);
            }
        }));
        // Highlighting needs each mesh to own its material
        meshes.forEach((m) => {
            if (m.material && m.material.emissive && !LIT.has(m.material)) {
                m.material = m.material.clone();
                m.userData.baseEmissive = m.material.emissive.getHex();
                m.userData.baseEmissiveI = m.material.emissiveIntensity;
            }
        });
        const sprite = makeLabel(label);
        sprite.position.copy(labelPos);
        scene.add(sprite);
        const r = { meshes, link, sprite };
        meshes.forEach((m) => { m.userData.region = r; });
        regions.push(r);
        return r;
    }

    const beamSteps = sBeams.steps.slice(0, BEAM_XS.length);
    region(beamSteps, "timber-framing.html", "Timber Framing", new THREE.Vector3(0.7, 2.75, 1.8));
    region([kitchenGroup], "Remodels.html", "Kitchens", new THREE.Vector3(0.2, 1.35, -IZ + 1.5));
    region([bathGroup], "tiling.html", "Tile & Baths", new THREE.Vector3(-IX + 1.0, 1.55, -IZ + 1.2));
    region([bunkGroup], "timber-framing.html", "Timber Bed", new THREE.Vector3(-IX + 0.5, 2.0, 0.45));
    region([hearthGroup], "off-grid-consulting.html", "Off-Grid Heat", new THREE.Vector3(0, 1.75, IZ - 0.5));
    region([livingGroup], "interior-design.html", "Interior Design", new THREE.Vector3(-0.4, 1.05, 1.5));
    region([stairGroup], "New-Construction.html", "New Construction", new THREE.Vector3(IX - 0.5, 0.55, 1.0));
    region([windowGroup], "cabin.html", "See the Cabin Build", new THREE.Vector3(1.8, 2.6, IZ - 0.2));

    const pickables = [];
    stages.forEach((st) => st.steps.forEach((g) => g.traverse((c) => {
        if (c.isMesh) {
            pickables.push(c);
        }
    })));

    let hovered = null;
    function setHighlight(r, on) {
        if (!r) {
            return;
        }
        r.meshes.forEach((m) => {
            if (!m.material.emissive || LIT.has(m.material)) {
                return;
            }
            if (on) {
                m.material.emissive.setHex(0xc9a066);
                m.material.emissiveIntensity = 0.22;
            } else {
                m.material.emissive.setHex(m.userData.baseEmissive);
                m.material.emissiveIntensity = m.userData.baseEmissiveI;
            }
        });
    }

    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let pointerDirty = false;
    function isShown(o) {
        for (; o; o = o.parent) {
            if (!o.visible) {
                return false;
            }
        }
        return true;
    }
    function hitRegion() {
        raycaster.setFromCamera(pointer, camera);
        // Labels draw on top of everything, so they win over the meshes behind them
        const labelHits = raycaster.intersectObjects(regions.filter((r) => r.sprite.visible).map((r) => r.sprite), false);
        if (labelHits.length) {
            return regions.find((r) => r.sprite === labelHits[0].object) || null;
        }
        const hits = raycaster.intersectObjects(pickables, false);
        const h = hits.find((x) => isShown(x.object) && x.object.material !== M.glass);
        return h ? h.object.userData.region || null : null;
    }
    function setPointer(e) {
        const rect = renderer.domElement.getBoundingClientRect();
        pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
        pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    }

    // Drag to look around; a short tap clicks
    const el = renderer.domElement;
    el.addEventListener("pointerdown", (e) => {
        if (e.button !== undefined && e.button !== 0) {
            return;
        }
        dragging = { x: e.clientX, y: e.clientY, t: performance.now(), id: e.pointerId, yaw: look.yaw, pitch: look.pitch, moved: 0 };
        el.setPointerCapture(e.pointerId);
    });
    el.addEventListener("pointermove", (e) => {
        setPointer(e);
        pointerDirty = true;
        if (!dragging || dragging.id !== e.pointerId) {
            return;
        }
        const dx = e.clientX - dragging.x;
        const dy = e.clientY - dragging.y;
        dragging.moved = Math.max(dragging.moved, Math.hypot(dx, dy));
        const k = (camera.fov * Math.PI / 180) / el.clientHeight;
        look.yaw = dragging.yaw + dx * k;
        look.pitch = Math.max(-0.9, Math.min(0.75, dragging.pitch + dy * k));
        idleSince = performance.now();
    });
    function endDrag(e, cancelled) {
        if (!dragging || dragging.id !== e.pointerId) {
            return;
        }
        const tap = !cancelled && dragging.moved < 10 && performance.now() - dragging.t < 500;
        dragging = null;
        idleSince = performance.now();
        swayYaw = look.yaw;
        swayPitch = look.pitch;
        if (tap) {
            setPointer(e);
            const r = hitRegion();
            if (r) {
                window.location.href = r.link;
            }
        }
    }
    el.addEventListener("pointerup", (e) => endDrag(e, false));
    el.addEventListener("pointercancel", (e) => endDrag(e, true));
    el.addEventListener("pointerleave", () => {
        if (!dragging) {
            setHighlight(hovered, false);
            hovered = null;
            document.body.style.cursor = "default";
        }
    });

    // ---------- Timeline ----------
    const STAGE_SECONDS = 3.2;
    const REVEAL_SHARE = 0.75;
    const STAGE_COUNT = stages.length;
    const WINDOW_STAGE = stages.indexOf(sWindows);
    const FURN_STAGE = stages.indexOf(sFurn);
    const HEARTH_STAGE = stages.indexOf(sHearth);

    const ui = {
        slider: document.getElementById("buildSlider"),
        play: document.getElementById("buildPlay"),
        step: document.getElementById("buildStep"),
        name: document.getElementById("buildName"),
        note: document.getElementById("buildNote"),
        tickRow: document.getElementById("buildTicks"),
        ticks: []
    };
    if (ui.tickRow) {
        ui.tickRow.style.gridTemplateColumns = `repeat(${STAGE_COUNT}, 1fr)`;
        ui.ticks = stages.map((st, i) => {
            const b = document.createElement("button");
            b.type = "button";
            b.title = st.short;
            b.setAttribute("aria-label", `Stage ${i + 1}: ${st.name}`);
            ui.tickRow.appendChild(b);
            return b;
        });
    }

    const reduceMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const END_POS = STAGE_COUNT - 0.001;
    let buildPos = reduceMotion ? END_POS : 0;
    let playing = !reduceMotion;
    let shownStage = -1;
    let animateDrops = false;   // only drop pieces in while playing, not while scrubbing

    const smooth = (a, b, x) => {
        const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
        return t * t * (3 - 2 * t);
    };
    const lerp = (a, b, t) => a + (b - a) * t;

    function applyBuildPos(now) {
        const idx = Math.min(STAGE_COUNT - 1, Math.floor(buildPos));
        const frac = buildPos - idx;
        stages.forEach((st, i) => {
            const shown = i < idx ? st.steps.length : i > idx ? 0 : Math.max(1, Math.ceil(Math.min(1, frac / REVEAL_SHARE) * st.steps.length));
            st.steps.forEach((g, k) => {
                const vis = k < shown;
                if (vis && !g.visible) {
                    g.userData.appearAt = animateDrops ? now : -Infinity;
                }
                g.visible = vis;
            });
        });
        // Mood: twilight comes in across the window stage; lamps and fire follow
        const dusk = smooth(WINDOW_STAGE + 0.25, WINDOW_STAGE + 0.95, buildPos);
        const lampsOn = smooth(FURN_STAGE + 0.3, FURN_STAGE + 0.8, buildPos);
        const fireOn = smooth(HEARTH_STAGE + 0.5, HEARTH_STAGE + 0.75, buildPos);
        hemi.intensity = lerp(0.7, 0.1, dusk);
        hemi.color.setHex(0xc9d2e8).lerp(new THREE.Color(0x6f80b8), dusk);
        ambient.intensity = lerp(0.3, 0.02, dusk);
        work.intensity = lerp(0.6, 0, dusk);
        skyLight.intensity = lerp(0.5, 0.12, dusk);
        M.sky.color.setScalar(lerp(1.0, 0.55, dusk));
        scene.fog.color.setHex(0x3a4258).lerp(new THREE.Color(0x141a28), dusk);
        renderer.toneMappingExposure = lerp(1.0, 1.15, dusk);
        fireLight.userData.on = fireOn;
        islandSpot.intensity = 2.2 * lampsOn;
        lampLight.intensity = 1.2 * lampsOn;
        kitchenLight.intensity = 1.1 * lampsOn;
        bathLight.intensity = 0.7 * lampsOn;
        M.shade.emissiveIntensity = 0.55 * lampsOn;
        M.bulb.emissiveIntensity = 2.5 * Math.max(lampsOn, 0);

        const finished = idx === STAGE_COUNT - 1;
        regions.forEach((r) => { r.sprite.visible = finished; });

        if (ui.slider) {
            ui.slider.value = buildPos.toFixed(3);
        }
        if (idx !== shownStage) {
            shownStage = idx;
            const st = stages[idx];
            if (ui.step) ui.step.textContent = `Stage ${idx + 1} of ${STAGE_COUNT}`;
            if (ui.name) ui.name.textContent = st.name;
            if (ui.note) ui.note.textContent = st.note;
            ui.ticks.forEach((t, i) => t.classList.toggle("is-current", i === idx));
        }
    }

    const atEnd = () => buildPos >= STAGE_COUNT - 1;
    function setPlaying(on) {
        playing = on;
        if (ui.play) {
            ui.play.textContent = on ? "Pause" : atEnd() ? "Replay" : "Play";
            ui.play.setAttribute("aria-pressed", on ? "false" : "true");
        }
    }
    if (ui.slider) {
        ui.slider.max = String(STAGE_COUNT);
        ui.slider.addEventListener("input", () => {
            buildPos = Math.min(END_POS, parseFloat(ui.slider.value));
            animateDrops = false;
            setPlaying(false);
            applyBuildPos(performance.now() * 0.001);
        });
    }
    if (ui.play) {
        ui.play.addEventListener("click", () => {
            if (!playing && atEnd()) {
                buildPos = 0;
                applyBuildPos(performance.now() * 0.001);
            }
            setPlaying(!playing);
        });
    }
    ui.ticks.forEach((t, i) => t.addEventListener("click", () => {
        buildPos = i === STAGE_COUNT - 1 ? END_POS : i + REVEAL_SHARE;
        animateDrops = false;
        setPlaying(false);
        applyBuildPos(performance.now() * 0.001);
    }));

    // ---------- Frame loop ----------
    const DROP_TIME = 0.45;
    const DROP_H = 0.6;
    let lastT = null;
    function frame() {
        requestAnimationFrame(frame);
        const now = performance.now();
        const t = now * 0.001;
        const dt = lastT === null ? 0 : Math.min(0.1, t - lastT);
        lastT = t;

        if (playing) {
            buildPos += dt / STAGE_SECONDS;
            animateDrops = true;
            if (atEnd()) {
                buildPos = END_POS;
                setPlaying(false);
            }
            applyBuildPos(t);
        }

        // Pieces drop into place and settle
        stages.forEach((st) => st.steps.forEach((g) => {
            const age = t - g.userData.appearAt;
            if (g.visible && age < DROP_TIME) {
                const u = age / DROP_TIME;
                g.position.y = DROP_H * Math.pow(1 - u, 3);
            } else if (g.position.y !== 0) {
                g.position.y = 0;
            }
        }));

        // Fire flicker
        const on = fireLight.userData.on || 0;
        const flick = 0.85 + Math.sin(t * 13.1) * 0.07 + Math.sin(t * 7.3 + 1.2) * 0.06 + Math.sin(t * 23.7) * 0.04;
        fireLight.intensity = 2.0 * on * flick;
        M.fire.emissiveIntensity = 1.3 * on * flick;

        // Idle sway: the view drifts gently until someone takes over
        if (!dragging && now - idleSince > 2500) {
            const s = (now - idleSince - 2500) * 0.001;
            const ease = Math.min(1, s / 3);
            look.yaw = lerp(look.yaw, swayYaw + Math.sin(s * 0.18) * 0.32, 0.02 * ease);
            look.pitch = lerp(look.pitch, swayPitch + Math.sin(s * 0.13) * 0.04, 0.02 * ease);
        }
        applyLook();

        if (pointerDirty && !dragging) {
            pointerDirty = false;
            const r = hitRegion();
            if (r !== hovered) {
                setHighlight(hovered, false);
                hovered = r;
                setHighlight(hovered, true);
            }
            document.body.style.cursor = hovered ? "pointer" : "default";
        }
        regions.forEach((r, i) => {
            if (r.sprite.visible) {
                r.sprite.material.opacity = hovered === r ? 1 : 0.6 + Math.sin(t * 2 + i) * 0.08;
            }
        });

        renderer.render(scene, camera);
    }

    function onResize() {
        camera.aspect = window.innerWidth / window.innerHeight;
        camera.fov = fitFov();
        camera.updateProjectionMatrix();
        renderer.setPixelRatio(Math.min(window.devicePixelRatio, MAX_PIXEL_RATIO));
        renderer.setSize(window.innerWidth, window.innerHeight);
    }
    window.addEventListener("resize", onResize);
    window.addEventListener("orientationchange", () => setTimeout(onResize, 120));

    // Expose a hook for testing the timeline from the console
    window.__interior = { scene, camera, EYE, setPos: (p) => { buildPos = Math.min(END_POS, p); animateDrops = false; setPlaying(false); applyBuildPos(performance.now() * 0.001); }, look, stages: STAGE_COUNT };

    setPlaying(playing);
    applyBuildPos(0);
    applyLook();
    frame();
})();
