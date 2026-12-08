//v0.1

$(document).ready(function() {
    $("#imgur img.lazy").lazyload({
        effect : "fadeIn",
        skip_invisible : true
    });
    
    $("#hizliresim img.lazy").lazyload({
        effect : "fadeIn",
        skip_invisible : true
    });
    $("#videoSkins img.lazy").lazyload({
        effect : "fadeIn",
        skip_invisible : true
    });	
     $("#lowres img.lazy").lazyload({
        effect : "fadeIn",
        skip_invisible : true
    });	
     $("#vanillaskins img.lazy").lazyload({
        effect : "fadeIn",
        skip_invisible : true
    });
	
    $("img.lazy").on("click", function(this: HTMLElement, e: Event) {
        e.preventDefault();
        var url = $(this).attr("src");
        $("#skin-url").val(url).select();
        try {
            document.execCommand("copy");
        } catch (e) {}
    });
    
    $("#skin-url").on("click", function(this: HTMLElement, _e: Event) {
        $(this).select();
        try {
            document.execCommand("copy");
        } catch (e) {}
    });

	$("#nav a").on("click", function(this: HTMLElement) {
        var _this = $(this);
        if (_this.hasClass("link")) {
            return;
        }
        $("#nav a").removeClass("active");
        _this.addClass("active");
        var id = _this.attr("href");
        $(".skins-wrapper").hide();
        $(id).show();
        $(window).scrollTop(0).trigger("scroll");
        return false;
    });
	/* #PosttoNonIframe stays hidden (its click called copy(), which no script defines) */
	$("#PosttoNonIframe").hide();
	$(".lazy2").parent().click(function(this: HTMLElement) {
		var hello=this;
		/*$("video").each(function() {
			if ($(hello).children().attr("src")!=$(this).get(0).firstElementChild.src){
				$(this).get(0).pause();
			}
		});*/		
        $("#skin-url").val($(hello).children().attr("src")).select();
    });
	/* a preview video of the list: its first child is its <source>. playing is no property of a media
	 * element (it reads undefined), so the test below lets play() run on each enter, as it always did */
	interface LmSkinPreviewVideo extends HTMLVideoElement { readonly firstElementChild: HTMLSourceElement; readonly playing?: boolean }
	$(".lazy2").parent().mouseenter(function(this: HTMLElement) {
		var hello=this;
		$("video").each(function(this: HTMLElement) {
			if ($(hello).children().attr("src")!=($(this).get(0) as LmSkinPreviewVideo).firstElementChild.src){
				($(this).get(0) as LmSkinPreviewVideo).pause();
			}
			else{
				if (!($(this).get(0) as LmSkinPreviewVideo).playing){
					($(this).get(0) as LmSkinPreviewVideo).play()
				}
			}
		});		
        //$("#skin-url").val($(hello).children().attr("src")).select();
    }).mouseleave(function(this: HTMLElement) {
		$("video").each(function(this: HTMLElement) {
				($(this).get(0) as LmSkinPreviewVideo).pause();
			
		});		
        //$("#skin-url").val($(hello).children().attr("src")).select();
    });	
});
