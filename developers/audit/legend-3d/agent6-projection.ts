/* #252 Agent 6: isolated projection reference/probe. Not loaded by the game.
 * CSS pixels; canonical game world already includes Rotate Map. Positive height
 * is above the ground; positive depth is toward the viewer (shader z = -depth).
 * Keep live overhead until all world passes and input use one presented frame.
 */
type Projection = Readonly<{
    cx: number; cy: number; scale: number; width: number; height: number;
    cp: number; sp: number; cyaw: number; syaw: number;
}>;
type Point2 = { x: number; y: number };
type Point3 = Point2 & { depth: number };

function projection(cx: number, cy: number, scale: number, width: number, height: number,
    pitch: number, yaw: number): Projection | null {
    if (![cx, cy, scale, width, height, pitch, yaw].every(Number.isFinite) ||
        scale <= 0.000001 || width <= 0 || height <= 0 || pitch < 0 || pitch > 55 * Math.PI / 180) return null;
    return Object.freeze({ cx, cy, scale, width, height, cp: Math.cos(pitch), sp: Math.sin(pitch),
        cyaw: Math.cos(yaw), syaw: Math.sin(yaw) });
}

/* No allocation per point. Camera-centred differences avoid large-origin cancellation.
 * Production yaw must be zero unless an additional presentation rotation is approved. */
function project(p: Projection, x: number, y: number, z: number, out: Point3): Point3 {
    const dx = x - p.cx, dy = y - p.cy;
    const u = p.cyaw * dx - p.syaw * dy, v = p.syaw * dx + p.cyaw * dy;
    out.x = p.width * 0.5 + p.scale * u;
    out.y = p.height * 0.5 + p.scale * (p.cp * v - p.sp * z);
    out.depth = p.sp * v + p.cp * z;
    return out;
}

/* Inverse at a declared height. Ordinary ground aim uses z=0. A projected sphere
 * centre at z=r cannot be interpreted as a ground point without an offset. */
function unproject(p: Projection, sx: number, sy: number, z: number, out: Point2): Point2 {
    const u = (sx - p.width * 0.5) / p.scale;
    const v = ((sy - p.height * 0.5) / p.scale + p.sp * z) / p.cp;
    out.x = p.cx + p.cyaw * u + p.syaw * v;
    out.y = p.cy - p.syaw * u + p.cyaw * v;
    return out;
}

/* The sphere itself is not transformed as a flat disc. In orthographic view its
 * projected radius is scale*r for every pitch/yaw. Its contact point is z=0. */
function sphereRadius(p: Projection, r: number): number { return p.scale * r; }

/* Deterministic reference validation, independent of renderer/network/game state. */
function runProjectionChecks() {
    const toRad = Math.PI / 180;
    const pitches = [0, 20, 45, 55], yaws = [0, 90, 180, 270, 37];
    const scales = [0.025, 0.1, 0.5, 1, 4];
    const sizes = [[320, 568], [568, 320], [1280, 720], [1920, 1080], [3440, 1440], [3840, 2160]];
    const points = [[0, 0], [1, -1], [-300, 500], [500, -300], [7000, 7000], [-7000, -7000],
        [40000, -12000], [-20000, 30000], [0.125, -0.75]];
    const heights = [0, 35, 500];
    const a: Point3 = { x: 0, y: 0, depth: 0 }, b: Point2 = { x: 0, y: 0 };
    let cases = 0, checks = 0, maxWorldError = 0, maxPixelError = 0;
    function check(ok: boolean, what: string): void { checks++; if (!ok) throw new Error(what); }
    function near(a0: number, b0: number, tol: number): boolean { return Math.abs(a0 - b0) <= tol; }
    for (const pitch of pitches) for (const yaw of yaws) for (const scale of scales) for (const size of sizes) {
        const p = projection(12345.25, -23456.5, scale, size[0]!, size[1]!, pitch * toRad, yaw * toRad);
        if (!p) throw new Error('valid projection rejected');
        check(Object.isFrozen(p), 'snapshot must be immutable');
        // Orthonormal view basis: no anisotropic scaling of three-dimensional geometry.
        check(near(p.cp * p.cp + p.sp * p.sp, 1, 1e-14), 'pitch basis');
        check(near(p.cyaw * p.cyaw + p.syaw * p.syaw, 1, 1e-14), 'yaw basis');
        check(near(sphereRadius(p, 500), scale * 500, 0), 'sphere silhouette radius');
        for (const pt of points) for (const z of heights) {
            const x = p.cx + pt[0]!, y = p.cy + pt[1]!;
            project(p, x, y, z, a);
            const sx = a.x, sy = a.y;
            unproject(p, sx, sy, z, b);
            const error = Math.hypot(b.x - x, b.y - y);
            maxWorldError = Math.max(maxWorldError, error);
            check(error < 1e-7, 'world roundtrip');
            project(p, b.x, b.y, z, a);
            const pixel = Math.hypot(a.x - sx, a.y - sy);
            maxPixelError = Math.max(maxPixelError, pixel);
            check(pixel < 1e-7, 'screen roundtrip');
            if (pitch === 0 && yaw === 0) {
                check(a.x === (b.x - p.cx) * scale + p.width * 0.5 &&
                    a.y === (b.y - p.cy) * scale + p.height * 0.5, 'overhead formula parity');
            }
            cases++;
        }
        // Projected ground contact and sphere centre must differ only vertically.
        project(p, p.cx, p.cy, 0, a);
        const gx = a.x, gy = a.y;
        project(p, p.cx, p.cy, 500, a);
        check(near(a.x, gx, 1e-9) && near(gy - a.y, scale * p.sp * 500, 1e-9), 'ground contact');
        unproject(p, a.x, a.y, 0, b);
        check(near(Math.hypot(b.x - p.cx, b.y - p.cy), 500 * Math.tan(pitch * toRad), 1e-8), 'elevated-centre aim displacement');
    }
    const invalid = [projection(0, 0, 0, 100, 100, 0, 0), projection(0, 0, 1, 0, 100, 0, 0),
        projection(0, 0, 1, 100, 100, Math.PI / 2, 0), projection(0, 0, 1, 100, 100, -1, 0),
        projection(NaN, 0, 1, 100, 100, 0, 0), projection(0, 0, 1, 100, 100, 0, Infinity)];
    for (const p of invalid) check(p === null, 'invalid camera accepted');
    // Every intermediate angle of a transition is invertible, including immediate return to zero.
    for (let i = 0; i <= 55; i++) {
        const p = projection(0, 0, 0.4, 1920, 1080, i * toRad, 0)!;
        project(p, 123, -456, 0, a); unproject(p, a.x, a.y, 0, b);
        check(Math.hypot(b.x - 123, b.y + 456) < 1e-9, 'transition roundtrip');
    }
    return { cases, checks, maxWorldError, maxPixelError,
        raisedCentreGroundErrorAtRadius500: pitches.map(pitch => ({ pitch, world: 500 * Math.tan(pitch * toRad) })) };
}
console.log(JSON.stringify(runProjectionChecks()));
