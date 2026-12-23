const NOISE=`
float h1(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h1(i),h1(i+vec2(1,0)),f.x),mix(h1(i+vec2(0,1)),h1(i+vec2(1,1)),f.x),f.y);}
float fb(vec2 p){return vn(p)*.5+vn(p*2.13+7.1)*.28+vn(p*4.31+3.7)*.22;}`;
const PAL=`uniform vec3 cTop,cMid,cHor,cSeaN,cSeaF,cField,cForL,cForD,cMist,cTrail;uniform float uNight,uT;`;
const SH={
quad:`#version 300 es
in vec2 a;out vec2 v;void main(){v=a*.5+.5;gl_Position=vec4(a,0.,1.);}`,
// 空：木版のぼかし
sky:`#version 300 es
precision highp float;in vec2 v;out vec4 o;${PAL}uniform vec2 uR;uniform float uHor;uniform vec3 uSun;uniform vec3 uSunC;uniform float uMoon;${NOISE}
void main(){vec2 p=v*uR;float y=(v.y-uHor)/(1.-uHor);y=clamp(y,0.,1.);
 float w=(vn(vec2(v.x*3.,v.y*5.))-.5)*.06;float q=y+w;
 vec3 c=mix(cHor,cMid,smoothstep(.0,.42,q));c=mix(c,cTop,smoothstep(.34,.98,q));
 c=mix(c,cTop*.62,smoothstep(.86,1.02,q+.03*vn(vec2(v.x*40.,3.)))*.8); // 一文字ぼかし
 vec2 s=uSun.xy*uR;float d=length(p-s)/uSun.z;float hz=exp(-pow(abs(p.y-s.y)/(uR.y*.10),2.))*exp(-pow(abs(p.x-s.x)/(uR.x*.30),2.));
 c=mix(c,uSunC,.34*hz*(1.-.55*uMoon));c=mix(c,uSunC,.22*smoothstep(3.6,1.,d));
 // 雲：横に長い版木の形
 float cl=fb(vec2(v.x*2.1+uT*.004,y*13.+2.))+.18*vn(vec2(v.x*9.,y*30.));float band=smoothstep(.02,.2,y)*smoothstep(.75,.35,y);
 float m=smoothstep(.69,.705,cl*(.72+.5*band));vec3 cc=mix(mix(cHor,vec3(1.),.22),cMid,smoothstep(.1,.5,y));cc=mix(cc,uSunC,.22*hz);c=mix(c,cc,m*band*.62);
 float disc=smoothstep(1.03,.985,d);c=mix(c,uSunC,disc);
 if(uMoon>.01){float mk=vn(p/uSun.z*2.3+9.)*.16;c=mix(c,uSunC*(1.-mk*.5),disc*uMoon);}
 vec2 g=floor(p/3.);float st=step(.9978,h1(g))*smoothstep(.25,.8,y)*uNight*(.5+.5*sin(uT*1.7+h1(g+3.)*40.));c+=st*.55*(1.-disc);
 o=vec4(c,1.);}`,
land:`#version 300 es
precision highp float;in vec2 a;out vec3 w;uniform mat4 uVP;uniform sampler2D uH;uniform vec4 uE;uniform vec3 uCam;uniform float uC,uEX;
void main(){vec2 p=mix(uE.xy,uE.zw,a);float h=max(texture(uH,a).r*uEX*.001,.003);vec3 q=vec3(p.x,h,-p.y);w=q;float d=distance(q.xz,uCam.xz);q.y-=uC*d*d;gl_Position=uVP*vec4(q,1.);}`,
landF:`#version 300 es
precision highp float;in vec3 w;out vec4 o;${PAL}uniform sampler2D uH,uM,uW;uniform vec4 uE,uWE;uniform vec3 uCam,uL;uniform float uEX;${NOISE}
void main(){vec2 p=vec2(w.x,-w.z),uv=(p-uE.xy)/(uE.zw-uE.xy);vec4 m=texture(uM,uv);if(m.r<.5)discard;
 vec2 e=vec2(1./1024.,1./672.);float k=uEX*.001;float hl=texture(uH,uv-vec2(e.x,0)).r*k,hr=texture(uH,uv+vec2(e.x,0)).r*k,hd=texture(uH,uv-vec2(0,e.y)).r*k,hu=texture(uH,uv+vec2(0,e.y)).r*k;
 vec2 ex=(uE.zw-uE.xy)*e*2.;vec3 n=normalize(vec3(-(hr-hl)/ex.x,1.,(hu-hd)/ex.y));float h=texture(uH,uv).r,sl=1.-n.y;float dist=distance(w,uCam);
 float tuft=fb(p*7.)*.55+fb(p*21.)*.45;float forest=smoothstep(.02,.07,sl+smoothstep(18.,60.,h)*.12+(tuft-.5)*.03);
 float l=dot(n,uL)+(tuft-.5)*.42+(vn(p*60.)-.5)*.16*smoothstep(16.,6.,dist);
 vec3 fo=mix(cForD,cForL,smoothstep(.30,.36,l));fo=mix(fo,mix(cForL,cHor,.28),smoothstep(.70,.75,l));fo=mix(fo,cForD*.82,smoothstep(.10,.06,l)*.7);
 // 田畑：区画ごとに少しずつちがう色
 vec2 r=mat2(.94,.34,-.34,.94)*p*5.5;vec2 ci=floor(r+.25*vec2(vn(r*.4),vn(r*.4+9.)));float pl=h1(ci);vec2 cf=abs(fract(r)-.5);float ln=smoothstep(.46,.5,max(cf.x,cf.y))*smoothstep(18.,7.,dist);
 vec3 fi=cField*(0.93+.14*pl);fi=mix(fi,cForL,step(.74,pl)*.42);fi=mix(fi,cForD,ln*.22);fi*=.97+.06*vn(vec2(r.x*9.,r.y*1.5));
 vec3 c=mix(fi,fo,forest);
 c=mix(c,cTrail*.96,m.b*.34*(1.-.45*uNight)); // ふだんの路線
 float far=smoothstep(14.,42.,dist);c=mix(c,mix(cMid,cHor,.55),far*.72);
 vec2 wu=(p-uWE.xy)/(uWE.zw-uWE.xy);if(wu.x>0.&&wu.x<1.&&wu.y>0.&&wu.y<1.){vec4 t=texture(uW,wu);float g=(vn(p*55.)-.5)*.34+(vn(p*17.)-.5)*.16;
  float b=smoothstep(.22,.42,t.g+g*.8);c=mix(c,mix(vec3(.45,.20,.13),vec3(.36,.13,.14),uNight),b*.8);
  float q=t.r+g*min(1.,t.r*3.)*.7;float a=smoothstep(.10,.36,q);float ed=smoothstep(.05,.13,q)*(1.-smoothstep(.13,.36,q));c=mix(c,cForD*.75,ed*.55);c=mix(c,cTrail*(.95+.08*vn(p*90.)),a);}
 o=vec4(c,1.);}`,
sea:`#version 300 es
precision highp float;in vec2 a;out vec3 w;uniform mat4 uVP;uniform vec3 uCam;uniform float uC;
void main(){vec3 q=vec3(uCam.x+a.x,0.,uCam.z+a.y);w=q;float d=length(a);q.y-=uC*d*d;gl_Position=uVP*vec4(q,1.);}`,
seaF:`#version 300 es
precision highp float;in vec3 w;out vec4 o;${PAL}uniform sampler2D uM;uniform vec4 uE;uniform vec3 uCam,uSun,uSunC,uFw;uniform vec2 uR;uniform float uMoon,uLamps;uniform vec4 uGl;${NOISE}
void main(){vec2 p=vec2(w.x,-w.z),uv=(p-uE.xy)/(uE.zw-uE.xy);vec4 m=(uv.x>0.&&uv.x<1.&&uv.y>0.&&uv.y<1.)?texture(uM,uv):vec4(0.);
 vec2 d=w.xz-uCam.xz;float f=dot(d,uFw.xz),s=dot(d,vec2(-uFw.z,uFw.x)),L=log2(max(length(d),.2));
 vec3 c=mix(cSeaN,cSeaF,smoothstep(3.1,5.7,L+(vn(p*.35)-.5)*.5));
 float shore=smoothstep(.0,.62,m.g);c=mix(c,mix(cSeaN,cSeaF,.75)*1.06,shore*.55); // 岸のぼかし
 float row=L*46.;float id=floor(row);float x=s/length(d)*26.;float wv=vn(vec2(x+id*3.7+uT*.10,id))*.7+vn(vec2(x*3.1-uT*.17,id+5.))*.3;float ln=smoothstep(.5,.15,abs(fract(row)-.5));
 c=mix(c,cSeaN*.74,smoothstep(.60,.66,wv)*ln*.42);c=mix(c,mix(cSeaF,vec3(1.),.35),smoothstep(.72,.77,vn(vec2(x*1.3+id*1.9-uT*.06,id*1.7)))*ln*.34);
 float foam=smoothstep(.30,.36,m.g+(vn(p*16.+uT*.12)-.5)*.10)*(1.-smoothstep(.44,.5,m.g));c=mix(c,mix(vec3(.98,.96,.88),cSeaF,.45*uNight),foam*.62);
 float sx=gl_FragCoord.x/uR.x;float gw=.018+.05*smoothstep(5.8,3.,L);float gl=exp(-pow((sx-uSun.x)/gw,2.))*step(.40,wv)*ln;c=mix(c,uSunC,gl*(.75-.2*uMoon));
 float g2=exp(-pow((sx-uGl.x)/uGl.y,2.))*step(.36,wv)*ln;c=mix(c,vec3(1.,.83,.50),g2*uGl.z*.6);float g3=exp(-pow((sx-uGl.w)/uGl.y,2.))*step(.36,wv)*ln;c=mix(c,vec3(.98,.42,.30),g3*uLamps*.6);
 o=vec4(c,1.);}`,
// 家と乗り物（インスタンス）
box:`#version 300 es
precision highp float;in vec3 a;in vec3 n;in vec4 i0;in vec4 i1;in vec4 i2;out vec3 nv;out vec3 vl;out vec4 vc;out float vd;uniform mat4 uVP;uniform vec3 uCam;uniform float uC,uSz;
void main(){vec3 q=a*vec3(i1.x,i1.z,i1.y)*uSz;float c=cos(i0.w),s=sin(i0.w);q=vec3(q.x*c+q.z*s,q.y,-q.x*s+q.z*c);nv=vec3(n.x*c+n.z*s,n.y,-n.x*s+n.z*c);q+=i0.xyz;vl=a;vc=vec4(i2.rgb,i1.w);vd=distance(q,uCam);float d=distance(q.xz,uCam.xz);q.y-=uC*d*d;gl_Position=uVP*vec4(q,1.);}`,
boxF:`#version 300 es
precision highp float;in vec3 nv,vl;in vec4 vc;in float vd;out vec4 o;${PAL}uniform vec3 uL;uniform float uBus;${NOISE}
void main(){float l=dot(normalize(nv),uL);vec3 roof=vc.rgb;vec3 tint=mix(vec3(1.),cMid*1.25+.12,.35+.45*uNight);vec3 c;float up=step(.25,nv.y);
 if(uBus<.5){vec3 wall=mix(vec3(.95,.90,.78),vec3(.80,.74,.62),step(.3,l));c=mix(wall*(.72+.3*smoothstep(.1,.3,l)),roof*(.74+.4*smoothstep(.25,.45,l)),up)*tint*(1.-.42*uNight);
  float lit=step(h1(vec2(vc.a,2.)),uNight*.75);c=mix(c,vec3(1.,.80,.42),(1.-up)*lit*step(.1,vl.y)*.92);c=mix(c,mix(cField,cForL,.35),smoothstep(6.,22.,vd)*.42*(1.-up*0.)*(1.-lit*.8));float far=smoothstep(14.,40.,vd);c=mix(c,mix(cMid,cHor,.5),far*.6);}
 else{c=roof*(.75+.35*smoothstep(0.,.4,l))*mix(vec3(1.),tint,.5);c=mix(c,vec3(.97,.93,.82)*mix(1.,.62,uNight),step(.93,vl.y)*up*.85);float wd=step(.42,vl.y)*step(vl.y,.80)*(1.-up);float post=step(.14,fract(vl.x*5.+.5));c=mix(c,mix(vec3(.16,.22,.30),vec3(1.,.86,.50),clamp(uNight*1.6+.1,0.,1.)),wd*post*step(.5,vc.a));}
 o=vec4(c,1.);}`,
wear:`#version 300 es
in vec4 a;out float t;uniform vec4 uWE;uniform float uS;out float al;void main(){vec2 u=(a.xy-uWE.xy)/(uWE.zw-uWE.xy);gl_Position=vec4(u*2.-1.,0.,1.);gl_PointSize=max(1.5,abs(a.z)*2.*uS);t=step(a.z,0.);al=a.w;}`,
wearF:`#version 300 es
precision highp float;in float t,al;out vec4 o;void main(){float d=length(gl_PointCoord-.5)*2.;float k=smoothstep(1.,.35,d)*al;o=vec4(k*(1.-t),k*t,0.,k);}`,
post:`#version 300 es
precision highp float;in vec2 v;out vec4 o;${PAL}uniform sampler2D uS,uD;uniform vec2 uR,uPx;uniform float uMist,uHor;${NOISE}
float ld(vec2 u){float z=texture(uD,u).r*2.-1.;return 2.*.08*260./(260.+.08-z*(260.-.08));}
float cap(vec2 p,vec2 a,float L,float r){p-=a;p.x-=clamp(p.x,0.,L);return length(p)-r;}
float gasumi(vec2 p,vec2 b,float s,float sg){ // すやり霞：丸い端の帯が段になって重なる
 float d=1e3;for(int i=0;i<5;i++){float k=float(i);float L=(2.6-.46*k+1.1*h1(vec2(k,b.x)))*s;float x=b.x+sg*(.35*h1(vec2(k,3.))*s);d=min(d,cap(vec2((p.x-x)*sg,p.y-b.y-k*.215*s),vec2(-3.*s,0.),L+3.*s-.4*s,.118*s));}return d;}
void main(){vec3 c=texture(uS,v).rgb;float d=ld(v);
 vec2 e=uPx;float dl=ld(v-vec2(e.x,0)),dr=ld(v+vec2(e.x,0)),du=ld(v+vec2(0,e.y)),dd=ld(v-vec2(0,e.y));float lap=max(abs(dl+dr-2.*d),abs(du+dd-2.*d))/d;
 float ink=smoothstep(.006,.03,lap)*smoothstep(60.,18.,d)*step(v.y,uHor+.2);ink*=.72+.4*vn(v*uR*.35);c=mix(c,mix(vec3(.11,.16,.23),vec3(.02,.04,.09),uNight),ink*.68);
 vec2 p=v*uR/uR.y;float W=uR.x/uR.y;float s=.205*uMist;
 float m1=gasumi(p,vec2(-.06,-.075+.004*sin(uT*.2)),s*1.12,1.),m2=gasumi(p,vec2(W+.04,-.085+.004*sin(uT*.17+2.)),s*1.05,-1.);
 float ml=min(m1,m2);float px=1.2/uR.y;float a=smoothstep(px,-px,ml);float fade=mix(1.,.86,smoothstep(0.,-.09,ml));vec3 mc=cMist*(1.-.10*smoothstep(-.004,-.05,ml)+.05*vn(p*vec2(14.,120.)));float el=smoothstep(.0035,.0012,abs(ml+.0018));
 c=mix(c,mc,a*fade*step(.001,uMist));c=mix(c,mix(cForD,cMid,.25),el*.5*step(.001,uMist));
 float g=vn(v*uR*.9)*.5+vn(v*uR*vec2(.16,.9))*.5;c*=1.-.085*(g-.35);c+=(h1(v*uR+.5)-.5)*.018; // 紙のけば、ばれんの跡
 o=vec4(c,1.);}`,
spr:`#version 300 es
in vec2 a;in vec4 i0;in vec4 i1;in vec4 i2;out vec2 v;out vec4 c;uniform vec2 uR;uniform vec2 uG;void main(){float cs=cos(i1.w),sn=sin(i1.w);vec2 q=vec2(a.x*.5*i0.z,(a.y*.5+.5-i1.z)*i0.w);q=vec2(q.x*cs-q.y*sn,q.x*sn+q.y*cs);vec2 p=(i0.xy+q)/uR*2.-1.;gl_Position=vec4(p,0.,1.);v=(vec2(a.x*.5+.5,.5-a.y*.5)+i1.xy)/uG;c=i2;}`,
sprF:`#version 300 es
precision highp float;in vec2 v;in vec4 c;out vec4 o;uniform sampler2D uA;void main(){vec4 t=texture(uA,v);o=vec4(t.rgb*c.rgb,t.a)*c.a;}`,
glowF:`#version 300 es
precision highp float;in vec2 v;in vec4 c;out vec4 o;uniform vec2 uG;void main(){vec2 q=fract(v*uG)-.5;float d=length(q)*2.;float k=pow(max(0.,1.-d),2.2);o=vec4(c.rgb*k*c.a,0.);}`
};
