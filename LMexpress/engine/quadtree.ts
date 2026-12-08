interface LmQuadNativeNode {
    x: number; y: number; w: number; h: number;
    points: LmJellyPoint[] | null; children: LmQuadNativeNode[] | null;
    containsPoint(point: LmJellyPoint): boolean;
    overlaps(aabb: LmJellyBox): boolean;
    insert(point: LmJellyPoint, maxPoints: number): void;
    some(aabb: LmJellyBox, test: (point: LmJellyPoint | null | undefined) => unknown): boolean;
    split(maxPoints: number): void;
    clear(): void;
}
interface LmQuadNativeTree extends LmPointQuadTree {
    root: LmQuadNativeNode; maxPoints: number; clear(): void;
}
var PointQuadTree: (new (x: number, y: number, w: number, h: number, maxPoints: number) => LmPointQuadTree) | undefined=(function(){"use strict";var GROWTH=1.1;function Node(this: LmQuadNativeNode,x: number,y: number,w: number,h: number){this.x=x;this.y=y;this.w=w;this.h=h;this.points=[];this.children=null;}
Node.prototype={containsPoint:function(this: LmJellyBox,point: LmJellyPoint){return point.x>=this.x&&point.x<=this.x+this.w&&point.y>=this.y&&point.y<=this.y+this.h;},overlaps:function(this: LmQuadNativeNode,aabb: LmJellyBox){return aabb.x<this.x+this.w&&aabb.x+aabb.w>this.x&&aabb.y<this.y+this.h&&aabb.y+aabb.h>this.y;},insert:function(this: LmQuadNativeNode,point: LmJellyPoint,maxPoints: number){if(this.children!=null){var col=point.x>this.x+this.w/2;var row=point.y>this.y+this.h/2;this.children[+col + +row*2].insert(point,maxPoints*GROWTH);}else{this.points!.push(point);if(this.points!.length>maxPoints&&this.w>1){this.split(maxPoints);}}},some:function(this: LmQuadNativeNode,aabb: LmJellyBox,test: (point: LmJellyPoint | null | undefined) => unknown){if(this.children!=null){for(var i=0;i<this.children.length;++i){var child=this.children[i];if(child.overlaps(aabb)&&child.some(aabb,test)){return true;}}}else{for(var i=0;i<this.points!.length;++i){var point=this.points![i];if((Node.prototype as LmQuadNativeNode).containsPoint.call(aabb,point)&&test(point)){return true;}}}
return false;},split:function(this: LmQuadNativeNode,maxPoints: number){this.children=[];var halfW=this.w/2;var halfH=this.h/2;for(var y=0;y<2;++y){for(var x=0;x<2;++x){var px=this.x+x*halfW;var py=this.y+y*halfH;this.children.push(new (Node as typeof Node & {new(x: number,y: number,w: number,h: number): LmQuadNativeNode})(px,py,halfW,halfH));}}
var oldPoints=this.points!;this.points=[];var midX=this.x+halfW;var midY=this.y+halfH;for(var i=0;i<oldPoints.length;++i){var point=oldPoints[i];var col=point.x>midX;var row=point.y>midY;this.children[+col + +row*2].insert(point,maxPoints*GROWTH);}},clear:function(this: LmQuadNativeNode){if(this.children!=null){for(var i=0;i<4;++i){this.children[i].clear();}
this.children.length=0;this.children=null;}
this.points!.length=0;this.points=null;}};function PointQuadTree(this: LmQuadNativeTree,x: number,y: number,w: number,h: number,maxPoints: number){this.root=new (Node as typeof Node & {new(x: number,y: number,w: number,h: number): LmQuadNativeNode})(x,y,w,h);this.maxPoints=maxPoints;}
PointQuadTree.prototype={clear:function(this: LmQuadNativeTree){this.root.clear();},insert:function(this: LmQuadNativeTree,point: LmJellyPoint){if(!this.root.containsPoint(point))return;this.root.insert(point,this.maxPoints);},some:function(this: LmQuadNativeTree,aabb: LmJellyBox,test: (point: LmJellyPoint | null | undefined) => unknown){return this.root.some(aabb,test);}};return PointQuadTree as typeof PointQuadTree & {new(x: number,y: number,w: number,h: number,maxPoints: number): LmQuadNativeTree};})();
