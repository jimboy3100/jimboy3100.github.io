// @ts-check
/* cell-index.js — the indexed cell lists: a list keeps each cell's slot on the cell (idxProp), so a
 * removal is O(1) (quickSwapDelete) and a lookup never scans while the slot is right.
 * quickSwapDelete, indexedPush, lmIdxOf, lmIdxRemove, lmIdxFilter, lmIdxClear: moved unchanged from
 * world/cell-model.js (#80 B2) and loaded just before it. indexedPush and lmIdxRemove also tell the
 * food reconciliation (multibox/mb-food-dedup.js) and the held ghosts (multibox/mb-ghosts.js).
 * cell-model.js keeps the window aliases (window.quickSwapDelete ...) and the window.lmCellIdx
 * adapter (spect.js falls back to its own plain lists without it) where they always were.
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

window._lmCore_cell_index = true;
