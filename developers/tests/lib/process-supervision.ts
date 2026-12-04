/* Direct child supervision for the opt-in Expanding Land runners (#114 AH): one owner, not a test runner.
 * done and failed resolve with evidence (never reject), so a watch used only for cleanup leaves no
 * unhandled rejection. A fixture server exit is a failure even at code 0. A process error after spawn is
 * not proof of exit. deadline() clears its timer but does not cancel the task: callers own their
 * children and stop them in finally. stopChild awaits the actual exit and escalates to SIGKILL when the
 * normal termination does not end the process; it does not kill descendants of the child. */
import cp = require('node:child_process');

export type Exit = { code: number | null; signal: NodeJS.Signals | null; error?: Error };
export interface ChildWatch {
    readonly child: cp.ChildProcess;
    readonly done: Promise<Exit>;
    readonly failed: Promise<Error>;
    current(): Exit | undefined;
    assertAlive(label: string): void;
}
function description(exit: Exit): string {
    return exit.error?.message ?? (exit.signal ? 'signal ' + exit.signal : 'exit ' + exit.code);
}
export function watchChild(child: cp.ChildProcess): ChildWatch {
    let result: Exit | undefined, problem: Error | undefined;
    let finish!: (value: Exit) => void, fail!: (error: Error) => void;
    const done = new Promise<Exit>(resolve => { finish = resolve; });
    const failed = new Promise<Error>(resolve => { fail = resolve; });
    function settle(exit: Exit): void {
        if (result) return;
        result = exit;
        finish(exit);
        fail(exit.error ?? Error('Child stopped: ' + description(exit)));
    }
    child.once('exit', (code, signal) => settle({ code, signal }));
    child.on('error', error => {
        problem ??= error;
        fail(error);
        // A spawn failure has no PID. Other process errors are not proof of exit.
        if (child.pid === undefined) settle({ code: null, signal: null, error });
    });
    function current(): Exit | undefined {
        if (!result && (child.exitCode !== null || child.signalCode !== null))
            settle({ code: child.exitCode, signal: child.signalCode });
        return result;
    }
    current();
    return { child, done, failed, current, assertAlive(label: string): void {
        const exit = current();
        if (exit) throw Error(label + ': ' + description(exit));
        if (problem) throw Error(label + ': ' + problem.message);
        if (child.pid === undefined) throw Error(label + ': child not spawned');
    } };
}
export function deadline<T>(task: Promise<T>, ms: number, label: string): Promise<T> {
    if (!Number.isSafeInteger(ms) || ms < 1 || ms > 2147483647) throw Error('Invalid timeout: ' + label);
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(Error('Timeout: ' + label)), ms);
    });
    return Promise.race([task, timeout]).finally(() => clearTimeout(timer));
}
/* the task's result, only while the fixture server is still running before and after it */
export async function whileServerAlive<T>(server: ChildWatch, task: Promise<T>, ms: number): Promise<T> {
    // Rejection handlers are attached even when the server is already dead.
    const race = Promise.race([task, server.failed.then((error): never => { throw error; })]);
    const result = await deadline(race, ms, 'fixture run');
    server.assertAlive('Fixture server stopped');
    return result;
}
export async function stopChild(watch: ChildWatch, graceMs = 2000, killMs = 3000): Promise<Exit> {
    const already = watch.current();
    if (already) return already;
    if (watch.child.pid === undefined) return deadline(watch.done, killMs, 'failed spawn settlement');
    watch.child.kill('SIGTERM');
    try {
        return await deadline(watch.done, graceMs, 'graceful child exit');
    } catch {
        const exit = watch.current();
        if (exit) return exit;
        watch.child.kill('SIGKILL');
        return deadline(watch.done, killMs, 'forced child exit');
    }
}
export async function stopChildren(watches: readonly ChildWatch[]): Promise<void> {
    const results = await Promise.allSettled(watches.map(watch => stopChild(watch)));
    const failures = results.flatMap(r => r.status === 'rejected' ? [r.reason as unknown] : []);
    if (failures.length) throw new AggregateError(failures, 'Fixture child cleanup failed');
}
