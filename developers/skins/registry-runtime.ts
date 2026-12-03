interface LmGeneratedSkinRegistry {
    v: number;
    src: string;
    lr: string;
    a: Record<string, string>;
    x: string;
    j: string;
}
(function (r: LmGeneratedSkinRegistry) {
    if (window.LMSkinResolver && window.LMSkinResolver.setRegistry) window.LMSkinResolver.setRegistry(r);
    else window.LMSkinRegistry = r;
})(__LM_SKIN_REGISTRY_PAYLOAD__);
