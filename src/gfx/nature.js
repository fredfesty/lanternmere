// Shaders for land, grass, water and sky. The height formulas mirror src/sim/land.js.
import { BRDF, COM, SHADOWFN } from './shaders.js';
import { SKY } from './sky.js';
export const GROUND = `
uniform sampler2D uH;uniform vec2 uGW;
float gS(float t){t=clamp((t-.2)/.6,0.,1.);return t*t*(3.-2.*t);}float gD(float t){t=clamp((t-.2)/.6,0.,1.);return 6.*t*(1.-t)/.6;}
vec2 gW(vec2 p){return p+.15*vec2(sin(p.y*2.3+1.7*sin(p.x*.9)),sin(p.x*2.1+1.9*sin(p.y*.8)+2.));}
// height in world units and its slope at a point given in tiles
vec3 ground(vec2 p){float a=p.y*2.3+1.7*sin(p.x*.9),b=p.x*2.1+1.9*sin(p.y*.8)+2.;vec2 w=p+.15*vec2(sin(a),sin(b));float n=uGW.x;ivec2 i=ivec2(clamp(floor(w),vec2(0.),vec2(n-1.)));vec2 f=w-vec2(i);
 float A=texelFetch(uH,i,0).r,B=texelFetch(uH,i+ivec2(1,0),0).r,C=texelFetch(uH,i+ivec2(0,1),0).r,D=texelFetch(uH,i+ivec2(1,1),0).r;float u=gS(f.x),v=gS(f.y);float h=mix(mix(A,B,u),mix(C,D,u),v);
 float du=mix(B-A,D-C,v)*gD(f.x),dv=mix(C-A,D-B,u)*gD(f.y);float ca=.15*cos(a),cb=.15*cos(b);vec2 dx=vec2(1.+ca*1.7*.9*cos(p.x*.9),cb*2.1),dy=vec2(ca*2.3,1.+cb*1.9*.8*cos(p.y*.8));
 vec2 e=min(p,n-p);float m=min(e.x,e.y),dr=smoothstep(4.5,-.5,m)*4.;return vec3(h*uGW.y-dr,vec2(du*dx.x+dv*dx.y,du*dy.x+dv*dy.y)*uGW.y*.5);}
`;
// ---------------------------------------------------------------- land
export const LAND_VS = GROUND + `
layout(location=0) in vec2 aP;layout(location=1) in vec2 iT;uniform mat4 uVP,uVPn,uPVP;out vec3 vW;out vec4 vC,vQ;
void main(){vec2 p=aP+iT;vec3 g=ground(p);vec3 w=vec3(p*2.,g.x);vW=w;gl_Position=uVP*vec4(w,1.);vC=uVPn*vec4(w,1.);vQ=uPVP*vec4(w,1.);}`;
export const LAND_SH_VS = GROUND + `layout(location=0) in vec2 aP;layout(location=1) in vec2 iT;uniform mat4 uVP;void main(){vec2 p=aP+iT;gl_Position=uVP*vec4(p*2.,ground(p).x,1.);}`;
export const LAND_SH_FS = `void main(){}`;
export const BIO = `uniform vec3 uGrA,uGrB,uGrC,uRk,uRk2,uSand,uTop,uCrk;uniform vec4 uBio;`; // bio: snow on tops, glowing cracks, gloss, strata
export const LAND_FS = COM + GROUND + BIO + `
in vec3 vW;in vec4 vC,vQ;layout(location=0) out vec4 o0;layout(location=1) out vec4 o1;layout(location=2) out vec3 o2;layout(location=3) out vec2 o3;
uniform sampler2DArray uDet;uniform sampler2D uNoise,uTile,uRch;uniform float uTime,uWz,uGrid;uniform vec3 uCam,uTm0,uTm1;uniform vec4 uCur,uCurC,uQk;uniform vec2 uFocus;

#ifdef LITE
#define TB(p) textureLod(uNoise,p,1.)
#else
#define TB(p) texture(uNoise,p)
#endif
vec4 dt(vec2 p,float l){return texture(uDet,vec3(p,l));}
void main(){vec2 p=vW.xy*.5;vec3 g=ground(p);float sl=length(g.yz);vec3 N=normalize(vec3(-g.yz,1.));vec2 gw=gW(p);
 vec4 n1=texture(uNoise,vW.xy*.021),n2=texture(uNoise,vW.xy*.11+.3),n3=texture(uNoise,vW.xy*.47);float hz=vW.z-uWz;float big=n1.x*.6+n1.y*.4;
 vec4 T=texture(uTile,p/uGW.x);T=T;vec2 ce=fract(gw)-.5;
 // turf
 vec4 d5=dt(vW.xy*.42,5.),d5b=dt(vW.xy*1.7+.3,5.);float tuft=n3.x*.5+d5b.z*.5;vec3 turf=mix(uGrA,uGrB,smoothstep(.32,.68,big));turf=mix(turf,uGrC,smoothstep(.56,.78,n2.x*.55+n1.z*.45)*.75);turf*=.52+.95*tuft;turf*=mix(.86,1.12,smoothstep(-.2,5.5,hz));
 // rock faces, projected from the side that shows them best
 vec3 b=abs(N);b=vec3(b.x,b.y,0.)/max(b.x+b.y,1e-3);vec4 rx=dt(vec2(vW.y,vW.z*1.25)*.36,5.),ry=dt(vec2(vW.x,vW.z*1.25)*.36,5.),sx=dt(vec2(vW.z,vW.y*.35)*.42,3.),sy=dt(vec2(vW.z,vW.x*.35)*.42,3.);vec4 rk=rx*b.x+ry*b.y,st=sx*b.x+sy*b.y;float band=.5+.5*sin(vW.z*5.2+n2.x*7.+n1.x*9.);vec3 rock=mix(uRk,uRk2,smoothstep(.3,.7,band*uBio.w+n2.y*(1.-uBio.w)));rock*=.40+1.0*rk.z*.7+.5*st.z*.6;
 float ro=smoothstep(.40,.72,sl+(n3.x-.5)*.42+(rk.z-.5)*.25);ro*=mix(.12,1.,smoothstep(.10,.62,hz+(n2.z-.5)*.5));
 // shore
 float sa=smoothstep(.44,.20,hz+(n2.x-.5)*.34)*(1.-ro*.75);vec3 sand=uSand*(.72+.42*n3.x+.25*d5b.z);sand*=mix(.52,1.,smoothstep(-.10,.16,hz+(n2.y-.5)*.12));
 vec3 c=mix(turf,rock,ro);float gr=(1.-ro)*(1.-sa);c=mix(c,sand,sa);float r=mix(.92,.80,ro);r=mix(r,mix(.35,.9,smoothstep(-.05,.25,hz)),sa);
 // snow or salt on whatever faces up
 float sn=uBio.x>0.?smoothstep(.15,.45,uBio.x-.35+(n2.x-.5)*.7+(tuft-.5)*.5+hz*.05-ro*.75-sa*1.2):0.;c=mix(c,uTop*(.86+.2*n3.x),sn);r=mix(r,.55,sn);gr*=1.-sn;
 // lamp gardens: beds and paths around the houses, in the colour of their people
 float ga=clamp(max(T.r,T.g),0.,1.)*(1.-ro),tm=step(T.r,T.g);vec4 nf=texture(uNoise,vW.xy*.0125+.41);float fa=(nf.x-.5)*5.+(nf.y-.5)*2.;float ph=p.x*1.1+p.y*.7+fa;float bed=smoothstep(.22,.34,n2.z*.6+n1.z*.4);float row=.5+.5*cos(ph*14.);float rn=nf.z;float bl=mix(.45,1.,smoothstep(.15,.85,row))*bed;
 vec3 soil=mix(uRk*.5+vec3(.03,.02,.012),uSand*.35,.3)*(.6+.6*n3.x);vec3 crop=mix(tm>.5?mix(uGrB,uTm1*.55,.55)*.9:mix(uGrA*1.25,uTm0*.55,.42),uGrA,.25*n2.x);vec3 path=mix(uSand*.62,uRk2*.9,.35)*(.72+.5*d5b.z);vec3 gd=mix(mix(soil,crop,bl*(.6+.6*n3.y)),path,1.-bed);c=mix(c,gd,ga*.93);r=mix(r,.85,ga);gr*=1.-ga;float dots=bl*step(.80,n3.y+rn*.12)*ga;
 // scorched ground
 float ch=smoothstep(.12,.62,T.b+(n2.x-.5)*.5*step(.01,T.b));c=mix(c,vec3(.018,.015,.014)*(.5+n3.x),ch*.93);vec3 em=vec3(0.);em+=vec3(2.2,.42,.05)*smoothstep(.62,.80,n3.z)*smoothstep(.62,1.,T.b)*ch;
 // embers under a volcanic crust
 if(uBio.y>0.){float k=TB(vW.xy*.052+.13).z*.6+TB(vW.xy*.21).z*.4;float f=smoothstep(.70,.86,k)*(1.-ga)*(1.-sa);em+=uCrk*f*uBio.y*(.6+.5*sin(uTime*.7+n1.x*20.));c*=1.-.6*f;}
 em+=(tm>.5?uTm1:uTm0)*dots*.16;
 // fine relief
 vec2 dn=mix((d5.xy-.5)*1.1+(d5b.xy-.5)*1.0,vec2(0.),ro);vec3 tx=vec3(0.,rx.x-.5,rx.y-.5)*b.x+vec3(ry.x-.5,0.,ry.y-.5)*b.y;vec3 ts=vec3(0.,sx.y-.5,sx.x-.5)*b.x+vec3(sy.y-.5,0.,sy.x-.5)*b.y;N=normalize(N+vec3(dn*.75*(1.-sn*.6),0.)+ro*(tx*1.9+ts*.9));
 N=normalize(N+vec3(vec2(.84,.54)*sin(ph*14.)*.30*bed*ga,0.));
 float ao=mix(1.,.60+.40*rk.z*1.4,ro);ao*=mix(1.,.62+.5*tuft,gr*.8);
 // borders of divine reach, tile grid and the cursor
 vec4 R4=texture(uRch,(p+.5)/(uGW.x+1.));vec2 R=R4.rg;
 // a wisp fen: black water between tussocks
 if(R4.b>.01){float m=smoothstep(.30,.52,R4.b+(n2.x-.5)*.5+(n3.x-.5)*.18);float po=smoothstep(.42,.60,n2.y*.55+n3.y*.25+.12+R4.b*.10);vec3 mu=mix(vec3(.050,.060,.022),vec3(.10,.13,.035),n3.x)*(.6+.8*d5b.z);c=mix(c,mix(mu,vec3(.006,.012,.010),po),m*.96);r=mix(r,mix(.62,.06,po),m);N=normalize(mix(N,vec3(sin(vW.xy*3.1+uTime*.6)*.025,1.),m*po));ao=mix(ao,1.,m*po);em+=vec3(.02,.16,.09)*m*po*smoothstep(.55,.8,TB(vW.xy*.09+uTime*.013).x);}
 // rock running like wax
 if(R4.a>.01){float a=R4.a+(n2.x-.5)*.45+(n3.x-.5)*.12,m=smoothstep(.22,.40,a);vec2 fl=g.yz*uTime*.16;float k1=TB(vW.xy*.13+fl).x,k2=TB(vW.xy*.31+fl*1.9).y;float kk=k1*.6+k2*.4;float hot=smoothstep(.055,.0,abs(kk-.5))*.9+smoothstep(.56,.74,kk+(a-.8)*.12)*.55;c=mix(c,vec3(.022,.017,.016)*(.6+n3.x),m);r=mix(r,.75,m);em*=1.-m;em+=m*(vec3(1.5,.24,.02)*hot+vec3(1.0,.55,.12)*pow(min(hot,1.),4.)*.6+vec3(.10,.008,.0));em+=vec3(.9,.13,.01)*smoothstep(.08,.22,a)*(1.-m)*.35;N=normalize(mix(N,normalize(vec3((k1-.5),(k2-.5),1.2)),m*.6));}
 // where the sleeper shrugged
 if(uQk.w>0.){vec2 v=p-uQk.xy;float d=length(v);float k=TB(vW.xy*.034+.2).x*.6+TB(vW.xy*.10).y*.4,w=.016*uQk.w*smoothstep(uQk.z,uQk.z*.3,d);float cr=smoothstep(w,w*.35,abs(k-.5))*step(.0005,w);c*=1.-.93*cr;em+=(uTm0*.5+vec3(.6,.2,.04))*cr*smoothstep(.5,1.,uQk.w)*.8;}
 vec2 e=abs(R-.32),fw=fwidth(R)+1e-4;float da=smoothstep(.25,.45,abs(fract((p.x+p.y)*1.1+uTime*.06)-.5)*2.);vec2 ln=smoothstep(fw*1.9,fw*.4,e)*step(vec2(.004),R)*(.25+.75*da);em+=(uTm0*ln.x*uCurC.w*.85+uTm1*ln.y*uCurC.w*.28)*(1.-ga*.5)*smoothstep(-.12,.05,hz);
 float cd=length(p-uCur.xy);if(uCur.z>0.){vec2 gg=abs(fract(gw+.5)-.5),fg=fwidth(gw)*1.1+.006;float li=max(smoothstep(fg.x+.012,.004,gg.x),smoothstep(fg.y+.012,.004,gg.y));em+=uCurC.rgb*li*uGrid*smoothstep(6.5,1.,cd)*.26;float ri=smoothstep(.07,.02,abs(cd-uCur.z));em+=uCurC.rgb*(ri*1.5+smoothstep(uCur.z,0.,cd)*uCur.w);c+=uCurC.rgb*ri*.1;}
 c*=mix(1.,.40,smoothstep(.05,-.05,hz)*(1.-smoothstep(-.2,-1.,hz)*.4));
 o0=vec4(sqrt(clamp(c,0.,1.)),0.);o1=vec4(octE(N),clamp(r-uBio.z*(1.-ro)*.35,.08,1.),clamp(ao,0.,.999));o2=em;vec2 a=vC.xy/vC.w,qq=vQ.xy/vQ.w;o3=(a-qq)*.5;}`;
// ---------------------------------------------------------------- grass and flowers: every tuft finds its own place
export const TUFT_VS = COM + GROUND + BIO + `
layout(location=0) in vec3 aP;uniform mat4 uVP,uVPn,uPVP;uniform sampler2D uTile,uNoise;uniform vec2 uFocus;uniform float uTime,uWz,uSide,uCell,uTuft;uniform vec3 uCam;
out vec3 vCo;out vec4 vC,vQ;out float vA;flat out vec3 vNn;
float h1(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
void main(){int S=int(uSide);vec2 ij=vec2(gl_InstanceID%S,gl_InstanceID/S)-floor(uSide*.5)+floor(uFocus/uCell);float a=h1(ij),b=h1(ij+71.3),c=h1(ij+19.7),d=h1(ij+7.1);vec2 w=(ij+vec2(a,b))*uCell,p=w*.5;gl_Position=vec4(2.,2.,2.,1.);vC=vec4(0,0,0,1);vQ=vC;vCo=vec3(0);vA=0.;vNn=vec3(0,0,1);
 if(p.x<1.||p.y<1.||p.x>uGW.x-1.||p.y>uGW.x-1.)return;vec4 T=texture(uTile,p/uGW.x);if(max(T.r,T.g)>.3||T.b>.25||T.a>.5)return;vec3 g=ground(p);float hz=g.x-uWz;if(hz<.42||length(g.yz)>.42)return;
 vec4 n1=texture(uNoise,w*.021),n2=texture(uNoise,w*.11+.3);float dens=smoothstep(.34,.62,n2.x+.10);if(c>dens*uTuft)return;float dist=length(uCam-vec3(w,g.x));float far=1.-smoothstep(uSide*uCell*.36,uSide*uCell*.49,length(w-uFocus));if(far<=0.)return;
 float fl=step(.955,d)*step(.5,n2.y+.12),sz=(.16+.20*b*dens)*mix(.75,1.25,n1.x*1.3)*far*(1.+fl*.35);float an=a*6.28+floor(aP.z)*2.1;vec2 di=vec2(cos(an),sin(an));float t=aP.y;vec3 q=vec3(w,g.x)+vec3(-di.y,di.x,0.)*aP.x*sz*.30*(1.-t*.75)*(fl>0.&&t>.9?3.4:1.);float be=t*t*sz*(.45+.3*b);q.xy+=di*be;q.z+=t*sz*1.35-.02;
 vec2 wi=vec2(.9,.35)*(sin(uTime*1.7+w.x*.55+w.y*.35)*.6+.4*sin(uTime*3.9+w.x*1.9))*.10*t*t*(sz*3.);q.xy+=wi;vec3 qo=q-vec3(vec2(.9,.35)*(cos(uTime*1.7+w.x*.55+w.y*.35)*1.02)*.0017*t*t*(sz*3.),0.);
 float big=n1.x*.6+n1.y*.4;vec3 co=mix(uGrA,uGrB,smoothstep(.32,.68,big));co=mix(co,uGrC,smoothstep(.50,.78,n2.x*.55+n1.z*.45)*.8);co*=mix(.55,1.55,t)*(.8+.4*b);if(fl>0.&&t>.6){vec3 F=c<dens*.33?vec3(.9,.75,.25):c<dens*.66?vec3(.75,.80,.95):vec3(.85,.30,.42);co=mix(F,uTop,.25);}
 vCo=co;vA=mix(.55,1.,t);vNn=normalize(vec3(di*.35-g.yz*.5,1.));gl_Position=uVP*vec4(q,1.);vC=uVPn*vec4(q,1.);vQ=uPVP*vec4(qo,1.);}`;
export const TUFT_FS = COM + `in vec3 vCo;in vec4 vC,vQ;in float vA;flat in vec3 vNn;layout(location=0) out vec4 o0;layout(location=1) out vec4 o1;layout(location=2) out vec3 o2;layout(location=3) out vec2 o3;
void main(){o0=vec4(sqrt(clamp(vCo,0.,1.)),0.);o1=vec4(octE(normalize(vNn)),.88,clamp(vA,0.,.999)+1.);o2=vec3(0);o3=(vC.xy/vC.w-vQ.xy/vQ.w)*.5;}`;
// ---------------------------------------------------------------- water: one plane, traced per pixel
export const WATER_FS = COM + `in vec2 uv;layout(location=0) out vec4 o;layout(location=1) out vec2 oV;
uniform sampler2D uC,uD,uNoise;uniform mat4 uIVP,uVP,uVPn,uPVP;uniform vec3 uCam,uL,uKey,uWA,uWS,uBioL,uFar;uniform float uTime,uWz,uSSR,uRough,uFrame,uSt;uniform vec2 uGW2;uniform vec4 uMaw;
` + SHADOWFN + SKY + `
vec3 wp(vec2 q){vec4 h=uIVP*vec4(vec3(q,texture(uD,q).r)*2.-1.,1.);return h.xyz/h.w;}
float wh(vec2 p,float k){float a=texture(uNoise,p*.050+uTime*vec2(.0085,.0051)).x+texture(uNoise,p*.074-uTime*vec2(.0062,.0094)).y;return a*.5+k*.20*(texture(uNoise,p*.21+uTime*vec2(-.021,.017)).x+texture(uNoise,p*.33+uTime*vec2(.024,.011)).y);}
void main(){vec4 fp=uIVP*vec4(uv*2.-1.,1.,1.);vec3 D=normalize(fp.xyz/fp.w-uCam);if(D.z>-.001)discard;float t=(uWz-uCam.z)/D.z;vec3 W=wp(uv);float d0=texture(uD,uv).r,ts=d0>=1.?1e5:length(W-uCam);if(t<0.||t>ts)discard;vec3 P=uCam+D*t;
 float lod=smoothstep(120.,20.,t),e=.12+t*.004;float h0=wh(P.xy,lod);vec2 g=vec2(wh(P.xy+vec2(e,0.),lod)-h0,wh(P.xy+vec2(0.,e),lod)-h0)/e;float amp=uRough*mix(.20,.62,lod);
 if(uMaw.w>0.){vec2 m=P.xy-uMaw.xy;float r=length(m),k=smoothstep(uMaw.z,0.,r)*uMaw.w;float sp=sin(atan(m.y,m.x)*3.+r*2.6-uTime*5.);g+=k*(m/max(r,.1)*1.5+sp*.7*vec2(-m.y,m.x)/max(r,.1));}
 vec3 N=normalize(vec3(-g*amp,1.));float wd=d0>=1.?9.:uWz-W.z;vec2 off=-g*amp*.050*sat(wd*1.2)*min(1.,26./t);vec2 u2=clamp(uv+off,.001,.999);vec3 W2=wp(u2);if(W2.z>uWz-.02||texture(uD,u2).r>=1.&&d0<1.){u2=uv;W2=W;}float th=d0>=1.?14.:length(W2-P);float vd=d0>=1.?6.:uWz-W2.z;
 vec3 ab=exp(-uWA*(th*.6+vd*.7));vec3 sc=uWS*(uKey*max(uL.z,.1)*.30+uSkZ*.7+uSkH*.35);vec3 c=texture(uC,u2).rgb*ab*.96+sc*(1.-ab);
 float nv=max(dot(-D,N),0.),F=.02+.98*pow(1.-nv,5.);vec3 R=reflect(D,N);R.z=abs(R.z)+.01;R=normalize(R);vec3 rf=min(sky(R,.2),vec3(1.15));

#ifndef LITE
 if(uSSR>.5&&t<150.){float j=ign(gl_FragCoord.xy+5.588238*mod(uFrame,64.)),s=.25;vec3 q=P+N*.05;for(int i=0;i<18;i++){float a=s*(.6+.8*j);q+=R*a;s*=1.21;vec4 v=uVP*vec4(q,1.);if(v.w<.1)break;vec2 x=v.xy/v.w*.5+.5;if(any(lessThan(x,vec2(0.)))||any(greaterThan(x,vec2(1.))))break;float dz=texture(uD,x).r;if(dz>=1.)continue;vec3 H=wp(x);float df=length(q-uCam)-length(H-uCam);if(df>0.&&df<a*2.2+.5&&H.z>uWz-.05){float ed=smoothstep(0.,.08,min(min(x.x,1.-x.x),min(x.y,1.-x.y)));rf=mix(rf,min(texture(uC,x).rgb,vec3(12.)),ed);break;}}}
#endif
 float sh=t<140.?shad1(P+vec3(0.,0.,.05)):1.;c=mix(c,rf,F*.92);float sp=max(dot(R,uL),0.);c+=uKey*sh*min(pow(sp,420.)*1.5+pow(sp,60.)*.10,.65)*mix(.35,1.,lod);c*=mix(1.,mix(.72,1.,sh),.5);
 // surf along the shore
 float fn=texture(uNoise,P.xy*.23+uTime*.012).x*.6+texture(uNoise,P.xy*.71-uTime*.02).y*.4;float ed=sat(1.-wd/.40);float wv=sin(wd*17.+uTime*1.5+fn*7.);float fo=smoothstep(.50,.95,ed+(fn-.5)*.9)+smoothstep(.55,1.,wv)*ed*smoothstep(.40,.62,fn)*.9;fo=sat(fo)*step(0.,wd)*smoothstep(110.,40.,t);if(uMaw.w>0.){float r=length(P.xy-uMaw.xy);fo=max(fo,uMaw.w*smoothstep(uMaw.z,.4,r)*smoothstep(.45,.75,fn+.2*sin(atan(P.y-uMaw.y,P.x-uMaw.x)*3.+r*2.6-uTime*5.)));}
 vec3 fc=(uKey*max(uL.z,0.)*sh*.32+uSkZ*.9+uSkH*.55)*.72;c=mix(c,fc,fo*.80);c+=uBioL*(fo*.9+smoothstep(.62,.80,texture(uNoise,P.xy*.9+uTime*.01).x)*ed*.6+.018*sat(1.-vd*.25));
 if(uSt>0.){float rp=0.;for(int k=0;k<2;k++){vec2 q=P.xy*(1.1+float(k)*.6)+float(k)*7.,i=floor(q);float r=hs(vec3(i,floor(uTime*2.2+hs(vec3(i,3.))))),ph=fract(uTime*2.2+hs(vec3(i,3.)));vec2 f=fract(q)-.5-(vec2(r,fract(r*17.))-.5)*.5;rp+=smoothstep(.06,.0,abs(length(f)-ph*.42))*(1.-ph)*step(.35,r);}c+=(uSkH*.6+uSkZ*.5)*rp*uSt*lod;}
 float fg=1.-exp(-max(t-38.,0.)*.0085);vec3 hz=sky(normalize(vec3(D.xy,.02)),0.);c=mix(c,hz*uFar,fg*fg);
 o=vec4(c,1.);vec4 a=uVPn*vec4(P,1.),q=uPVP*vec4(P,1.);oV=(a.xy/a.w-q.xy/q.w)*.5;}`;
