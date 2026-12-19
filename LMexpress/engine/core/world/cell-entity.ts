// @ts-check
/* cell-entity.js — The cell entity: the constructor ogarbasicassembly (every field of a new cell) and
 * its prototype reset / _lmRenew (a pooled cell made new).
 * One of the cell files split unchanged out of world/cell-model.js (#80 A7), loaded in this order:
 * cell-index.js, cell-pool.js, cell-entity.js, cell-jelly.js, cell-motion.js, cell-labels.js and
 * cell-model.js last (the drawing, the window aliases, window.legendmod1 and window.lmCellIdx). The
 * prototype methods are added to ogarbasicassembly.prototype in their old order, one block per file.
 */
    /* ═══════════════════════════════════════════════════════════════════════════
     * §6  CELL OBJECT — ogarbasicassembly
     *     Constructor for every cell in the game. Handles position interpolation
     *     (moveCell), removal (removeCell), rendering (draw), and jelly physics.
     * ═══════════════════════════════════════════════════════════════════════════ */
    /* id: the u32 the server sent (main connection); e, s: x, y; isFood, isVirus: 1 / 0 from some
     * connections (updateCells: flags & 1); shortMass, virusMassShots: the Mass format and virus shots settings */
    /** @param {CellId} id @param {number} e @param {number} s @param {number} size @param {string | null} color
     * @param {boolean | number} isFood @param {boolean | number} isVirus @param {boolean} isPlayer
     * @param {boolean} shortMass @param {boolean} virusMassShots */
    function ogarbasicassembly(this: LmCell, id: CellId, e: number, s: number, size: number, color: string | null, isFood: boolean | number, isVirus: boolean | number, isPlayer: boolean, shortMass: boolean, virusMassShots: boolean) {
        /*
         * Jelly physics state.
         *
         * The perimeter (Delta-style CPU simulation) is packed per cell: _lmJp is one array
         * of doubles with point i at 3 * i (x, y, rl), _lmJn its point count, _lmJa the
         * points array it belongs to (see jellySync). points keeps one record per point for
         * every other reader: a view of its packed slot (jellyBind). A plain array of numbers
         * (unboxed doubles in V8), not a typed array: no backing store per cell outside the
         * JS heap.
         * A pellet made new on its old object (_lmRenew) keeps its arrays and buffer, emptied:
         * none is made here for it (a new cell has none: the prototype holds no points).
         */
        var _lmPts = this.points, _lmPtsV = this.pointsVel;
        if (_lmPts) _lmPts.length = 0;
        if (_lmPtsV) _lmPtsV.length = 0;
        /** @type {LmJellyPoint[]} */
        this.points = _lmPts || [];
        /** @type {number[]} */
        this.pointsVel = _lmPtsV || [];
        /** @type {number[] | null} */
        this._lmJp = this._lmJp || null;
        this._lmJn = 0;
        /** @type {LmJellyPoint[] | null} */
        this._lmJa = this.points;
        /* #225: the fields that later hold fractions or clock times (moveCell, movePoints, the mass
         * label, the update and velocity times, the eat pulse; on a Multibox unit's or Full Map
         * tile's copy also the id, raised past 2^32 by LM_UNIT_ID_STEP, its target and the food
         * list's place) are first stored here as a double, so the cell's hidden class gives them a
         * double field from the start; their real values are set below. Stored first as small
         * integers, the first fraction changed the field's kind: V8 then retires the cell's hidden
         * class and every one after it, and moves each live cell to the new one on its next access
         * (some 20 us for a cell of about 250 fields), so the first pass over 10000 pellets after it
         * (the food packing) took 100-230 ms, a few times in a session's first seconds. */
        this.x = this.y = this.size = this.alpha = this.maxPointRad = this.kMass = this.scale = this.fontSize =
            this.time = this._lmMassAt = this._lmVelocityAt = this._eatPulseTime = this.targetX = this.targetY =
            this._lmFoodX = this._lmFoodY = this._lmFoodS = 0.5;
        this.id = ((0.5) as CellId);
        this.maxPointRad = 0;
        /* centre the last movePoints() placed the points around (NaN: none yet) and
         * whether frames between jelly steps moved them since (LM.holdJellyCells) */
        this._lmJellyCX = NaN;
        this._lmJellyCY = NaN;
        this._lmJellyHeld = false;
        /* jelly level of detail: at rest, too small on the screen (LM.prepareJellyCells) */
        this._lmJellyRest = false;
        /* Multibox: the copy it was last hidden behind (LM.prepareJellyCells) */
        /** @type {LmCell | null} */
        this._lmJellyFrom = null;


        this.oldAlpha = 0;
        this.id = id;
        this.x = e;
        this.y = s;
        this.targetX = e;
        this.targetY = s;
        this.color = color;
        /** @type {string | null} */
        this.oppColor = null;
        this.size = size;
        this.targetSize = size;
        this.alpha = 1;
        this.nick = '';
        this.targetNick = '';
        /** @type {irenderfromagario | null} */
        this.nickCanvas = null;
        this.mass = 0;
        //			this.historyMass = [];
        //			this.historyX = [];
        //			this.historyY = [];
        this.kMass = 0;
        /** @type {irenderfromagario | null} */
        this.massCanvas = null;
        /** @type {irenderfromagario | null} */
        this.mergeCanvas = null;
        /** @type {irenderfromagario | null} */
        this.chatCanvas = null;
        this.massTxt = '';
        this.margin = 0;
        this.scale = 1;
        this.nickScale = 1;
        this.massScale = 1;
        this.virMassScale = 3;
        this.strokeScale = 1;
        this.fontSize = 26;
        this.nickSize = 26;
        this.lastNickSize = 0;
        this.massSize = 26;
        this.virMassSize = 26;
        this.nickStrokeSize = 3;
        this.massStrokeSize = 3;
        this.isFood = isFood;
        this.isVirus = isVirus;
        this.isPlayerCell = isPlayer;

        this.shortMass = shortMass;
        this.virMassShots = virusMassShots;

        this.rescale = false;

        this.redrawNick = true;
        this.redrawMass = true;
        this.redrawMerge = true;
        this.redrawChat = true;

        this.optimizedNames = false;

        this.strokeNick = false;
        this.strokeMass = false;

        this.removed = false;
        /* frames drawn (reset() writes false, which counts as 0) */
        this.redrawed = 0;

        this.time = 0;
        this._lmMassAt = 0;

        /** @type {string | null} */
        this.skin = null;

        this.pi2 = 2 * Math.PI;

        /** @type {string | null} */
        this.virusColor = null;
        /** @type {string | null} */
        this.virusStroke = null;
        /* a mothercell by the normal / mother split of lmVirusMother (cell-labels.js, #275) */
        this._lmMotherVirus = false;

        /* CINEMATIC TRANSIENT STATE — INITIAL CELL INSTANCE */
        this._deathSlowMo = false;
        this._eatPulseTime = 0;
        this._lm3dAnK = 0;
        this._lm3dAnT = 0;
        this._lm3dAnA = 0;
        this._lm3dAnDx = 0;
        this._lm3dAnDy = 0;
        this._webglRendered = false;
        this._pixiBodyRendered = false;
        this._skipCanvasSkin = false;
        this._pixiSkinId = 0;
        /* not in any indexed list yet (see lmIdxOf) */
        this._cellsIdx = this._virusIdx = this._foodIdx = this._foodMultiIdx = -1;
        /* the multibox food list's entry and observer set (mb-food-dedup) */
        this._lmFoodEnt = this._lmObsSet = (null);
        /* the food list's fields (_lmFoodAttach), there from the start: one object shape */
        this._lmFoodX = this._lmFoodY = this._lmFoodS = this._lmFoodSrcN = 0;
        /* _lmFoodEaten: another connection saw this pellet eaten (lmFoodRemove) */
        this._lmFoodInv = this._lmFoodEaten = false;
        /** @type {string | null} */
        this._lmFoodCol = null;
        this._playerIdx = this._playerMultiIdx = this._removedIdx = -1;
        /* a multibox unit's own cell: its slot in that unit's own list and the unit (spect.js) */
        this._lmOwnIdx = -1;
        /** @type {LmMbUnit | null} */
        this._lmOwner = null;
        /* the fields the connections' updateCells, the twin search and removeCell() set later,
         * there from the start in one order (undefined: not set yet, as before). Set one by one
         * in another order per connection and per path, they gave some 25 object shapes and the
         * hide step's reads went generic (each one a new heap number).
         * Their native contracts preserve the uninitialised and observed states. */
        this.spectator = this._lmSrc = this._lmGen = this._lmRawId = (undefined);
        this._lmRawColor = this.rawServerColor = this._lmServerColor = this._lmSrvName = this._lmRawX = this._lmRawY = (undefined);
        this._lmVX = this._lmVY = this.startX = this.startY = this.startSize = this.updateTime = (undefined);
        /* moveCell's last motion time and its glide start (cell-motion.js _lmMoveFrom) */
        this._lmMovedAt = this._lmFrom = this._lmFromUt = (undefined);
        /* the time of the last recomputed speed (0: none the threat may use) and the authoritative size it
         * starts from (mb-food-dedup.js lmObsVelocity, lmObsMotionConf) */
        this._lmVelocityAt = this._lmVelSize = 0;
        this.isEjected = this.invisible = this.isPlayerCellMulti = this._lmAnchored = (undefined);
        this._lmMbSeenF = this._lmMbLookT = this._lmMbSticky = this._lmMbTwin = this._lmMbAmb = this._lmMbPosDup = (undefined);
        this._lmMbEaseRev = this._lmMbPhysicalF = this._lmMbKeepF = this._lmMbKeepT = (undefined);
        /* the durable proof of a hidden copy's physical identity (mb-twins.js _lmMbPhysicalNote, #112 FM-C04-C) */
        this._lmMbPhysicalEvidence = undefined;
        this._lmMbLook = this._lmMbLookSC = this._lmMbLookST = this._lmMbLookSR = this._lmMbLookSN = this._lmMbLookSE = this._lmMbLookSK = (undefined);
        /* _lmMbLookE: the player's look this piece has, _lmMbLookI: its place on that look's list
         * (mb-food-dedup.js lmMbApplyLook) */
        this._lmMbLookSS = this._lmMbLookSG = this._lmMbLookE = this._lmMbLookI = (undefined);
        this._lmMbGB =this._lmMbGS = this._lmMbGO = this._lmMbCI = (undefined);
        this._lmMbHidF = this._lmMbHidN = this._lmMbHides = this._lmMbHandTo = this._lmMbHandF = this._lmMbHandProven = this._lmMbGoneT = (undefined);
        this._lmEaten = this._lmEatenT = this._lmJellyFromSrc = this._lmJellyFromGen = this._lmJellyFromRaw = (undefined);
        /* the own cell a main copy stands for this frame (lmOwnProxy) and the physical cell's key (lmCellIdentity) */
        this._lmOwnProxy = this._lmCanonId = (undefined);
        /* A retired proxy keeps appearance values only, never its live owner. */
        this._lmFadeLook = (null);
        /* and the drawing's caches (nick and chat textures, colour, virus path and sound, effects) */
        this._lmNickW = this._lmNickH = this._lmNickR = this._lmNickS = this._lmNickT = this._lmNickQ = this._lmFbNick = this._lmFbKey = this._lmFbIdKey = this._lmFbIdUrl = (undefined);
        this._lmChatAt = this._lmChatW = this._lmChatH = this._lmChatDy = (undefined);
        this._lmChatIc = undefined;
        this._colorSrc = this._colorSrcSet = this._colorResolved = this._colorFallback = (undefined);
        this._virusCachedPath = this._virusCachedPathKey = this._virusCachedPathRatio = this._virusCachedPathX = this._virusCachedPathY = (undefined);
        this._virusCachedPathPoints = this._virusCachedPathParams = (undefined);
        this._virusSoundAt = this._virusFeedSoundAt = this._virusSoundMass = this.SpecialEffect = this.SpecialEffect2 = this._specialEffectNick = this._specialEffectRaw = (undefined);
        this.splitTime = (undefined);
        /* the frame canUseWebGLScene put its "Player 1 & 2" glow on the overlay (_lmCellGlow) */
        this._lmGlowFg = 0;
        /* the screen-cull box (its st.gen) the cell was found off screen in (render-frame.js _lmCellCulled, #256) */
        this._lmOffAt = 0;
        /* The fields other files add later, there from the start in one order (PERF-JELLY-SHAPE):
         * added one by one in the order each path reached a cell, a 1000-cell world had some 20
         * hidden classes and movePoints' maxPointRad store went megamorphic (heap numbers every
         * step). Each starts undefined as it read before (no reader uses `in`, hasOwnProperty or a
         * cell's keys); a pellet made new on its old object (_lmRenew) keeps them, as before.
         * Jelly (cell-jelly.js) and the point grid's slot (wasm_quadtree.js): */
        this._jellyFrameId = this._jellyFrameId; this._lmJellyTouching = this._lmJellyTouching; this._lmLq = this._lmLq;
        this._lmJellyQtBuild = this._lmJellyQtBuild; this._lmJellyQtOrd = this._lmJellyQtOrd;
        /* the PixiJS packers' colour caches, index and depth (render-pixi-cell-pack.js) */
        this._jellyBodyRGB = this._jellyBodyRGB; this._jellyBodyHex = this._jellyBodyHex; this._jellyBodyFb = this._jellyBodyFb; this._jellyBodyA = this._jellyBodyA;
        this._jellyStrokeRGB = this._jellyStrokeRGB; this._jellyStrokeHex = this._jellyStrokeHex; this._jellyStrokeFb = this._jellyStrokeFb;
        this._lmJellyI = this._lmJellyI; this._webglZ = this._webglZ; this._webglCellIdx = this._webglCellIdx; this._lmGpuR = this._lmGpuR; this._lmGpuI = this._lmGpuI;
        this._gpuColorRaw = this._gpuColorRaw; this._gpuColorValid = this._gpuColorValid; this._gpuColorFb = this._gpuColorFb; this._gpuColorAlpha = this._gpuColorAlpha;
        this._colorBad = this._colorBad; this._colorInt = this._colorInt; this._colorStr = this._colorStr;
        /* the overlay / label frames and the PixiJS slot (render-scene-gate.js, render-pixi-cell-pack.js, render-pixi-label-atlas.js, render-pixi-cells.js) */
        this._lmFgLab = this._lmFgLab; this._lmFgOk = this._lmFgOk; this._lmFgAt = this._lmFgAt; this._lmMkOk = this._lmMkOk; this._lmMkAt = this._lmMkAt;
        this._lmMgOk = this._lmMgOk; this._lmMgAt = this._lmMgAt; this._lmPxSlotF = this._lmPxSlotF; this._lmPxSlotK = this._lmPxSlotK;
        /* label caches (nick key, em widths, the PixiJS mass text, the merge label box of drawMerge, a removed cell without text) */
        this._lmNickKey = this._lmNickKey; this._lmEm = this._lmEm; this._lmEmNick = this._lmEmNick; this._lmEmFont = this._lmEmFont; this._lmEmGen = this._lmEmGen; this._lmMassKey = this._lmMassKey;
        this._lmMgW = this._lmMgW; this._lmMgH = this._lmMgH; this._lmMgDy = this._lmMgDy; this._lmMgLen = this._lmMgLen;
        this._lmMgS = this._lmMgS; this._lmMgZ = this._lmMgZ; this._lmMgF = this._lmMgF; this._lmDrawNoText = this._lmDrawNoText;
        /* skins and packets (profile / server skin, account, Facebook friend, imsolo owner, potion), the
         * dancer special skin's start and the split guide (render-2d-guides.js) */
        this._lmProfileSkin = this._lmProfileSkin; this._lmSrvSkin = this._lmSrvSkin; this.accID = this.accID; this.fbID = this.fbID;
        this.isFriend = this.isFriend; this.imsoloOwnerID = this.imsoloOwnerID; this.isPotion = this.isPotion;
        this.drawSpecialSkinDancerEnabled = this.drawSpecialSkinDancerEnabled; this._lmNoSplit = this._lmNoSplit;
        /* the accessories' swing (cell-accessory.js lmAccessoryFrame, #208) */
        this._lmAcc = this._lmAcc;
        /* the ball's roll of the 3D Graphics (render-pixi-cells.js _lm3dRoll, #222) */
        this._lm3d = this._lm3d;
        /* how often this object went into a pellet pool (lmPelletPut): kept, so a holder can tell its pellet from a later one */
        this._lmPoolN = this._lmPoolN;
        //this.nHeight = 6;
    }

(function () {
    (/** @this {LmCell} */ function (this: LmCell) {
        /** @this {LmCell} @param {CellId} id @param {number} e @param {number} s @param {number} size @param {string | null} color
         * @param {boolean | number} isFood @param {boolean | number} isVirus @param {boolean} isPlayer
         * @param {boolean} shortMass @param {boolean} virusMassShots
         * @returns {LmCell} */
        this.reset = function (this: LmCell, id: CellId, e: number, s: number, size: number, color: string | null, isFood: boolean | number, isVirus: boolean | number, isPlayer: boolean, shortMass: boolean, virusMassShots: boolean): LmCell {
            /* an own cell object reused for a new cell: not the old one's merge countdown, even
             * under the same id (mergetimer.js) */
            if (this.isPlayerCell && window._lmHooks && window._lmHooks.has('ownCellForgotten')) window._lmHooks.emit('ownCellForgotten', { cell: this });
            /* #208: a new life of the object, also under the same id: its accessories start at rest
             * (the state object is kept; cell-accessory.js lmAccessoryFrame starts it again) */
            if (this._lmAcc) { this._lmAcc.id = -1; this._lmAcc.f = -1; }
            /* #222, #252: a new life of the object starts its ball at its own seeded turn with no roll (render-pixi-cells.js _lm3dRoll, _lm3dSeed) */
            if (this._lm3d) { this._lm3d.id = -1; this._lm3d.f = -1; }
            this.id = id;

            this.x = e;
            this.y = s;

            this.startX = e;
            this.startY = s;

            this.targetX = e;
            this.targetY = s;

            this.color = color;
            this.oppColor = null;

            this.size = size;
            this.targetSize = size;
            this.startSize = size;

            this.alpha = 1;

            this.nick = '';
            this.targetNick = '';

            this.mass = 0;

            this.removed = false;
            /* false: counted as 0 by the next draw's ++ */
            /* false: counted as 0 by the next draw's ++ */
            this.redrawed = ((false) as unknown as number);

            this.splitTime = 0;

            this.isFood = isFood;
            this.isVirus = isVirus;
            this._lmMotherVirus = false;
            this.isPlayerCell = isPlayer;

            this.shortMass = shortMass;
            this.virMassShots = virusMassShots;

            this.updateTime =
                Date.now();

            this.time = 0;
        this._lmMassAt = 0;

            /*
             * ============================================================
             * CINEMATIC TRANSIENT STATE
             * ============================================================
             *
             * CRITICAL:
             *
             * ogarbasicassembly instances are pooled/reused.
             *
             * These properties belong to ONE logical cell lifetime only.
             * Never allow a new server cell to inherit a previous dead
             * player's 600 ms death state or an old eater's pulse timestamp.
             */
            this._deathSlowMo =
                false;

            this._eatPulseTime =
                0;
            this._lm3dAnK = 0;

            /*
             * Any previous transient GPU ownership must also be discarded.
             */
            this._webglRendered =
                false;

            this._pixiBodyRendered =
                false;

            this._skipCanvasSkin =
                false;

            this._pixiSkinId =
                0;

            /*
             * IMPORTANT:
             *
             * Cells are pooled and reused.
             *
             * Jelly state belongs to the OLD logical cell and MUST NOT
             * survive when this JavaScript object is recycled for another ID.
             *
             * Without this reset:
             *   - a normal cell can inherit a virus' 100-point perimeter;
             *   - a virus can inherit another cell's radial velocities;
             *   - maxPointRad can belong to a completely different body;
             *   - skins can briefly clip against an old polygon.
             */
            if (this.points) {
                this.points.length = 0;
            }
            else {
                this.points = [];
            }

            if (this.pointsVel) {
                this.pointsVel.length = 0;
            }
            else {
                this.pointsVel = [];
            }
            this._lmJn = 0;
            this._lmJa = this.points;

            this.maxPointRad = 0;
            this._lmJellyCX = this._lmJellyCY = NaN;
            /* a recycled object is another cell: its Liquid slot is released on the next frame */
            this._lmLq = null;
            this._lmJellyHeld = false;
            this._lmJellyRest = false;
            this._lmJellyFrom = null;

            /* a reused object starts outside every indexed list */
            this._cellsIdx = this._virusIdx = this._foodIdx = this._foodMultiIdx = -1;
            this._lmFoodEnt = this._lmObsSet = this._lmFoodCol = null;
            /* a new pellet: not the old one another connection saw eaten (lmFoodRemove) */
            this._lmFoodEaten = false;
            this._playerIdx = this._playerMultiIdx = this._removedIdx = -1;
            this._lmOwnIdx = -1;
            this._lmOwner = null;
            /* and without the old cell's observation and hide-step fields (the constructor's list;
             * startX / startY / startSize / updateTime are set above) */
            this.spectator = this._lmSrc = this._lmGen = this._lmRawId = undefined;
            this._lmRawColor = this.rawServerColor = this._lmServerColor = this._lmSrvName = this._lmRawX = this._lmRawY = undefined;
            this._lmVX = this._lmVY = undefined;
            /* a reused object was never drawn as this cell: its first glide starts at its stamp */
            this._lmMovedAt = this._lmFrom = this._lmFromUt = undefined;
            this._lmVelocityAt = this._lmVelSize = 0;
            this.isEjected = this.invisible = this.isPlayerCellMulti = this._lmAnchored = undefined;
            this._lmMbSeenF = this._lmMbLookT = this._lmMbSticky = this._lmMbTwin = this._lmMbAmb = this._lmMbPosDup = undefined;
            this._lmMbEaseRev = this._lmMbPhysicalF = this._lmMbKeepF = this._lmMbKeepT = undefined;
            this._lmMbPhysicalEvidence = undefined;
            this._lmMbLook = this._lmMbLookSC = this._lmMbLookST = this._lmMbLookSR = this._lmMbLookSN = this._lmMbLookSE = this._lmMbLookSK = undefined;
            if (this._lmMbLookE && typeof lmMbLookLeave === 'function') lmMbLookLeave(this);
            this._lmMbLookSS = this._lmMbLookSG = this._lmMbLookE = this._lmMbLookI = undefined;
            this._lmMbGB = this._lmMbGS = this._lmMbGO = this._lmMbCI = undefined;
            this._lmMbHidF = this._lmMbHidN = this._lmMbHides = this._lmMbHandTo = this._lmMbHandF = this._lmMbHandProven = this._lmMbGoneT = undefined;
            this._lmEaten = this._lmEatenT = this._lmJellyFromSrc = this._lmJellyFromGen = this._lmJellyFromRaw = undefined;
            /* a new cell: not the old one's physical cell (lmCellIdentity) */
            this._lmOwnProxy = this._lmCanonId = undefined;
            this._lmFadeLook = null;

            return this;
        };
        /* A removed pellet of a spect.js connection made into that connection's next pellet
         * (Spect._lmFoodRelease): the constructor runs again on it, so every field starts as on a
         * new cell and in the same order (one object shape); the jelly point arrays are kept, empty
         * (the constructor empties and keeps them: it makes no array, no closure for a reused one). */
        /** @this {LmCell} @param {CellId} id @param {number} e @param {number} s @param {number} size @param {string | null} color
         * @param {boolean | number} isFood @param {boolean | number} isVirus @param {boolean} isPlayer
         * @param {boolean} shortMass @param {boolean} virusMassShots
         * @returns {LmCell} */
        this._lmRenew = function (this: LmCell, id: CellId, e: number, s: number, size: number, color: string | null, isFood: boolean | number, isVirus: boolean | number, isPlayer: boolean, shortMass: boolean, virusMassShots: boolean): LmCell {
            ogarbasicassembly.call(this, id, e, s, size, color, isFood, isVirus, isPlayer, shortMass, virusMassShots);
            return this;
        };
    }).call(ogarbasicassembly.prototype);
})();

window._lmCore_cell_entity = true;
