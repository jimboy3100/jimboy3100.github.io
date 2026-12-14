/* #252 Agent 2: isolated shader reference, not loaded by the game.
 * Shared lm3dNormal/lm3dShade are supplied by the existing renderer.
 * The exact shader below compiled in Mesa GLES3; no production build claimed.
 */
export const lm3dVirusSurfaceSource = `
/* #252 Agent 2: bounded orthographic cone impostor. All dimensions in drawn
 * virus radii; no changes to world bounds, collision, or inter-object depth. */
void lm3dVirusConeRoot(vec3 o, vec3 axis, float root, float c, float t,
                      inout float nearest, inout vec3 n, inout float spike) {
    if (t <= 0.0 || t >= nearest) return;
    vec3 v = o + vec3(0.0, 0.0, t);
    float a = dot(v, axis);
    if (a > 0.0 || a < root - 1.0) return;
    vec3 normal = v - c * a * axis;
    float nn = dot(normal, normal);
    nearest = t;
    n = nn > 0.00000001 ? normal * inversesqrt(nn) : axis;
    spike = 1.0;
}
void lm3dVirusCone(vec2 p, vec3 axis, float root, float width,
                   inout float nearest, inout vec3 n, inout float spike) {
    // The projected cone is contained in the segment from root to tip,
    // dilated by its base width. Reject nonintersecting candidates cheaply.
    vec2 d = axis.xy * (1.0 - root);
    vec2 q = p - axis.xy * root;
    float dd = dot(d, d);
    vec2 delta = q - d * clamp(dot(q, d) / max(dd, 0.000001), 0.0, 1.0);
    if (dot(delta, delta) > width * width) return;
    vec3 o = vec3(p, -2.0) - axis;
    float k = width / (1.0 - root);
    float c = 1.0 + k * k;
    float a = dot(o, axis);
    float A = 1.0 - c * axis.z * axis.z;
    float B = o.z - c * a * axis.z;
    float C = dot(o, o) - c * a * a;
    if (abs(A) < 0.00001) {
        if (abs(B) > 0.00001) lm3dVirusConeRoot(o, axis, root, c, -C / (2.0 * B), nearest, n, spike);
        return;
    }
    float disc = B * B - A * C;
    if (disc < 0.0) return;
    float s = sqrt(disc);
    float t0 = (-B - s) / A;
    float t1 = (-B + s) / A;
    lm3dVirusConeRoot(o, axis, root, c, min(t0, t1), nearest, n, spike);
    lm3dVirusConeRoot(o, axis, root, c, max(t0, t1), nearest, n, spike);
}
/* Returns normal.xyz and coverage.w. Spike depth competes only with its own
 * sphere; the existing draw's depth/alpha semantics remain authoritative.
 * Back-facing cones behind the body naturally fail the nearest-depth test.
 * Fixed bounds: <= 10 rings, one nearest azimuth per ring, no raymarch. */
vec4 lm3dVirusSurface(vec2 p, float height, float count, float pixelRadius,
                      out float spike, out float detail) {
    const float PI = 3.141592653589793;
    const float TAU3 = 6.283185307179586;
    vec3 baseNormal = lm3dNormal(p);
    spike = 0.0;
    detail = smoothstep(22.0, 40.0, pixelRadius) * smoothstep(0.8, 2.0, height * pixelRadius);
    if (detail <= 0.001 || height <= 0.0) return vec4(baseNormal, 1.0);
    float h = clamp(height, 0.012, 0.22);
    float baseR = 1.0 - h;
    float radial = length(p);
    float nearest = 10.0;
    vec3 n = baseNormal;
    float baseDisc = baseR * baseR - dot(p, p);
    if (baseDisc >= 0.0) {
        nearest = 2.0 - sqrt(baseDisc);
        n = vec3(p, nearest - 2.0) / baseR;
    }
    // Staggered latitude rings cover both hemispheres, with fewer cones near
    // the poles. Density follows the existing count, bounded at 28 at high LOD.
    float eq = clamp(floor(count + 0.5), 4.0, min(28.0, max(4.0, floor(pixelRadius * 0.70))));
    int rings = int(clamp(floor(eq * 0.5 + 0.5), 3.0, 10.0));
    float phi = radial > 0.00001 ? atan(p.y, p.x) : 0.0;
    float stepTheta = PI / float(rings);
    // Conservative projected annulus bounds skip latitudes before trig.
    float maxWidth = min(h * 0.85, baseR * stepTheta * 0.44);
    float minRoot = max(0.1, sqrt(max(baseR * baseR - maxWidth * maxWidth, 0.0)) - 0.004);
    float minAngle = asin(clamp(radial - maxWidth, 0.0, 1.0));
    float maxAngle = asin(clamp((radial + maxWidth) / minRoot, 0.0, 1.0));
    for (int i = 0; i < 10; ++i) {
        if (i >= rings) break;
        float theta = (float(i) + 0.5) * stepTheta;
        float mirror = min(theta, PI - theta);
        if (mirror < minAngle || mirror > maxAngle) continue;
        float st = sin(theta), ct = cos(theta);
        float nc = max(3.0, floor(eq * st + 0.5));
        float sector = TAU3 / nc;
        float width = min(maxWidth, baseR * sector * st * 0.44);
        // Every possible hit is inside the nearest azimuth's half-sector.
        // root >= 0.96 * baseR under the bounded h and width above.
        width = min(width, baseR * st * sin(sector * 0.5) * 0.94);
        // Bury each complete base circle inside the sphere; no exposed cap.
        float root = max(0.1, sqrt(max(baseR * baseR - width * width, 0.0)) - 0.004);
        if (radial < max(0.0, root * st - width) || radial > st + width) continue;
        if (baseDisc >= 0.0 && root * ct > width) continue;
        float stagger = mod(float(i), 2.0) * 0.5;
        float angle = (floor(phi / sector - stagger + 0.5) + stagger) * sector;
        vec3 axis = vec3(st * cos(angle), st * sin(angle), ct);
        lm3dVirusCone(p, axis, root, width, nearest, n, spike);
    }
    float covered = nearest < 9.0 ? 1.0 : 0.0;
    // Blend only the visual normal and coverage, not gameplay depth.
    vec3 blended = mix(baseNormal, n, detail * covered);
    float bl = dot(blended, blended);
    n = bl > 0.000001 ? blended * inversesqrt(bl) : baseNormal;
    spike *= detail * covered;
    return vec4(n, mix(1.0, covered, detail));
}
`;

// Independent scalar counterpart for nearest-depth and conservative pruning tests.
// Run on a local fixture only. No allocations occur in the production GLSL.
type Cone = { x: number; y: number; z: number; root: number; width: number; theta: number; sector: number; index: number; stagger: number };
type Model = { base: number; maxWidth: number; minRoot: number; cones: Cone[] };
const pi = Math.PI, tau = 2 * pi;
function makeModel(height: number, count: number, pixelRadius: number): Model {
    const h = Math.min(0.22, Math.max(0.012, height)), base = 1 - h;
    const eq = Math.min(28, Math.max(4, Math.floor(pixelRadius * 0.70)), Math.max(4, Math.floor(count + 0.5)));
    const rings = Math.min(10, Math.max(3, Math.floor(eq * 0.5 + 0.5))), step = pi / rings;
    const maxWidth = Math.min(h * 0.85, base * step * 0.44);
    const minRoot = Math.max(0.1, Math.sqrt(Math.max(base * base - maxWidth * maxWidth, 0)) - 0.004);
    const cones: Cone[] = [];
    for (let i = 0; i < rings; i++) {
        const theta = (i + 0.5) * step, st = Math.sin(theta), ct = Math.cos(theta);
        const nc = Math.max(3, Math.floor(eq * st + 0.5)), sector = tau / nc, stagger = (i % 2) * 0.5;
        const width = Math.min(maxWidth, base * sector * st * 0.44, base * st * Math.sin(sector * 0.5) * 0.94);
        const root = Math.max(0.1, Math.sqrt(Math.max(base * base - width * width, 0)) - 0.004);
        if (root * root + width * width >= base * base) throw Error('unburied cone base');
        for (let j = 0; j < nc; j++) {
            const angle = (j + stagger) * sector;
            cones.push({ x: st * Math.cos(angle), y: st * Math.sin(angle), z: ct, root, width, theta, sector, index: j, stagger });
        }
    }
    return { base, maxWidth, minRoot, cones };
}
function coneDepth(px: number, py: number, q: Cone, nearest: number): number {
    const ox = px - q.x, oy = py - q.y, oz = -2 - q.z;
    const k = q.width / (1 - q.root), c = 1 + k * k, a = ox * q.x + oy * q.y + oz * q.z;
    const A = 1 - c * q.z * q.z, B = oz - c * a * q.z, C = ox * ox + oy * oy + oz * oz - c * a * a;
    function tryRoot(t: number): void {
        const axial = a + t * q.z;
        if (t > 0 && t < nearest && axial <= 0 && axial >= q.root - 1) nearest = t;
    }
    if (Math.abs(A) < 0.00001) { if (Math.abs(B) > 0.00001) tryRoot(-C / (2 * B)); return nearest; }
    const disc = B * B - A * C;
    if (disc < 0) return nearest;
    const s = Math.sqrt(disc); tryRoot((-B - s) / A); tryRoot((-B + s) / A); return nearest;
}
function nearestDepth(m: Model, x: number, y: number, prune: boolean): number {
    const radial = Math.hypot(x, y), disc = m.base * m.base - radial * radial;
    let nearest = disc >= 0 ? 2 - Math.sqrt(disc) : 10;
    const phi = radial > 0.00001 ? Math.atan2(y, x) : 0;
    const min = Math.asin(Math.max(0, Math.min(1, radial - m.maxWidth)));
    const max = Math.asin(Math.max(0, Math.min(1, (radial + m.maxWidth) / m.minRoot)));
    for (const q of m.cones) {
        if (prune) {
            const mirror = Math.min(q.theta, pi - q.theta), st = Math.sin(q.theta);
            if (mirror < min || mirror > max || radial < Math.max(0, q.root * st - q.width) || radial > st + q.width) continue;
            if (disc >= 0 && q.root * q.z > q.width) continue;
            const j = Math.floor(phi / q.sector - q.stagger + 0.5), nc = Math.round(tau / q.sector);
            if ((j % nc + nc) % nc !== q.index) continue;
            const dx = q.x * (1 - q.root), dy = q.y * (1 - q.root);
            const ax = x - q.x * q.root, ay = y - q.y * q.root;
            const t = Math.max(0, Math.min(1, (ax * dx + ay * dy) / Math.max(dx * dx + dy * dy, 0.000001)));
            if ((ax - t * dx) ** 2 + (ay - t * dy) ** 2 > q.width ** 2) continue;
        }
        nearest = coneDepth(x, y, q, nearest);
    }
    return nearest;
}
export function verifyVirusCones(): { rays: number; models: number; errors: number; visibleSpikeRays: number } {
    let rays = 0, models = 0, errors = 0, visibleSpikeRays = 0, seed = 0x25202;
    const rand = (): number => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
    for (const height of [0.012, 0.04, 0.13, 0.22]) for (const count of [3, 8, 18, 28, 120]) for (const pixels of [28, 80]) {
        const m = makeModel(height, count, pixels); models++;
        for (let i = 0; i < 1800; i++) {
            const x = rand() * 2.2 - 1.1, y = rand() * 2.2 - 1.1;
            const exact = nearestDepth(m, x, y, false), fast = nearestDepth(m, x, y, true);
            const d = m.base * m.base - x * x - y * y, body = d >= 0 ? 2 - Math.sqrt(d) : 10;
            if (Math.abs(exact - fast) > 1e-8 || (Math.hypot(x, y) > 1.00001 && fast < 9)) errors++;
            if (fast < body - 1e-8) visibleSpikeRays++;
            rays++;
        }
    }
    if (errors || !visibleSpikeRays) throw Error(`virus cone pruning mismatch: ${errors}/${rays}`);
    return { rays, models, errors, visibleSpikeRays };
}
