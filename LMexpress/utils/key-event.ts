// 1. key events

type LmKeyNativeEvent = Event & {
    keyCode: number;
    which: number;
    shiftKey: boolean;
    metaKey: boolean;
    altKey: boolean;
    ctrlKey: boolean;
};
type LmKeyLegacyDocument = Document & {
    createEventObject?(): LmKeyNativeEvent;
};
interface LmKeyDispatchTarget {
    dispatchEvent?(event: Event): boolean;
    fireEvent?(name: string, event: LmKeyNativeEvent): unknown;
}
interface LmKeyUtilityElement extends HTMLElement {
    currentStyle?: Record<string, unknown>;
}
interface LmKeyUtilityCollection {
    length: number;
    get(index: number): LmKeyUtilityElement;
    each(fn: (this: HTMLElement) => void): LmKeyUtilityCollection;
    css(name: string): unknown;
    css(values: Record<string, unknown>): LmKeyUtilityCollection;
    getStyles(only?: string[], except?: string[]): Record<string, unknown>;
}
interface LmKeyUtilityJQuery {
    (source: unknown): LmKeyUtilityCollection;
    fn: {
        replace?: (
            this: LmKeyUtilityCollection,
            finder: string | RegExp,
            replacement: string,
            blackList?: string
        ) => LmKeyUtilityCollection;
        getStyles?: (
            this: LmKeyUtilityCollection,
            only?: string[],
            except?: string[]
        ) => Record<string, unknown>;
        copyCSS?: (
            this: LmKeyUtilityCollection,
            source: unknown,
            only?: string[],
            except?: string[]
        ) => LmKeyUtilityCollection;
    };
}
interface LmKeyUtilityInstance extends LmKeyEvent {
    toNative(): LmKeyNativeEvent;
    fire(element: LmKeyDispatchTarget): void;
}
interface LmKeyUtilityStatic extends LmKeyEventStatic {
    new(data: LmKeyEventData, type?: string): LmKeyUtilityInstance;
    prototype: LmKeyUtilityInstance;
}

(function() {
    var KeyEvent = function(
        this: LmKeyUtilityInstance,
        data: LmKeyEventData,
        type?: string
    ) {
        this.keyCode = 'keyCode' in data ? data.keyCode : 0;
        this.charCode = 'charCode' in data ? data.charCode : 0;

        var modifiers = 'modifiers' in data ? data.modifiers : [];

        this.ctrlKey = false;
        this.metaKey = false;
        this.altKey = false;
        this.shiftKey = false;

        for (var i = 0; i < modifiers.length; i++) {
            this[modifiers[i] + 'Key'] = true;
        }

        this.type = type || 'keypress';
    } as LmKeyUtilityStatic;

    KeyEvent.prototype.toNative = function(this: LmKeyUtilityInstance): LmKeyNativeEvent {
        /* old IE's document.createEventObject first; the key fields are then set on the event
         * (compatibility boundary: LmKeyLegacyDocument) */
        var event: LmKeyNativeEvent = ((document) as LmKeyLegacyDocument).createEventObject ? ((document) as LmKeyLegacyDocument).createEventObject!() : document.createEvent('Events') as LmKeyNativeEvent;

        if (event.initEvent) {
            event.initEvent(this.type, true, true);
        }

        event.keyCode = this.keyCode;
        event.which = this.charCode || this.keyCode;
        event.shiftKey = this.shiftKey;
        event.metaKey = this.metaKey;
        event.altKey = this.altKey;
        event.ctrlKey = this.ctrlKey;

        return event;
    };

    KeyEvent.prototype.fire = function(this: LmKeyUtilityInstance, element: LmKeyDispatchTarget) {
        var event = this.toNative();
        if (element.dispatchEvent) {
            element.dispatchEvent(event);
            return;
        }

        element.fireEvent!('on' + this.type, event);
    };

    // simulates complete key event as if the user pressed the key in the browser
    // triggers a keydown, then a keypress, then a keyup
    KeyEvent.simulate = function(
        charCode: number,
        keyCode: number,
        modifiers?: string[],
        element?: LmKeyDispatchTarget,
        repeat?: number
    ) {
        if (modifiers === undefined) {
            modifiers = [];
        }

        if (element === undefined) {
            element = document;
        }

        if (repeat === undefined) {
            repeat = 1;
        }

        var modifierToKeyCode: Record<string, number> = {
            'shift': 16,
            'ctrl': 17,
            'alt': 18,
            'meta': 91
        };

        // if the key is a modifier then take it out of the regular
        // keypress/keydown
        if (keyCode == 16 || keyCode == 17 || keyCode == 18 || keyCode == 91) {
            repeat = 0;
        }

        var modifiersToInclude: string[] = [];
        var keyEvents: LmKeyUtilityInstance[] = [];

        // modifiers would go down first
        for (var i = 0; i < modifiers.length; i++) {
            modifiersToInclude.push(modifiers[i]);
            keyEvents.push(new KeyEvent({
                charCode: 0,
                keyCode: modifierToKeyCode[modifiers[i]],
                modifiers: modifiersToInclude
            }, 'keydown'));
        }

        // @todo factor in duration for these
        while (repeat > 0) {
            keyEvents.push(new KeyEvent({
                charCode: 0,
                keyCode: keyCode,
                modifiers: modifiersToInclude
            }, 'keydown'));

            keyEvents.push(new KeyEvent({
                charCode: charCode,
                keyCode: charCode,
                modifiers: modifiersToInclude
            }, 'keypress'));

            repeat--;
        }

        keyEvents.push(new KeyEvent({
            charCode: 0,
            keyCode: keyCode,
            modifiers: modifiersToInclude
        }, 'keyup'));

        // now lift up the modifier keys (last pressed first; going backwards, the splice
        // no longer skips every other modifier)
        for (i = modifiersToInclude.length - 1; i >= 0; i--) {
            var modifierKeyCode = modifierToKeyCode[modifiersToInclude[i]];
            modifiersToInclude.splice(i, 1);
            keyEvents.push(new KeyEvent({
                charCode: 0,
                keyCode: modifierKeyCode,
                modifiers: modifiersToInclude
            }, 'keyup'));
        }

        for (i = 0; i < keyEvents.length; i++) {
            // console.log('firing', keyEvents[i].type, keyEvents[i].keyCode, keyEvents[i].charCode);
            keyEvents[i].fire(element);
        }
    };

    window.KeyEvent = KeyEvent;
}) ();



// 2. jquery replace
// Gary Haran => gary@talkerapp.com
// This code is released under MIT licence
(function($: LmKeyUtilityJQuery){
  var replacer = function(finder: string | RegExp, replacement: string, element: Node, blackList?: string): void {
    if (!finder || typeof replacement === 'undefined') {
      return
    }
    var regex = (typeof finder == 'string') ? new RegExp(finder, 'g') : finder;

    var childNodes = element.childNodes;
    var len = childNodes.length;

    var list = typeof blackList == 'undefined' ? 'html,head,style,title,link,meta,script,object,iframe,pre,a,' : blackList ;

    while (len--) {
      var node = childNodes[len];

      /* elements only, and never into the black-listed ones (the old test always recursed) */
      if (node.nodeType === 1 && (',' + list).indexOf(',' + node.nodeName.toLowerCase() + ',') === -1) {
        replacer(finder, replacement, node, list);
      }

      if (node.nodeType !== 3 || !regex.test(((node) as Text).data)) { /* nodeType 3: a text node */
        continue;
      }

      var frag = (function(){
        /* only the replacement is markup: the rest of the text node stays text (it went into
         * innerHTML as it was, so a name or message holding "<img onerror=...>" beside the
         * searched words became markup) */
        var data = ((node) as Text).data; /* a text node (checked above) */
        var one = new RegExp(regex.source, regex.flags.replace('g', ''));
        /* the one HTML escaper, LM.utils.escapeHtml (modules/utils/html-escape.js); before it arrived the same escaping here */
        var owner = window.LM && window.LM.utils && window.LM.utils.escapeHtml;
        var esc = function (s: string): string { return owner ? owner(s) : s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;').replace(/`/g, '&#96;'); };
        var html = '', last = 0;
        regex.lastIndex = 0;
        data.replace(regex, function (m: string, ...a: unknown[]) {
          /* the arguments end with the offset and the whole text, then the named groups when there are some */
          var off = Number(typeof a[a.length - 1] === 'object' ? a[a.length - 3] : a[a.length - 2]);
          html += esc(data.slice(last, off)) + m.replace(one, replacement);
          last = off + m.length;
          return m;
        });
        html += esc(data.slice(last));
        var wrap = document.createElement('span');
        var frag = document.createDocumentFragment();

        wrap.innerHTML = html;

        while (wrap.firstChild) {
          frag.appendChild(wrap.firstChild);
        }

        return frag;
      })();

      var parent = ((node.parentNode) as Node); /* element: node is one of its childNodes */
      parent.insertBefore(frag, node);
      parent.removeChild(node);
    }
  }

  $.fn.replace = function(this: LmKeyUtilityCollection, finder: string | RegExp, replacement: string, blackList?: string) {
    return this.each(function(this: HTMLElement){
      replacer(finder, replacement, $(this).get(0), blackList);
    });
  }
})(jQuery);

//3. Play Music
function playSound(url: string){
  var audio = document.createElement('audio');
  audio.style.display = "none";
  audio.src = url;
  audio.autoplay = true;
  audio.onended = function(){
    audio.remove() //Remove when played.
  };
  /* a blocked autoplay (before the first click) or a broken file never "ends":
   * the element stayed in the page for every chat sound */
  audio.onerror = function(){ audio.remove(); };
  document.body.appendChild(audio);
  var p = audio.play && audio.play();
  if (p && p.catch) p.catch(function(){ audio.remove(); });
}

//4. Copy CSS
(function($: LmKeyUtilityJQuery){
	
	$.fn.getStyles = function(this: LmKeyUtilityCollection, only?: string[], except?: string[]) {
		
		// the map to return with requested styles and values as KVP
		var product: Record<string, unknown> = {};
		
		// the style object from the DOM element we need to iterate through
		/* a CSSStyleDeclaration read by name, or old IE's currentStyle */
		var style: (CSSStyleDeclaration & Record<string, unknown>) | Record<string, unknown> | undefined;
		
		// recycle the name of the style attribute
		var name: string;
		
		// if it's a limited list, no need to run through the entire style object
		if (only && only instanceof Array) {
			
			for (var i = 0, l = only.length; i < l; i++) {
				// since we have the name already, just return via built-in .css method
				name = only[i];
				product[name] = this.css(name);
			}
			
		} else {
		
			// prevent from empty selector
			if (this.length) {
				
				// otherwise, we need to get everything
				var dom = this.get(0);
				
				// standards
				if (window.getComputedStyle) {
					
					// convenience methods to turn css case ('background-image') to camel ('backgroundImage')
					var pattern = /\-([a-z])/g;
					var uc = function (_a: string, b: string) {
							return b.toUpperCase();
					};			
					var camelize = function(string: string){
						return string.replace(pattern, uc);
					};
					
					// make sure we're getting a good reference
					if (style = window.getComputedStyle(dom, null) as CSSStyleDeclaration & Record<string, unknown>) {
						var camel: string, value: unknown;
						// opera doesn't give back style.length - use truthy since a 0 length may as well be skipped anyways
						if ((style as CSSStyleDeclaration).length) {
							for (var i = 0, l = ((style as CSSStyleDeclaration).length); i < l; i++) { /* getComputedStyle's CSSStyleDeclaration */
								name = (style as CSSStyleDeclaration)[i];
								camel = camelize(name);
								value = (style as CSSStyleDeclaration).getPropertyValue(name);
								product[camel] = value;
							}
						} else {
							// opera
							for (name in style) {
								camel = camelize(name);
								value = (style as CSSStyleDeclaration).getPropertyValue(name) || style[name];
								product[camel] = value;
							}
						}
					}
				}
				// IE - first try currentStyle, then normal style object - don't bother with runtimeStyle
				else if (style = dom.currentStyle) {
					for (name in style) {
						product[name] = style[name];
					}
				}
				else if (style = dom.style as unknown as Record<string, unknown>) {
					for (name in style) {
						if (typeof style[name] != 'function') {
							product[name] = style[name];
						}
					}
				}
			}
		}
		
		// remove any styles specified...
		// be careful on blacklist - sometimes vendor-specific values aren't obvious but will be visible...  e.g., excepting 'color' will still let '-webkit-text-fill-color' through, which will in fact color the text
		if (except && except instanceof Array) {
			for (var i = 0, l = except.length; i < l; i++) {
				name = except[i];
				delete product[name];
			}
		}
		
		// one way out so we can process blacklist in one spot
		return product;
	
	};
	
	// sugar - source is the selector, dom element or jQuery instance to copy from - only and except are optional
	$.fn.copyCSS = function(this: LmKeyUtilityCollection, source: unknown, only?: string[], except?: string[]) {
		var styles = $(source).getStyles(only, except);
		this.css(styles);
		
		return this;
	};
	
})(jQuery);
