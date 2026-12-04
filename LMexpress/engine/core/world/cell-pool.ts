// @ts-check
/* cell-pool.js — The cell object pool: ogarCellPool and getPooledCell (a released cell is reused
 * through its reset).
 * One of the cell files split unchanged out of world/cell-model.js (#80 A7), loaded in this order:
 * cell-index.js, cell-pool.js, cell-entity.js, cell-jelly.js, cell-motion.js, cell-labels.js and
 * cell-model.js last (the drawing, the window aliases, window.legendmod1 and window.lmCellIdx). The
 * prototype methods are added to ogarbasicassembly.prototype in their old order, one block per file.
 */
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
