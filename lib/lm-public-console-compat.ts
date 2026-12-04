/* Preserve the legacy no-op console fallback at the existing inline execution points. */
(function (): void {
    const runtime: { console?: unknown } = window;
    runtime.console = runtime.console || (document.currentScript?.getAttribute('data-lm-console-arity') === '0'
        ? function (): void {} : function (_t: unknown): void {});
})();
