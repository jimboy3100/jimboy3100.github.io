/* The browser extension's own pages for the type check: LMexpress/extension/background.js (the
 * service worker), popup.js (+ texts.js, which developers/i18n/extension.js writes from the i18n sources) and writer.js.
 * content.js is not checked (it holds the generated shared loader bootstrap).
 * No @types/chrome here: only the chrome.* calls these files make are declared, as Chrome documents them. */
interface LmChromeEvent<F> { addListener(callback: F): void; }
declare namespace chrome {
    namespace storage {
        interface StorageChange { oldValue?: unknown; newValue?: unknown; }
        /* the values are what the extension stored (enabled: boolean, languagemod: number) */
        const local: {
            get(keys: string[] | Record<string, unknown>, callback: (items: Record<string, unknown>) => void): void;
            set(items: Record<string, unknown>, callback?: () => void): void;
        };
        const onChanged: LmChromeEvent<(changes: Record<string, StorageChange>, areaName: string) => void>;
    }
    namespace runtime {
        interface MessageSender { id?: string; url?: string; }
        const id: string;
        function getManifest(): { version: string };
        function getURL(path: string): string;
        function sendMessage(message: unknown, callback: (response?: { on?: boolean; error?: string }) => void): void;
        const lastError: { message?: string } | undefined;
        const onInstalled: LmChromeEvent<() => void>;
        const onStartup: LmChromeEvent<() => void>;
        /* message: whatever the sender posted (structured clone; Chrome's own typings say any too, the
         * messaging boundary); return true to answer later with sendResponse */
        const onMessage: LmChromeEvent<(message: any, sender: MessageSender, sendResponse: (response?: unknown) => void) => boolean>;
    }
    namespace declarativeNetRequest {
        function updateEnabledRulesets(options: { enableRulesetIds?: string[]; disableRulesetIds?: string[] }, callback?: () => void): void;
    }
}
