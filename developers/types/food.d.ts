/* engine/core/multibox/mb-food-dedup.js (checked): the structures of the frame's hide step, the look
 * registry and the one food list. The file's globals (lmMbFrameHide, _lmFood, lmFoodDrawList, ...) are
 * typed by its own JSDoc; these are the shapes they hold. Positions are the world frame (cell.x / y,
 * targetX / Y, the canonical frame spect.js maps every unit onto), kept as plain numbers. */

/* The hide step's search index (_lmMbIndexNew: _lmMbAll, _lmMbOwn): the cells in reach of a match
 * sorted by bucket key (x bucket * 65536 + y bucket, LM_MB_BUCKET units) and LM.cells order. Slots
 * 0 .. n - 1 hold a cell (cells past n are null: no reference kept); conns: each cell's connection
 * number (0 the main one), px / py its matching position, rank: the place of each build slot (-1:
 * not in this index); start / sx / sy / sw / sh / srow: the bucket start table (sh 0: none). */
interface LmMbIndex {
    cells: (LmCell | null)[];
    conns: number[];
    keys: Float64Array;
    px: Float64Array;
    py: Float64Array;
    rank: Int32Array;
    n: number;
    minKey: number;
    maxKey: number;
    start: Int32Array;
    sx: number;
    sy: number;
    sw: number;
    sh: number;
    srow: number;
}

/* _lmMbSrcQ: which source draws a matched cell this frame (lmMbFrameHide). ctl: the controlled unit's
 * number while in step (0: P1 or none); low / was: per connection number (0 the main one), true
 * behind the newest source this frame / last frame; band: the hysteresis in ms; cov: the fresh views
 * of the sources in step (minX minY maxX maxY each); rank / inCover: their readers. */
interface LmMbSrcQ {
    ctl: number;
    low: boolean[];
    was: boolean[];
    band: number;
    cov: number[];
    rank(c: LmCell, s: number, m: number): number;
    inCover(cell: LmCell, mainAll: boolean): boolean;
}

/* _lmMbEase: the hand-overs of the drawn copy still easing (lmMbHandoff, GQ-R03 / R04). at[i] (i < n):
 * the copy c drawn now, the gap x / y / s (size, "Suck animation" off) to where the cell was drawn at
 * LM.time t, eased out over w ms, u its packet time then; on(now): added to where moveCell drew them. */
interface LmMbEaseAt {
    c: LmCell | null;
    x: number;
    y: number;
    s: number;
    t: number;
    w: number;
    u: number | undefined;
    rev: number;
}
interface LmMbEase {
    at: LmMbEaseAt[];
    n: number;
    reproject(kx: number, ky: number, accept: (cell: LmCell) => boolean): void;
    on(now: number): void;
}

/* The look registry (_lmMbLooks): one key map of four kinds of record, told apart by the key.
 * A player's look on one connection (key 'src.gen|raw|name', a nameless split group
 * 'src.gen|raw|\u0001id'): c its colour, t when first shown, ep the registry epoch it was last
 * seen in (0: taken out), f set by a profile or team colour, r that colour's revision, l its live
 * pieces (each with _lmMbLookE / _lmMbLookI) and ln the length that list is cleaned at, k its key,
 * n the player's server name ('' none); ks / kg / kr / kn the parts of a named look's key, or of a
 * split group's with kn '' (ks -1: not noted), nk the nick key of those parts (lmMbNickOwns); a the account of its first piece with
 * one (0 none), ka the account of an account look (key + '\u0003' + account; 0 a plain look:
 * _lmMbLookAccount, #112 FM-C01); rk the raw colour key of those parts (lmMbRawNote, '' not noted). Every
 * record: qi the index of its last noted reorder (_lmMbLookTouch, -1 none). */
interface LmMbLook {
    c: string;
    t: number;
    ep: number;
    f: boolean;
    r: number;
    l: LmCell[] | null;
    ln: number;
    k: string;
    n: string;
    ks: ConnectionId | -1;
    kg: ConnectionGeneration | 0 | undefined;
    kr: string;
    kn: string;
    nk: string;
    rk: string;
    a: number;
    ka: number;
    qi: number;
}
/* FM-C04-C durable proof (#112 FM-PATCH-04 sec. 5; mb-twins.js _lmMbPhysicalNote): a hidden copy proven
 * one physical cell with the copy drawn instead of it (rep, its id rid) at frame f0 by the hide step's
 * physical test, and the link held each frame since, up to f (the last hide step that kept it); og /
 * rg both copies' socket generations then, ox / rx their sources' display-transform epochs
 * (_lmMbXfEp) and v the main view's (_lmMbXfEpV). One record per proven copy, reused; it proves
 * nothing about the present geometry (the promotion tests that again). */
interface LmMbPhysicalEvidence {
    rep: LmCell;
    rid: number;
    f0: number;
    f: number;
    og: ConnectionGeneration | 0 | undefined;
    rg: ConnectionGeneration | 0 | undefined;
    ox: number;
    rx: number;
    v: number;
}
/* the nameless split groups of one server colour on one connection (key 'src.gen|raw|' + '\u0002'):
 * their looks and the last group number given */
interface LmMbLookGroups { g: LmMbLook[]; id: number; ep: number; qi: number; l?: undefined; }
/* the one named player of an exact server colour on one connection (key 'src.gen|raw'); n null: two
 * names, none can be told */
interface LmMbRawRec { n: string | null; ep: number; qi: number; l?: undefined; }
/* the exact server colour of a nick's player on one connection (key 'src.gen#name') */
interface LmMbNickRec { r: string; ep: number; qi: number; l?: undefined; }
type LmMbLookRec = LmMbLook | LmMbLookGroups | LmMbRawRec | LmMbNickRec;

/* one connection's tracked cells (lmObsTrack) and its raw id -> cell map (lmObsIds) */
type LmObsSet = Set<LmCell> & { _lmIds: Map<number, LmCell> };

/* One pellet of the food list (_lmFood.ents, the slot of its drawn copy in _lmFood.list): its place
 * and size (the drawn copy's), its copies (obs; a copy's connections in mask, one bit per rank
 * _lmFoodRk, ranks past 30 in maskX), rep the drawn copy (null once dropped), slot its place in the
 * list (-1: dropped), key / bslot its bucket of _lmFood.grid and its place there, st the search's
 * mark, lone: grouped with no other entry around, color the colour it was first drawn in. */
interface LmFoodEntry {
    x: number;
    y: number;
    size: number;
    obs: LmCell[];
    mask: number;
    maskX: Set<number> | null;
    rep: LmCell | null;
    slot: number;
    key: number;
    bslot: number;
    st: number;
    lone: boolean;
    color: string | null;
}
/* _lmFood: the pellets of every connection drawn once (on: the list runs). list / ents: the drawn
 * copies and their entries (same slots); grid: bucket key -> entries, pool: emptied buckets;
 * spectObs: listed copies of other connections than the main socket; sig: each connection's
 * transform its pellets were placed with (4 numbers, _lmFoodSigOf); feed / stale: per connection,
 * fed the list last frame / its pellets are stale evidence; replaceAll: place every pellet again at
 * the next frame; eat: the other copies of a pellet just eaten (empty between calls). */
interface LmFoodState {
    on: boolean;
    list: LmCell[];
    ents: LmFoodEntry[];
    grid: Map<number, LmFoodEntry[]>;
    pool: LmFoodEntry[][];
    spectObs: number;
    sig: Map<ConnectionId, number[]>;
    feed: Map<ConnectionId, boolean>;
    stale: Map<ConnectionId, boolean>;
    replaceAll: boolean;
    coordRev?: number;
    eat: LmCell[];
}
/* LM.food's pellet box (calMinMax; ok while it is right; rev counts its changes) */
interface LmFoodBox { arr: LmCell[] | null; len: number; ok: boolean; rev: number; x0: number; y0: number; x1: number; y1: number; }
/* _lmFoodW: the grouping's reused work state (_lmFoodGather, _lmFoodRegroup). bks: the buckets
 * around one place (the first nb slots set, null after); pairs: (distance, copy, group) triples,
 * ord: their order */
interface LmFoodWork {
    stamp: number;
    capped: boolean;
    comp: LmCell[];
    front: LmCell[];
    bks: (LmFoodEntry[] | null)[];
    lvl: LmFoodEntry[];
    ox: number;
    oy: number;
    groups: LmFoodEntry[];
    pairs: number[];
    ord: number[];
    grid: Map<number, LmFoodEntry[]>;
    tol: number;
    max: number;
    bsz: number;
}
/* _lmFoodDo: the pellets only a not yet verified unit draws (lmFoodDrawOnlyList): the list, the main
 * server view (main: known), and the main socket's pellets in buckets (x, y, size per pellet; looked
 * at once per frame, made again only when they changed) with its emptied buckets */
interface LmFoodDrawOnly {
    list: LmCell[];
    main: boolean;
    x0: number;
    y0: number;
    x1: number;
    y1: number;
    built: boolean;
    idx: Map<number, number[]>;
    pool: number[][];
    /* G10: what idx was made of: LM.food's length (-1: not made) and x, y, size per pellet (x NaN: none) */
    n: number;
    snap: Float64Array;
}

/* the spect.js members the hide step and the food list read (_lmOwnCellVote, tile, getX / getY; each
 * checked with typeof / != null: an older cached spect.js may lack them): Spect's, typed by its JSDoc */
