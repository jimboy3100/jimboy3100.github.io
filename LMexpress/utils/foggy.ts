// Foggy, v1.1.1
//
// Description: jQuery plugin for blurring page elements
// Homepage:    http://nbartlomiej.github.com/foggy
// Author:      nbartlomiej@gmail.com

interface LmFoggyCollection {
    [index: number]: HTMLElement | undefined;
    css(values: Record<string, string | number>): LmFoggyCollection;
    appendTo(target: LmFoggyCollection | HTMLElement): LmFoggyCollection;
    find(selector: string): LmFoggyCollection;
    html(): string;
    empty(): LmFoggyCollection;
    each(fn: (index: number, element: HTMLElement) => void): LmFoggyCollection;
}
interface LmFoggyJQuery {
    (value: string | HTMLElement, props?: {
        html: string; class: string
    }): LmFoggyCollection;
    (value: number[][]): {
        each(fn: (index: number, offset: number[]) => void): unknown
    };
    extend<T extends object, U>(target: T, source: U): T & U;
    grep<T>(array: T[], test: (item: T, index: number) => boolean): T[];
    inArray(value: number, array: number[]): number;
    fn: {
        foggy?: (
            this: LmFoggyCollection,
            options?: false | Partial<LmFoggySettings>
        ) => LmFoggyCollection;
    };
}
interface LmFoggyPass {
    content: string; position: string; offset: number[]; opacity: number;
    render(target: LmFoggyCollection): void;
}
interface LmFoggyCircle {
    radius: number;
    includes(x: number, y: number): boolean;
    points(): number[][];
}
interface LmFoggyOverlay {
    element: HTMLElement;
    settings: LmFoggySettings;
    calculateOffsets(radius: number, quality: number): number[][];
    getContent(): string;
    render(): void;
}
interface LmFoggyFilter {
    element: HTMLElement;
    settings: LmFoggySettings;
    render(): void;
}

(function(e: LmFoggyJQuery){
    e.fn.foggy = function(this: LmFoggyCollection, t?: false | Partial<LmFoggySettings>){
        var n = {opacity: .8, blurRadius: 2, quality: 16, cssFilterSupport: true};
        var r = {opacity: 1, blurRadius: 0};
        var i: LmFoggySettings;
        if (t == false) {
            i = e.extend(n, r);
        } else {
            i = e.extend(n, t);
        }
        var s = function(this: LmFoggyPass, e: string, t: string, n: number[], r: number){
            this.content = e;
            this.position = t;
            this.offset = n;
            this.opacity = r;
        };
        /* a function's prototype is any (lib.d.ts): each one is cast to the instance it makes */
        (s.prototype as LmFoggyPass).render = function(this: LmFoggyPass, t: LmFoggyCollection){
            e("<div/>", {html: this.content, "class": "foggy-pass-" + this.position}).css({
                position: this.position,
                opacity: this.opacity,
                top: this.offset[0],
                left: this.offset[1]
            }).appendTo(t);
        };
        var o = function(this: LmFoggyCircle, e: number){
            this.radius = e;
        };
        (o.prototype as LmFoggyCircle).includes = function(this: LmFoggyCircle, e: number, t: number){
            if (Math.pow(e, 2) + Math.pow(t, 2) <= Math.pow(this.radius, 2)) {
                return true;
            } else {
                return false;
            }
        };
        (o.prototype as LmFoggyCircle).points = function(this: LmFoggyCircle){
            var e: number[][] = [];
            for (var t = -this.radius; t <= this.radius; t++) {
                for (var n = -this.radius; n <= this.radius; n++) {
                    if (this.includes(t, n)) {
                        e.push([t, n]);
                    }
                }
            }
            return e;
        };
        var u = function(this: LmFoggyOverlay, e: HTMLElement, t: LmFoggySettings){
            this.element = e;
            this.settings = t;
        };
        (u.prototype as LmFoggyOverlay).calculateOffsets = function(this: LmFoggyOverlay, t: number, n: number){
            var r = e.grep((new (o as typeof o & { new(radius: number): LmFoggyCircle })(t)).points(), function(e: number[]){
                return e[0] != 0 || e[1] != 0;
            });
            var i: number[][];
            if (r.length <= n) {
                i = r;
            } else {
                var s = r.length - n;
                var u: number[] = [];
                for (var a = 0; a < s; a++) {
                    u.push(Math.round(a * (r.length / s)));
                }
                i = e.grep(r, function(_t: number[], n: number){
                    if (e.inArray(n, u) >= 0) {
                        return false;
                    } else {
                        return true;
                    }
                });
            }
            return i;
        };
        (u.prototype as LmFoggyOverlay).getContent = function(this: LmFoggyOverlay){
            var t = e(this.element).find(".foggy-pass-relative")[0];
            if (t) {
                return e(t).html();
            } else {
                return e(this.element).html();
            }
        };
        (u.prototype as LmFoggyOverlay).render = function(this: LmFoggyOverlay){
            var t = this.getContent();
            e(this.element).empty();
            var n = e("<div/>").css({position: "relative"});
            var r = this.calculateOffsets(this.settings.blurRadius * 2, this.settings.quality);
            var i = this.settings.opacity * 1.2 / (r.length + 1);
            (new (s as typeof s & { new(content: string, position: string, offset: number[], opacity: number): LmFoggyPass })(t, "relative", [0, 0], i)).render(n);
            e(r).each(function(_e: number, r: number[]){
                (new (s as typeof s & { new(content: string, position: string, offset: number[], opacity: number): LmFoggyPass })(t, "absolute", r, i)).render(n);
            });
            n.appendTo(this.element);
        };
        var a = function(this: LmFoggyFilter, e: HTMLElement, t: LmFoggySettings){
            this.element = e;
            this.settings = t;
        };
        (a.prototype as LmFoggyFilter).render = function(this: LmFoggyFilter){
            var n = this.settings.blurRadius;
            e(this.element).css({"-webkit-filter": "blur(" + n + "px)", opacity: i.opacity});
        };
        return this.each(function(_e: number, t: HTMLElement){
            if (i.cssFilterSupport && "-webkit-filter" in document.body.style) {
                (new (a as typeof a & { new(element: HTMLElement, settings: LmFoggySettings): LmFoggyFilter })(t, i)).render();
            } else {
                (new (u as typeof u & { new(element: HTMLElement, settings: LmFoggySettings): LmFoggyOverlay })(t, i)).render();
            }
        });
    };
})(jQuery);
