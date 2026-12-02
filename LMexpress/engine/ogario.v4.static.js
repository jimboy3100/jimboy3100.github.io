// @ts-check
if (!window._lmEngineProjectStarted) {
    window._lmStaticInitPending = true;
    if (typeof window.thelegendmodproject === 'function') window.thelegendmodproject();
}
