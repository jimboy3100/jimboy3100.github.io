import cp = require('child_process');
const spawn = cp.spawn;

function spawnProcess(): void {
    const botsProcess = spawn('node', ['server.js']);
    botsProcess.stdout.on('data', (data: Buffer) => {
        console.log(data.toString());
    });
    botsProcess.stderr.on('data', (data: Buffer) => {
        console.log(data.toString());
    });
    botsProcess.on('exit', (code: number | null) => {
        if (code !== 0) setTimeout(spawnProcess, 1000);
        else console.log('[PROCESS] Clean exit, not restarting');
    });
}

spawnProcess();
