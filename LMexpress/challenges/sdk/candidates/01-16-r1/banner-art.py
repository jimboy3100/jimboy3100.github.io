"""Original 1200x630 artwork for the Day 16 candidate; Pillow, no external assets."""
from PIL import Image, ImageDraw, ImageFont
from pathlib import Path
import math, random, os
W,H=1200,630
S=2
im=Image.new("RGB",(W*S,H*S))
d=ImageDraw.Draw(im)
def rect(x,y,x2,y2,c): d.rectangle((x*S,y*S,x2*S,y2*S),fill=c)
def line(points,c,w=1): d.line([(round(x*S),round(y*S)) for x,y in points],fill=c,width=w*S)
def circle(x,y,r,fill,outline=None,w=1): d.ellipse(((x-r)*S,(y-r)*S,(x+r)*S,(y+r)*S),fill=fill,outline=outline,width=w*S)
def text(x,y,t,size,color,bold=False):
    f=Path(os.environ.get("WINDIR","C:/Windows"))/"Fonts"/("segoeuib.ttf" if bold else "segoeui.ttf")
    font=ImageFont.truetype(str(f),size*S)
    d.text((x*S,y*S),t,font=font,fill=color,anchor="lt")
for y in range(H):
    for x in range(0,W,4):
        q=max(0,1-math.hypot((x-870)/810,(y-285)/620))
        rect(x,y,x+3,y,(int(8+9*q),int(18+29*q),int(27+24*q)))
for x in range(0,W,48):line([(x,0),(x,H)],"#18343d")
for y in range(0,H,48):line([(0,y),(W,y)],"#18343d")
rng=random.Random(16)
for _ in range(75):
    x=rng.randint(580,1188);y=rng.randint(25,605);r=rng.randint(2,5)
    circle(x,y,r+3,"#263944");circle(x,y,r,"#ddbb66")
def cell(x,y,r,base,rim,spikes=False):
    circle(x,y,r+11,"#19333b")
    if spikes:
        pts=[]
        for i in range(64):
            a=math.tau*i/64; rr=r*(1.17 if i%2==0 else .96)
            pts.append(((x+rr*math.cos(a))*S,(y+rr*math.sin(a))*S))
        d.polygon(pts,fill=rim)
    circle(x,y,r,base,rim,3)
    circle(x,y,r*.79,None,rim,1)
    circle(x-r*.29,y-r*.30,r*.13,rim)
    circle(x+r*.31,y+r*.24,r*.08,rim)
# Three tactical cells, one stationary virus shield and a fragmented hostile cell.
for rad in (126,178,229):
    circle(866,319,rad,None,"#2b5b59",1)
line([(610,319),(1140,319)],"#2b5b59")
line([(866,45),(866,590)],"#2b5b59")
cell(865,319,90,"#175b39","#82f3a5",True)
cell(676,421,55,"#1b5772","#74c9ff")
for x,y,r in [(1026,157,49),(1091,244,36),(1012,280,27),(1130,329,24),(1018,378,18)]:
    cell(x,y,r,"#763947","#f67f86")
for x,y in [(775,371),(739,389),(713,405)]:
    line([(x+10,y-8),(x,y),(x+14,y+3)],"#a3d8fb",2)
# opaque editorial panel
rect(0,0,555,H,"#0a1922")
rect(49,53,55,89,"#82f3a5")
text(70,55,"LEGEND MOD / DAILY CHALLENGES",18,"#b5c5ce",True)
text(49,124,"DAY 16",26,"#82f3a5",True)
text(46,189,"THE ART OF",52,"#f1f5f4",True)
text(46,258,"VIRUS",75,"#82f3a5",True)
text(46,346,"WARFARE",75,"#f1f5f4",True)
line([(50,450),(505,450)],"#35685a",2)
text(50,476,"TACTICS / CONTROL / COUNTERATTACK",17,"#b5c5ce",True)
text(50,544,"5 TRIALS     /     15 TROPHIES",22,"#f0d17a",True)
im.resize((W,H),Image.Resampling.LANCZOS).save(Path(__file__).with_name("banner-art.webp"),"WEBP",quality=88,method=6)
