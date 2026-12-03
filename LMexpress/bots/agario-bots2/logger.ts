require('colour');

interface ColourText {
    readonly green: string;
    readonly yellow: string;
    readonly red: string;
    readonly white: ColourText;
    readonly bold: string;
}

const colorize = (s: string): ColourText => s as unknown as ColourText;

const Logger = {
    prefix: {
        g: colorize('INFO: ').green,
        a: colorize('ALERT:').yellow,
        e: colorize('ERROR:').red
    },

    __(prefix: string, msg: string): void {
        console.log(prefix + ' ' + colorize(msg).white.bold);
    },

    error(...args: unknown[]): void {
        let msg = '';
        for (let i = 0; i < args.length; i++) {
            msg += String(args[i]) + ' ';
        }
        Logger.__(Logger.prefix.e, msg);
    },

    warn(...args: unknown[]): void {
        let msg = '';
        for (let i = 0; i < args.length; i++) {
            msg += String(args[i]) + ' ';
        }
        Logger.__(Logger.prefix.a, msg);
    },

    good(...args: unknown[]): void {
        let msg = '';
        for (let i = 0; i < args.length; i++) {
            msg += String(args[i]) + ' ';
        }
        Logger.__(Logger.prefix.g, msg);
    }
};

export = Logger;
