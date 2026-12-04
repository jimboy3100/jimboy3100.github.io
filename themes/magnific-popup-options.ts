/* Legacy theme gallery page: Magnific Popup set-up for image galleries and video/map links (2018
 * template). Nothing in this repository loads it since themes/index.html dropped its startup
 * dependencies (c919ad8f4); the public URL themes/magnific-popup-options.js stays for outside copies.
 * Needs the page's jQuery with jquery.magnific-popup (2018 template plugin, no longer
 * served from themes/: the outside copy must bring it). */
$(document).ready(function() {
  // MagnificPopup
	var magnifPopup = function() {
		$('.image-popup').magnificPopup({
			type: 'image',
			removalDelay: 300,
			mainClass: 'mfp-with-zoom',
			gallery:{
				enabled:true
			},
			zoom: {
				enabled: true, // By default it's false, so don't forget to enable it

				duration: 300, // duration of the effect, in milliseconds
				easing: 'ease-in-out', // CSS transition easing function

				// The "opener" function should return the element from which popup will be zoomed in
				// and to which popup will be scaled down
				// By default it looks for an image tag:
				opener: function(openerElement: LmJq) {
				// openerElement is the element on which popup was initialized, in this case its <a> tag
				// you don't need to add "opener" option if this code matches your needs, it's the default one.
				return openerElement.is('img') ? openerElement : openerElement.find('img');
				}
			}
		});
	};

	var magnifVideo = function() {
		$('.popup-youtube, .popup-vimeo, .popup-gmaps').magnificPopup({
        disableOn: 700,
        type: 'iframe',
        mainClass: 'mfp-fade',
        removalDelay: 160,
        preloader: false,

        fixedContentPos: false
    });
	};




	// Call the functions
	magnifPopup();
	magnifVideo();

});
