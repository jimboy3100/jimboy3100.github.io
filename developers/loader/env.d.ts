/* Ambient browser/extension/userscript host declarations for developers/loader/*.ts (strict, zero any). */

interface LmxGmInfo {
    script?: { version?: string };
    scriptHandler?: string;
    version?: string;
}

interface LmxGmXhrResponse {
    status: number;
    finalUrl?: string;
    responseText: string;
}

interface LmxGmXhrRequest {
    method: string;
    url: string;
    timeout?: number;
    nocache?: boolean;
    revalidate?: boolean;
    onload?: (res: LmxGmXhrResponse) => void;
    onerror?: (err: unknown) => void;
    ontimeout?: () => void;
    onabort?: () => void;
}

type LmxGmXhrFn = (details: LmxGmXhrRequest) => { abort?: () => void } | Promise<unknown> | void;

interface LmxGmApi {
    info?: LmxGmInfo;
    xmlHttpRequest?: LmxGmXhrFn;
    getValue?: (key: string, defaultValue: unknown) => Promise<unknown>;
    setValue?: (key: string, value: unknown) => Promise<void>;
    deleteValue?: (key: string) => Promise<void>;
}

declare const GM: LmxGmApi | undefined;
declare const GM_info: LmxGmInfo | undefined;
declare const GM_xmlhttpRequest: LmxGmXhrFn | undefined;
declare const GM_registerMenuCommand: ((caption: string, onClick: () => void, accessKey?: string) => void) | undefined;
declare const GM_getValue: ((key: string, defaultValue?: unknown) => unknown) | undefined;
declare const GM_setValue: ((key: string, value: unknown) => void) | undefined;
declare const GM_deleteValue: ((key: string) => void) | undefined;
declare const GM_addValueChangeListener:
    ((key: string, cb: (name: string, oldVal: unknown, newVal: unknown, remote: boolean) => void) => string | number) | undefined;
declare const GM_removeValueChangeListener: ((listenerId: string | number) => void) | undefined;

declare const LMX_US_TEXTS: Record<string, string[]>;
declare const LMX_EXT_CODES: string[];
declare function lmxExtLang(chosen: unknown): number;
declare function lmxExtText(key: string, n?: number): string;

interface LmxExtStorageChange {
    newValue?: unknown;
}

interface LmxExtSyncRulesMsg {
    type: 'syncRules';
}

interface LmxExtFetchMsg {
    type: 'fetch';
    url: string;
}

type LmxExtMessage = LmxExtSyncRulesMsg | LmxExtFetchMsg;

interface LmxExtMessageResponse {
    on?: boolean;
    data?: string;
    error?: string;
}

interface LmxExtStorageGetResult {
    enabled?: unknown;
    [key: string]: unknown;
}

declare const chrome: {
    runtime: {
        lastError?: { message?: string } | null;
        getManifest: () => { version: string };
        sendMessage: (message: LmxExtMessage, callback: (response?: LmxExtMessageResponse) => void) => void;
    };
    storage: {
        local: {
            get: (keys: Record<string, unknown>, callback: (result?: LmxExtStorageGetResult) => void) => void;
            set: (items: Record<string, unknown>, callback?: () => void) => void;
            remove: (keys: string | string[], callback?: () => void) => void;
        };
        onChanged?: {
            addListener?: (cb: (changes: Record<string, LmxExtStorageChange | undefined>, area?: string) => void) => void;
            removeListener: (cb: (changes: Record<string, LmxExtStorageChange | undefined>, area?: string) => void) => void;
        };
    };
};

interface Window {
    _lmBootStatus?: {
        stage?: string;
        reason?: string;
        failed?: number;
        executionFailed?: number;
    };
    LM?: {
        boot?: {
            requiredFailed?: string;
            initState?: string;
            initError?: string;
        };
    };
}
