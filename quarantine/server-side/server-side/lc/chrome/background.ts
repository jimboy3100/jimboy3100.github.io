/* Archived Legend Clan extension: the Manifest V2 background page (manifest.json "background.scripts").
 * A classic script kept for reference, not a new extension entry point. The narrow chrome contract
 * below is local to this archived project (developers/tsconfig.lc-classic.json), not the live
 * extension's chrome declarations. */
interface LcLegacyChrome {
    runtime: { onInstalled: { addListener(fn: () => void): void } };
    storage: { sync: { set(values: { color: string }, callback: () => void): void } };
    declarativeContent: {
        PageStateMatcher: new (options: { pageUrl: { hostEquals: string } }) => object;
        ShowPageAction: new () => object;
        onPageChanged: {
            removeRules(ids: string[] | undefined, callback: () => void): void;
            addRules(rules: { conditions: object[]; actions: object[] }[]): void;
        };
    };
}
declare const chrome: LcLegacyChrome;
chrome.runtime.onInstalled.addListener(function (): void {
    chrome.storage.sync.set({ color: '#3aa757' }, function (): void {
        console.log('The color is green.');
    });
    chrome.declarativeContent.onPageChanged.removeRules(undefined, function (): void {
        chrome.declarativeContent.onPageChanged.addRules([{
            conditions: [new chrome.declarativeContent.PageStateMatcher({
                pageUrl: { hostEquals: 'agar.io' }
            })],
            actions: [new chrome.declarativeContent.ShowPageAction()]
        }]);
    });
});
