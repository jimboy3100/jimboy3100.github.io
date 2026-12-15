// @ts-check
/* cell-index.js — the indexed cell lists: a list keeps each cell's slot on the cell (idxProp), so a
 * removal is O(1) (quickSwapDelete) and a lookup never scans while the slot is right.
 * quickSwapDelete, indexedPush, lmIdxOf, lmIdxRemove, lmIdxFilter, lmIdxClear: moved unchanged from
 * world/cell-model.js (#80 B2) and loaded just before it. indexedPush and lmIdxRemove also tell the
 * food reconciliation (multibox/mb-food-dedup.js) and the held ghosts (multibox/mb-ghosts.js).
 * cell-model.js keeps the window aliases (window.quickSwapDelete ...) and the window.lmCellIdx
 * adapter (spect.js falls back to its own plain lists without it) where they always were.
 * lmCellObserve, lmCellAccount, lmCellUnpublish: the world record steps the main connection and the
 * spect.js connections share (#253 WE-01).
 */

    /* O(1) array removal: swap target with last element, then pop.
     * Only safe for unordered arrays (cells, food, viruses, playerCells).
     * When idxProp is given, the swapped element's stored index is updated. */
    /** @param {LmCell[]} arr @param {number} index @param {string} [idxProp] */
    type LmCellIndexKey = "_cellsIdx" | "_virusIdx" | "_foodIdx" | "_foodMultiIdx" | "_playerIdx" | "_playerMultiIdx" | "_removedIdx" | "_lmOwnIdx";
    function quickSwapDelete<T>(arr: T[], index: number): void;
    function quickSwapDelete(arr: LmCell[], index: number, idxProp: LmCellIndexKey): void;
    function quickSwapDelete<T>(arr: T[], index: number, idxProp?: LmCellIndexKey) {
        var last = arr[arr.length - 1];
        if (index !== arr.length - 1) {
            arr[index] = last;
            if (idxProp && last) (last as T & Pick<LmCell, LmCellIndexKey>)[idxProp] = index;
        }
        arr.pop();
    }
    /* Push and store the array index on the cell for O(1) removal. */
    /** @param {LmCell[]} arr @param {LmCell} cell @param {string} idxProp */
    function indexedPush(arr: LmCell[], cell: LmCell, idxProp: LmCellIndexKey): void {
        cell[idxProp] = arr.length;
        arr.push(cell);
        if (idxProp === '_foodIdx') {
            if (typeof lmFoodBoxAdd === 'function') lmFoodBoxAdd(arr, cell);
            /* a main-socket pellet joins the reconciled food list while other connections have food */
            if (typeof _lmFood !== 'undefined' && _lmFood.on) lmFoodAdd(cell);
        } else if (idxProp === '_cellsIdx' && typeof _lmGhostHold !== 'undefined') {
            /* a cell that can be a player came: the ghosts held near it are judged again (mb-ghosts.js) */
            _lmGhostHold.mark(cell);
        }
    }
    /* Slot of cell in an indexed list, or -1. Every insert, move and drop keeps the
     * stored slot right and -1 means "not in the list", so the common case never scans.
     * Only a slot that is unknown or stale (a list replaced by a reset) falls back to a scan. */
    /** @param {LmCell[] | null | undefined} arr @param {LmCell} cell @param {string} idxProp @returns {number} */
    function lmIdxOf(arr: LmCell[] | null | undefined, cell: LmCell, idxProp: LmCellIndexKey): number {
        var i = cell[idxProp];
        if (i === -1 || !arr) return -1;
        if (i >= 0 && i < arr.length && arr[i] === cell) return i;
        i = arr.indexOf(cell);
        cell[idxProp] = i;
        return i;
    }
    /* Remove cell from an indexed list if it is there; it is marked absent either way. */
    /** @param {LmCell[] | null | undefined} arr @param {LmCell} cell @param {string} idxProp @returns {boolean} */
    function lmIdxRemove(arr: LmCell[] | null | undefined, cell: LmCell, idxProp: LmCellIndexKey): boolean {
        var i = lmIdxOf(arr, cell, idxProp);
        if (i !== -1) {
            /* found in it: lmIdxOf gives -1 for no list */
            quickSwapDelete((arr!), i, idxProp);
            if (idxProp === '_foodIdx' && typeof lmFoodBoxDrop === 'function') lmFoodBoxDrop((arr!), cell);
        }
        cell[idxProp] = -1;
        return i !== -1;
    }
    /* filter() for an indexed list: kept cells get their new slot, dropped ones the absent mark */
    /** @param {LmCell[]} arr @param {string} idxProp @param {(cell: LmCell) => unknown} keep @returns {LmCell[]} */
    function lmIdxFilter(arr: LmCell[], idxProp: LmCellIndexKey, keep: (cell: LmCell) => unknown): LmCell[] {
        var out: LmCell[] = [];
        for (var i = 0; i < arr.length; i++) {
            var c = arr[i];
            if (keep(c)) {
                if (c) c[idxProp] = out.length;
                out.push(c);
            } else if (c) c[idxProp] = -1;
        }
        return out;
    }
    /* A list about to be replaced by []: its cells are marked absent first, so a later
     * removeCell() of a cell kept elsewhere (a multibox unit's) does not scan the new list. */
    /** @param {LmCell[] | null | undefined} arr @param {string} idxProp @returns {LmCell[]} */
    function lmIdxClear(arr: LmCell[] | null | undefined, idxProp: LmCellIndexKey): LmCell[] {
        if (arr) for (var i = 0; i < arr.length; i++) if (arr[i]) arr[i][idxProp] = -1;
        return [];
    }

    /* #253 WE-01: the steps of a world record that the main connection (agar-world-updates.js
     * _lmWuRecCell / _lmWuRecApply) and a spect.js connection (_lmApplyWorldDelta) share. Each keeps its
     * own decoding, colours, ownership evidence and source identity (_lmSrc, _lmGen, _lmRawId); these
     * are the one copy of what both did the same way. No object is made per record. */
    /* A record's observation: its speed from the last packet (lmObsVelocity, not for a pellet), the
     * motion from where the cell is drawn now to the record's position (moveCell runs it over the
     * animation time from updateTime), the packet time and its kind. */
    function lmCellObserve(cell: LmCell, x: number, y: number, size: number, now: number,
        isFood: LmCell['isFood'], isVirus: LmCell['isVirus'], isEjected: LmCell['isEjected']): void {
        if (!isFood && typeof lmObsVelocity === 'function') lmObsVelocity(cell, x, y, now);
        cell.startX = cell.x;
        cell.startY = cell.y;
        cell.startSize = cell.size;
        cell.targetX = x;
        cell.targetY = y;
        cell.targetSize = size;
        cell.updateTime = now;
        cell.isFood = isFood;
        cell.isVirus = isVirus;
        cell.isEjected = isEjected;
    }
    /* A record's account id (AP-05): the indexed friend lookup, no closure per cell, and an account
     * without a friend clears the previous one's fbID (undefined as on a new cell: its readers test
     * !== undefined). */
    function lmCellAccount(cell: LmCell, accountID: number | undefined, fbOnline: ArrayLike<LmFbFriend>): void {
        cell.accID = accountID;
        var friend = fbOnline.length ? _lmFbFriend(fbOnline, accountID) : undefined;
        if (friend !== undefined) cell.fbID = friend['fbId'];
        else if (cell.fbID !== undefined) cell.fbID = undefined;
    }
    /* A new cell whose publication threw (a list or ownership callback): out of every list it may have
     * joined (food: the connection's pellet list, LM.food or LM.foodMulti; players: the main player's
     * own cells, none for a spect.js connection) and out of the lookup under key while it still holds
     * it, marked removed; the record's error goes on. */
    function lmCellUnpublish(world: LmConnection, cell: LmCell, key: string | number, food: LmCell[] | null | undefined,
        foodKey: '_foodIdx' | '_foodMultiIdx', players: LmCell[] | null | undefined): void {
        if (world.viruses) lmIdxRemove(world.viruses, cell, '_virusIdx');
        if (world.cells) lmIdxRemove(world.cells, cell, '_cellsIdx');
        if (food) lmIdxRemove(food, cell, foodKey);
        if (players) lmIdxRemove(players, cell, '_playerIdx');
        cell.isPlayerCell = false;
        cell.removed = true;
        if (world.indexedCells[key] === cell) delete world.indexedCells[key];
    }
    /* #253 WE-16: the one writer of a cell identity entry (LM._lmCellIdentity: what the main connection
     * keeps of a cell it no longer has, so a later plain update brings it back with its colour, skin,
     * name and account). Its three sources call it: a record (agar-world-updates.js _lmWuRecIdentity), a
     * dropped update (cell-identity-scan.js _lmCellIdentityScan) and the main-only world reset's keep
     * rule (world-session.js _lmWorldReset). Only the fields given are written (null colour, skin null,
     * named false, accKnown false: left as they are); the entry is made at its first field. Its lifetime
     * (made, kept, emptied or dropped per reset scope and ClearAll) is the world reset's (_lmWorldReset)
     * and the ClearAll handler's. */
    function lmCellIdentityNote(mem: Map<number, LmCellIdentity>, id: number, color: string | null, srv: string | null,
        skin: string | null, name: string, named: boolean, acc: number | undefined, accKnown: boolean): LmCellIdentity {
        var e = mem.get(id);
        if (!e) mem.set(id, e = { color: null, srv: null, skin: null, name: '', named: false });
        if (color) { e.color = color; e.srv = srv; }
        if (skin !== null) e.skin = skin;
        if (named) { e.name = name; e.named = true; }
        if (accKnown) { e.acc = acc; e.accKnown = true; }
        return e;
    }

window._lmCore_cell_index = true;
