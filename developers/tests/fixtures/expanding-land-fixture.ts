/* Explicitly invoked test-only C fixture generator. Never used by production builds. */
import fs = require('node:fs');
import path = require('node:path');
import assert = require('node:assert/strict');

export type FixtureMode = 'wire-combat' | 'browser-combat' | 'motion';
const SPAWN_ANCHOR = '  double starting_size =\n      sqrt(starting_mass * 100.0);';
const MOTION_ANCHOR = '  srv->spec_compacted_drop_count = 0;\n';
const MOTION_BLOCK = `  /* TEST ONLY: repeatable moving nonfood load. No production code change. */
  if (srv->ticks % 25 == 0 && srv->active_player_count >= 6) {
    int n = 0;
    for (int i=0; i<srv->dynamic_count; ++i) {
      Cell *c=srv->dynamic_nodes[i];
      if (!c || c->is_removed || c->type != CELL_EJECTED || c->owner_id != -1) continue;
      ++n;
      if (!c->is_moving) server_start_cell_boost(srv,c,300.0,(double)((c->id+srv->ticks)%628)/100.0);
    }
    for (int i=n; i<320; ++i) {
      Cell *c=server_alloc_cell(srv);
      if (!c) break;
      double a=(double)i*2.399963229728653;
      double r=srv->map_radius*0.75*sqrt((i+0.5)/320.0);
      cell_init(c,c->id,CELL_EJECTED,vec2(cos(a)*r,sin(a)*r),srv->config.eject_size);
      c->owner_id=-1; c->color=(Color){110,160,230}; c->created_tick=srv->ticks;
      if (!server_start_cell_boost(srv,c,300.0,a+1.57) || !server_add_cell(srv,c)) { server_release_untracked_cell(srv,c); break; }
    }
  }
`;
function combatBlock(browser: boolean): string {
    const name = (player: number): string => browser
        ? player === 1 ? 'LM_BROWSER?' : `Profile #${player}`
        : `LM_WIRE_P${player}`;
    const positions = ['-800, 0', '2000, -1800', '2000, 1800', '-2000, -1800', '-2000, 1800'];
    const lines = [
        '  /* TEST-ONLY executable: deterministic spawn layout, not a production patch. */',
        `  if (strcmp(player->name, "${name(1)}") == 0) {`,
        '    starting_mass = 400.0;',
        '    position = vec2(-2000, 0);'
    ];
    for (let i = 0; i < positions.length; i++) {
        lines.push(`  } else if (strcmp(player->name, "${name(i + 2)}") == 0) {`);
        if (browser && i === 0) {
            lines.push('    static unsigned p2_spawns = 0;',
                '    position = p2_spawns++ == 0 ? vec2(-800, 0) : vec2(2000, 0);');
        } else lines.push(`    position = vec2(${positions[i]});`);
    }
    lines.push('  } else if (strcmp(player->name, "LM_WIRE_RESPAWN") == 0) {',
        '    position = vec2(2000, 0);', '  }');
    return lines.join('\n') + '\n';
}
export function isFixtureMode(value: string | undefined): value is FixtureMode {
    return value === 'wire-combat' || value === 'browser-combat' || value === 'motion';
}
export function fixtureSource(mode: FixtureMode, original: string): string {
    assert(isFixtureMode(mode), 'Unknown fixture mode');
    const input = original.replace(/\r\n/g, '\n');
    const motion = mode === 'motion';
    const anchor = motion ? MOTION_ANCHOR : SPAWN_ANCHOR;
    assert(input.split(anchor).length === 2, 'Unexpected source version');
    const label = motion ? 'motion-fixture' : mode === 'browser-combat' ? 'browser-combat-fixture' : 'combat-fixture';
    const replacement = motion ? anchor + MOTION_BLOCK : combatBlock(mode === 'browser-combat') + anchor;
    return `#define BUILD_GIT_INFO "TEST-ONLY-${label}"\n` + input.replace(anchor, replacement);
}
export function generateFixture(mode: FixtureMode, source: string, output: string): void {
    assert(source && output && path.basename(output) === 'server-fixture.c' &&
        path.resolve(source) !== path.resolve(output), 'Separate fixture source required');
    const content = fixtureSource(mode, fs.readFileSync(source, 'utf8'));
    fs.writeFileSync(output, content, { flag: 'wx' });
}
function main(args: readonly string[]): void {
    const [mode, source, output] = args;
    assert(args.length === 3 && isFixtureMode(mode) && source && output,
        'Usage: node expanding-land-fixture.js wire-combat|browser-combat|motion src/server.c /tmp/server-fixture.c');
    generateFixture(mode, source, output);
}
if (require.main === module) main(process.argv.slice(2));
