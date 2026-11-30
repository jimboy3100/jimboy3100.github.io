/* The merge time of an own cell, the one rule of every merge countdown (the seconds timer, the
 * merge rings of render-2d-overlays.js, the merge sound of modules/hudhelpers.js): 29 s + 8/300 s
 * per mass. That is the LegendWorld / Expanding Land server's rule (server.c: merge_seconds =
 * 29 + 8/300 * mass) and the agar.io estimate. */
import type { MassCell } from './types';

/* The mass is the server's (targetSize), not the drawn size that is still animating after a
 * split; without a size, cell.mass. */
export function cellMass(cell: MassCell | null | undefined): number {
    const s = cell ? cell.targetSize || cell.size : undefined;
    return s !== undefined && s > 0 ? s * s / 100 : (Number(cell ? cell.mass : undefined) || 0);
}

export function duration(mass: number): number {
    return 29 + (8 / 300) * (mass > 0 ? mass : 0);
}
