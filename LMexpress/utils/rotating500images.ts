// @ts-check
(function () {
var picSrc = $(".agario-profile-picture").attr("src");
if (!picSrc) return;
var image = new Image;
image.src = picSrc;
var canvas = document.createElement("canvas");
var ctx = canvas.getContext("2d");
if (!ctx || !document.body) return;
document.body.appendChild(canvas);
/** @type {number} */
var w: number,/** @type {number} */h: number;
function resize(){ w = canvas.width = innerWidth; h = canvas.height = innerHeight;}
resize();
window.addEventListener("resize",resize);
/**
 * @param {number} min
 * @param {number} [max]
 */
function rand(min: number,max?: number){return Math.random() * (max ?(max-min) : min) + (max ? min : 0) }
/**
 * @param {number} count
 * @param {(n: number) => void} callback
 */
function DO(count: number,callback: (n: number) => void){ while (count--) { callback(count) } }
/** @type {LmRotatingSprite[]} */
const sprites: LmRotatingSprite[] = [];
DO(500,()=>{
    sprites.push({
       x : rand(w), y : rand(h),
       xr : 0, yr : 0, // actual position of sprite
       r : rand(Math.PI * 2),
       scale : rand(0.1,0.25),
       dx : rand(-2,2), dy : rand(-2,2),
       dr : rand(-0.2,0.2),
    });
});
/**
 * @param {HTMLImageElement} img
 * @param {LmRotatingSprite} spr
 */
function drawImage(img: HTMLImageElement, spr: LmRotatingSprite){
    if (!ctx) return;
    ctx.setTransform(spr.scale, 0, 0, spr.scale, spr.xr, spr.yr); // sets scales and origin
    ctx.rotate(spr.r);
    ctx.drawImage(img, -img.width / 2, -img.height / 2);
}
var rafId = 0;
function update(){
    if (!ctx) return;
    var ihM,iwM;
    ctx.setTransform(1,0,0,1,0,0);
    ctx.clearRect(0,0,w,h);
    if(image.complete && image.naturalWidth > 0){
      var iw = image.width;
      var ih = image.height;
      for(var i = 0; i < sprites.length; i ++){
          var spr = sprites[i];
          spr.x += spr.dx;
          spr.y += spr.dy;
          spr.r += spr.dr;
          iwM = iw * spr.scale * 2 + w;
          ihM = ih * spr.scale * 2 + h;
          spr.xr = ((spr.x % iwM) + iwM) % iwM - iw * spr.scale;
          spr.yr = ((spr.y % ihM) + ihM) % ihM - ih * spr.scale;
          drawImage(image,spr);
      }
    }    
    rafId = requestAnimationFrame(update);
}
rafId = requestAnimationFrame(update);
window.addEventListener("pagehide", function () {
    if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
    window.removeEventListener("resize", resize);
});
})();
