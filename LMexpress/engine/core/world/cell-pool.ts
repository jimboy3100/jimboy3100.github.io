// @ts-check
/* cell-pool.js — The pellet pools: a removed pellet nothing holds any more is kept (lmPelletPut, at
 * most LM_PELLET_POOL a connection) and made into its connection's next pellet (lmPelletTake: _lmRenew
 * runs the constructor on it again); lmMainFoodPool is the main connection's. And the cell object
 * pool ogarCellPool and getPooledCell (a released cell is reused through its reset).
 * One of the cell files split unchanged out of world/cell-model.js (#80 A7), loaded in this order:
 * cell-index.js, cell-pool.js, cell-entity.js, cell-jelly.js, cell-motion.js, cell-labels.js and
 * cell-model.js last (the drawing, the window aliases, window.legendmod1 and window.lmCellIdx). The
 * prototype methods are added to ogarbasicassembly.prototype in their old order, one block per file.
 */
    /* the main connection's removed pellets (agar-world-updates.js: its eat records and remove list) */
    /** @type {LmCell[]} */
    var lmMainFoodPool: LmCell[] = [];
    /* the spare pellets one connection keeps */
    var LM_PELLET_POOL = 256;
    /** @param {LmCell[]} pool @param {LmCell} cell @returns {boolean} */
    /* A removed pellet kept in pool, only when nothing holds it any more (the caller checks it is its
     * connection's): removeCell() took it out of every list, the food list (_lmFoodEnt) and the
     * per-connection index; no removal fade (LM.removedCells); never drawn as a cell or seen by the
     * hide step (no copy points at it); none of the fields a cell gets outside the constructor
     * (account, friend, imsolo owner, potion). Its food anchor is let go (dead already: its cell is
     * removed, lmAnchorLive) and its pool count raised (a cached record of it, lmAnchorRecLive, never
     * takes the next pellet as its own). No connection's any more: a second put finds it so. */
    function lmPelletPut(pool: LmCell[], cell: LmCell): boolean {
        if (pool.length >= LM_PELLET_POOL || !cell.removed || typeof cell._lmRenew !== 'function' ||
            cell._lmFoodEnt || cell._lmObsSet || cell._lmOwner || cell.redrawed || cell._lmMbSeenF !== undefined || cell._lmMbTwin !== undefined ||
            cell.accID !== undefined || cell.fbID !== undefined || cell.isFriend !== undefined || cell.imsoloOwnerID !== undefined || cell.isPotion !== undefined) return false;
        var gone = legendmod.removedCells;
        if (gone && cell._removedIdx >= 0 && gone[cell._removedIdx] === cell) return false;
        var a = cell._lmAnchored;
        if (a && a !== true && a.cell === cell) {
            a.alive = false;
            a.cell = null;
        }
        cell._lmPoolN = (cell._lmPoolN || 0) + 1;
        cell.spectator = /** @type {ConnectionId} no connection's */ ((0) as ConnectionId);
        pool.push(cell);
        return true;
    }
    /** @param {LmCell[]} pool @param {CellId} id @param {number} x @param {number} y @param {number} size
     * @param {string | null} color @param {boolean | number} isFood @param {boolean | number} isVirus
     * @param {boolean} shortMass @param {boolean} virusMassShots @returns {LmCell} */
    /* the next pellet of pool's connection: a kept one made new, or a new cell */
    function lmPelletTake(pool: LmCell[], id: CellId, x: number, y: number, size: number, color: string | null, isFood: boolean | number, isVirus: boolean | number, shortMass: boolean, virusMassShots: boolean): LmCell {
        var spare = pool.pop();
        return spare !== undefined ? spare._lmRenew(id, x, y, size, color, isFood, isVirus, false, shortMass, virusMassShots) :
            new (ogarbasicassembly as LmCellConstructor)(id, x, y, size, /** @type {string} null: a record without colour, as always */ ((color) as string), isFood, isVirus, false, shortMass, virusMassShots);
    }
    /** @type {LmCell[]} */
    var ogarCellPool: LmCell[] = [];
    /** @param {CellId} id @param {number} e @param {number} s @param {number} size @param {string} color
     * @param {boolean | number} isFood @param {boolean | number} isVirus @param {boolean} isPlayer
     * @param {boolean} shortMass @param {boolean} virusMassShots @returns {LmCell} */
    function getPooledCell(id: CellId, e: number, s: number, size: number, color: string, isFood: boolean | number, isVirus: boolean | number, isPlayer: boolean, shortMass: boolean, virusMassShots: boolean): LmCell {
        if (ogarCellPool.length > 0) {
            var cell = (ogarCellPool.pop()!); /* length > 0 */
            cell.reset(id, e, s, size, color, isFood, isVirus, isPlayer, shortMass, virusMassShots);
            return cell;
        }
        return new (ogarbasicassembly as LmCellConstructor)(id, e, s, size, color, isFood, isVirus, isPlayer, shortMass, virusMassShots);
    }

window._lmCore_cell_pool = true;
