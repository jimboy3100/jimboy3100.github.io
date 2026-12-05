# Expanding Land handoffs

LegendWorld server patches from the 2026-12-01/02 Expanding Land multibox and native Full Map
integration handoff, moved here from `temp/` unchanged (same bytes, same names).

| File | What it is |
|---|---|
| expanding-land-integration-server-2026-12-02.patch | Consolidated LegendWorld server package (combines the incremental server patches) |
| expanding-land-native-world-status-server-2026-12-01.patch | Incremental: native world spectate status |
| expanding-land-orphan-identity-server-2026-12-02.patch | Incremental: orphan identity refresh |
| expanding-land-runtime-server-2026-12-02.patch | Incremental: server runtime fixes |
| expanding-land-integration-README-2026-12-02.md | The original handoff: apply steps, exported hashes and the verification log |

Status: on 2026-12-05 each patch still applied forward (and not in reverse) to the local LegendWorld
checkout 701f680b4 of 2026-11-27, which is older than the patches, so they cannot be confirmed as
applied or outstanding. Check the LegendWorld revision and a clean tree with `git apply --check` first.

The Legend Mod client patches and the two incremental server patches of the same handoff no longer
apply in either direction; they and the probe results were removed from `temp/` and stay in the
Git history (404bc6130).
