// @ts-check
// 1. key events

(function() {
    /**
     * @constructor
     * @this {LmKeyEvent}
     * @param {LmKeyEventData} data
     * @param {string} [type]
     */
    var KeyEvent = function(data, type) {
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
    };

    KeyEvent.prototype.toNative = function() {
        /* old IE's document.createEventObject first; the key fields are then set on the event
         * (compatibility boundary: any) */
        /** @type {any} */
        var event = /** @type {any} */ (document).createEventObject ? /** @type {any} */ (document).createEventObject() : document.createEvent('Events');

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

    /** @param {any} element a DOM element or the document; old IE's fireEvent fallback (compatibility boundary) */
    KeyEvent.prototype.fire = function(element) {
        var event = this.toNative();
        if (element.dispatchEvent) {
            element.dispatchEvent(event);
            return;
        }

        element.fireEvent('on' + this.type, event);
    };

    // simulates complete key event as if the user pressed the key in the browser
    // triggers a keydown, then a keypress, then a keyup
    /**
     * @param {number} charCode
     * @param {number} keyCode
     * @param {string[]} [modifiers] 'shift', 'ctrl', 'alt', 'meta'
     * @param {any} [element] see fire (default: the document)
     * @param {number} [repeat]
     */
    KeyEvent.simulate = function(charCode, keyCode, modifiers, element, repeat) {
        if (modifiers === undefined) {
            modifiers = [];
        }

        if (element === undefined) {
            element = document;
        }

        if (repeat === undefined) {
            repeat = 1;
        }

        /** @type {Record<string, number>} */
        var modifierToKeyCode = {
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

        /** @type {string[]} */
        var modifiersToInclude = [];
        /** @type {KeyEvent[]} */
        var keyEvents = [];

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
(function($){
  /**
   * @param {string | RegExp} finder
   * @param {string} replacement
   * @param {Node} element
   * @param {string} [blackList]
   * @returns {void}
   */
  var replacer = function(finder, replacement, element, blackList) {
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

      if (node.nodeType !== 3 || !regex.test(/** @type {Text} */ (node).data)) { /* nodeType 3: a text node */
        continue;
      }

      var frag = (function(){
        var html = /** @type {Text} */ (node).data.replace(regex, replacement); /* a text node (checked above) */
        var wrap = document.createElement('span');
        var frag = document.createDocumentFragment();

        wrap.innerHTML = html;

        while (wrap.firstChild) {
          frag.appendChild(wrap.firstChild);
        }

        return frag;
      })();

      var parent = /** @type {Node} */ (node.parentNode); /* element: node is one of its childNodes */
      parent.insertBefore(frag, node);
      parent.removeChild(node);
    }
  }

  /**
   * @this {any} a jQuery collection (untyped jQuery, compatibility boundary)
   * @param {string | RegExp} finder
   * @param {string} replacement
   * @param {string} [blackList]
   */
  $.fn.replace = function(finder, replacement, blackList) {
    return this.each(/** @this {HTMLElement} */ function(){
      replacer(finder, replacement, $(this).get(0), blackList);
    });
  }
})(jQuery);

//3. Play Music
/** @param {string} url */
function playSound(url){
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
(function($){
	
	/**
	 * @this {any} a jQuery collection (untyped jQuery, compatibility boundary)
	 * @param {string[]} [only]
	 * @param {string[]} [except]
	 */
	$.fn.getStyles = function(only, except) {
		
		// the map to return with requested styles and values as KVP
		/** @type {Record<string, unknown>} */
		var product = {};
		
		// the style object from the DOM element we need to iterate through
		/* a CSSStyleDeclaration read by name, or old IE's currentStyle (compatibility boundary: any) */
		/** @type {any} */
		var style;
		
		// recycle the name of the style attribute
		var name;
		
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
					/** @param {string} a @param {string} b */
					var uc = function (a, b) {
							return b.toUpperCase();
					};			
					/** @param {string} string */
					var camelize = function(string){
						return string.replace(pattern, uc);
					};
					
					// make sure we're getting a good reference
					if (style = window.getComputedStyle(dom, null)) {
						var camel, value;
						// opera doesn't give back style.length - use truthy since a 0 length may as well be skipped anyways
						if (style.length) {
							for (var i = 0, l = /** @type {number} */ (style.length); i < l; i++) { /* getComputedStyle's CSSStyleDeclaration */
								name = style[i];
								camel = camelize(name);
								value = style.getPropertyValue(name);
								product[camel] = value;
							}
						} else {
							// opera
							for (name in style) {
								camel = camelize(name);
								value = style.getPropertyValue(name) || style[name];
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
				else if (style = dom.style) {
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
	/**
	 * @this {any} a jQuery collection (untyped jQuery, compatibility boundary)
	 * @param {unknown} source a selector, DOM element or jQuery collection
	 * @param {string[]} [only]
	 * @param {string[]} [except]
	 */
	$.fn.copyCSS = function(source, only, except) {
		var styles = $(source).getStyles(only, except);
		this.css(styles);
		
		return this;
	};
	
})(jQuery);
