// @ts-check
/* cell-identity-scan.js — Main-player suppression and the cell identity scan of a world update.
 * Moved unchanged out of world-cell-updates.js (#80 C1): one of its consecutive slices, merged into
 * LM right after private-world-updates.js (the same property order and descriptors).
 */
(function () {
    var LM = window.legendmod;

    window._lmMergeDescriptors(LM, {
        /* mainPlayerDeadMbActive drops the dead main client's world updates while a multibox
         * unit plays. It was only cleared on spawn/spectate/connect: when the unit then died or
         * disconnected too, nothing updated the screen (frozen world) until Play. Release it once
         * the unit has had no cells for 1.5 s. */
        _lmKeepMainSuppressed() {
            var now = Date.now();
            /* MB-R23 fix: filter removed cells — a stale array with only removed entries
             * kept the main client suppressed indefinitely (frozen world). */
            if (this.playerCellsMulti && this.playerCellsMulti.length) {
                var hasLiving = false;
                for (var ci = 0; ci < this.playerCellsMulti.length; ci++) {
                    if (this.playerCellsMulti[ci] && !this.playerCellsMulti[ci].removed) { hasLiving = true; break; }
                }
                /* MB-R23: and a unit that holds it (lmMbMainHeld: alive and valid); the cells of a
                 * unit dead, closed or removed that are still listed hold nothing */
                if (hasLiving && lmMbMainHeld()) {
                    this._lmMultiCellsSeenAt = now;
                    return true;
                }
            }
            if (!this._lmMultiCellsSeenAt) this._lmMultiCellsSeenAt = now;
            if (now - this._lmMultiCellsSeenAt < 1500) return true;
            lmMbPlayers.setMainHeld(false, 'no unit cells');
            console.log('[LM] Multibox unit has no cells: main client world updates resumed');
            return false;
        },
        /* An Expanding Land world update (opcode 16) that is dropped (spawn transit gate, dead
         * main client while a multibox unit plays): only keeps the cell identities of updateCells
         * (_lmIdMem) current, so cells it added are not nameless and grey once updates flow again.
         * Elsewhere the identities exist only after the multibox death switch (agar.io format). */
        /** @param {LmWuBuffer} view @param {number} offset */
        _lmCellIdentityScan(view: LmWuBuffer, offset: number): boolean {
            /** @type {Map<number, LmCellIdentity> | null | undefined} */
            var mem: Map<number, LmCellIdentity> | null | undefined = this._lmCellIdentity;
            /* #146 RA-01-03: even without an identity store, held world traffic must be valid.
             * A cut-short packet keeps every identity and cannot grant readiness. */
            var lay = this.serverType === 'garix' ? this._lmWuLay.garix : undefined;
            var rem = this._lmWorldWalk(view, offset, null, lay);
            if (rem < 0) return false;
            /* Garix has its own record/identity apply path. Its sentinel-terminated remove list
             * must not be interpreted by this agar/legacy identity scanner. */
            if (!mem || lay) return true;
            var str = /** @param {number} at */ function (at: number) {
                for (var text = ''; view[at]; at++) text += String.fromCharCode(view[at]);
                try { return decodeURIComponent(escape(text)); } catch (e) { return text; }
            };
            var self = this, n = view.readUInt16LE(offset), i;
            for (i = 0; i < n; i++) mem.delete(view.readUInt32LE(offset + 2 + 8 * i + 4));
            this._lmWorldWalk(view, offset, /** @param {LmWuRecord} r */ function (r: LmWuRecord) {
                if (r.ext & 1) return;
                var color = null, srv = null, skin = null, name = '', named = r.name >= 0, accKnown = r.acc >= 0;
                if (r.rgb >= 0) {
                    var o = r.rgb;
                    color = self.rgb2Hex(~~(0.9 * view[o]), ~~(0.9 * view[o + 1]), ~~(0.9 * view[o + 2]));
                    /* the server's unscaled colour too, as updateCells keeps it (_lmServerColor) */
                    srv = self.rgb2Hex(view[o], view[o + 1], view[o + 2]);
                }
                if (r.skin >= 0) skin = str(r.skin);
                /* as updateCells keeps it (Raga.pw: runtime-globals.js lmRagaSkinUrl) */
                if (skin && self.serverType === 'raga') skin = lmRagaSkinUrl(skin);
                if (named) {
                    name = str(r.name) || '';
                    if (!LM.integrity && name && name.includes('}')) name = name.split('}')[1];
                }
                if (!(color || skin !== null || named || accKnown)) return;
                var e = /** @type {Map<number, LmCellIdentity>} checked at the top */ ((mem) as Map<number, LmCellIdentity>).get(r.id);
                if (!e) /** @type {Map<number, LmCellIdentity>} */ ((mem) as Map<number, LmCellIdentity>).set(r.id, e = { color: null, srv: null, skin: null, name: '', named: false });
                if (color) { e.color = color; e.srv = srv; }
                if (skin !== null) e.skin = skin;
                if (named) { e.name = name; e.named = true; }
                if (accKnown) { e.acc = view.readUInt32LE(r.acc); e.accKnown = true; }
            });
            for (n = view.readUInt16LE(rem), i = 0; i < n; i++) mem.delete(view.readUInt32LE(rem + 2 + 4 * i));
            return true;
        },
    });
    window._lmCore_world_identity_scan = true;
})();
