/*
 * Every surface of the hall. One shader text, cut to size for three levels:
 * Q 0 low, 1 medium, 2 high. Light comes from four places only: the sun with
 * its shadow, the bounced light worked out beforehand (a 3D grid), a picture
 * of the hall for reflections, and a few lamps.
 */
import * as THREE from "three";
import { SUN } from "./hall";

export const TRUCKS = 8, POSTS = 7;
const v4 = (n: number, y: number) => Array.from({ length: n }, () => new THREE.Vector4(0, y, 0, 1));
/** Shared by all materials. */
export const U: Record<string, THREE.IUniform> = {
  tG: { value: null }, tF: { value: null }, tCau: { value: null }, tRip: { value: null }, tMir: { value: null }, tEnv: { value: null },
  tRA: { value: null }, tRN: { value: null }, tNo: { value: null }, tSS: { value: null }, tSD: { value: null },
  uSM: { value: new THREE.Matrix4() }, uDM: { value: new THREE.Matrix4() }, uMirM: { value: new THREE.Matrix4() },
  uMir: { value: 0 }, uMy: { value: 0.03 }, uWY: { value: -0.3 }, uT: { value: 0 }, uSun: { value: SUN }, uEnvMean: { value: 1 }, uEnvOn: { value: 0 }, uProbe: { value: 1 },
  uCar: { value: v4(TRUCKS, 999) }, uPost: { value: Array.from({ length: POSTS }, () => new THREE.Vector2(999, 999)) },
  uMe: { value: new THREE.Vector4(0, 0, 0, 0) }, uGlint: { value: 0 },
  // What differs from place to place.
  uDock: { value: new THREE.Vector4(7, 19, -10, 20) }, uSlope: { value: 1 }, uOpen: { value: 0 }, uGround: { value: 0 }, uStorm: { value: 0 }, uRoll: { value: 0 }, uMuds: { value: [0, 1, 2].map(() => new THREE.Vector3(999, 999, 1)) },
  uSunC: { value: new THREE.Vector3(11, 9.1, 6.7) }, uB0: { value: new THREE.Vector3(-30, -0.4, -48) }, uB1: { value: new THREE.Vector3(30, 19, 48) },
};
export const HEAD = /*glsl*/ `
uniform vec3 uSunC;
#define SUNC uSunC
/* light is squeezed into 0..1 before it is stored, so edges against bright windows stay smooth */
vec4 enc(vec3 c){ c=max(c,0.); return vec4(sqrt(c/(1.+max(c.r,max(c.g,c.b)))),1.); }
vec3 dec(vec3 e){ e*=e; return e/max(.012,1.-max(e.r,max(e.g,e.b))); }
float lum(vec3 c){ return dot(c,vec3(.3,.59,.11)); }
float grain(vec2 p){ return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715)))); }
`;
export const LIGHT = /*glsl*/ `
uniform highp sampler3D tG; uniform sampler2D tF,tCau,tRip,tMir,tRA,tRN; uniform samplerCube tEnv; uniform highp sampler2DShadow tSS,tSD;
uniform mat4 uSM,uDM,uMirM; uniform float uMir,uMy,uWY,uT,uEnvMean,uEnvOn,uProbe; uniform vec3 uSun; uniform vec4 uCar[${TRUCKS}],uMe; uniform vec2 uPost[${POSTS}]; uniform vec4 uDock; uniform float uSlope,uOpen,uGround,uStorm; uniform vec3 uB0,uB1,uMuds[3];
/* the floor climbs away from the dock in the hall, and is flat everywhere else */
float flo(float x){ return .03+uSlope*.92*clamp((7.-x)/27.,0.,1.); }
const vec3 G0=vec3(-31.5,-.9,-50.), GD=vec3(52.,20.,82.);
vec3 cube1(vec3 g,float s){ g.z=clamp(g.z,.5,GD.z-.5)+s*GD.z; vec3 c=texture(tG,vec3(clamp(g.xy,vec2(.5),GD.xy-.5)/GD.xy,g.z/(GD.z*6.))).rgb; return c*c*uProbe; }
/* bounced light arriving at a point, from the side it faces */
vec3 ambient(vec3 p,vec3 n){ vec3 g=(p+n*.7-G0)/1.235+.5; vec3 w=n*n; return w.x*cube1(g,n.x>0.?0.:1.)+w.y*cube1(g,n.y>0.?2.:3.)+w.z*cube1(g,n.z>0.?4.:5.); }
/* the sun: the hall's shadow is drawn once, trucks and crane every picture */
float sunAt(vec3 p,vec3 n,vec2 px){
  vec3 s=(uSM*vec4(p+n*.05,1.)).xyz, d=(uDM*vec4(p+n*.085,1.)).xyz-vec3(0.,0.,.0004); float v=0.;
  #if Q==0
    v=texture(tSS,s)*texture(tSD,d);
  #else
    const int N=Q>1?7:4; float a=grain(px)*6.283; float r=Q>1?.00062:.0008; float w=0.; float q=0.;
    for(int i=0;i<N;i++){ float k=sqrt((float(i)+.5)/float(N)); vec2 o=vec2(cos(a),sin(a))*k; v+=texture(tSS,s+vec3(o*r,0.)); q+=texture(tSD,d+vec3(o*.0009,0.)); a+=2.39996; }
    v=v/float(N)*q/float(N);
  #endif
  return v; }
vec3 envS(vec3 p,vec3 d,float lod){ vec3 a=(uB1-p)/d,b=(uB0-p)/d,m=max(a,b); vec3 r=p+d*max(.1,min(min(m.x,m.y),m.z))-vec3(-2.,3.2,8.); return dec(textureLod(tEnv,r,lod).rgb); }
/* soft dark contact under trucks and round the feet of columns */
float under(vec3 p){ float o=1.; for(int i=0;i<${TRUCKS};i++){ vec2 d=p.xz-uCar[i].xy; if(dot(d,d)>16.) continue; vec2 l=vec2(d.x*uCar[i].w-d.y*uCar[i].z,d.x*uCar[i].z+d.y*uCar[i].w); vec2 q=abs(l)-vec2(.62,2.05); float s=length(max(q,0.))+min(max(q.x,q.y),0.); float b=1.-smoothstep(-.35,.95,s); vec2 w=abs(vec2(abs(l.x)-.80,abs(l.y-.03)-1.45)); float wh=1.-smoothstep(.0,.30,length(max(w-vec2(.14,.13),0.))); o*=1.-max(b*.88,wh*.94); }
  for(int i=0;i<${POSTS};i++){ vec2 q=abs(p.xz-uPost[i])-.73; float s=length(max(q,0.)); o*=1.-.62*exp(-s*2.2); } return o; }
#define DOCK uDock
float dockD(vec2 p){ vec2 c=vec2((DOCK.x+DOCK.y)*.5,(DOCK.z+DOCK.w)*.5),h=vec2(DOCK.y-DOCK.x,DOCK.w-DOCK.z)*.5; vec2 q=abs(p-c)-h; return length(max(q,0.))+min(max(q.x,q.y),0.); }
/* is there water over this spot, if it is lower than the water? */
bool wetHere(vec3 p){ return p.y<uWY&&(uSlope>.5?abs(p.x)<30.2:dockD(p.xz)<.2); }
float cau(vec2 q){ float a=texture2D(tCau,q/3.1+vec2(.013,.021)*uT).r,b=texture2D(tCau,q.yx/4.3-vec2(.017,.011)*uT).r; float v=min(a,b); return v*v*7.5; }
`;
const SURF = /*glsl*/ `
varying vec3 vW,vP,vNo,vL,vH; varying float vV;
#ifdef MOVES
varying mat3 vR;
#endif
#if Q>1
vec3 triW(vec3 n){ vec3 w=pow(abs(n),vec3(7.)); return w/(w.x+w.y+w.z); }
vec4 tri(sampler2D t,vec3 p,vec3 w,float s){ return texture2D(t,p.zy/s)*w.x+texture2D(t,p.xz/s)*w.y+texture2D(t,p.xy/s)*w.z; }
vec4 triN(sampler2D t,vec3 p,vec3 w,float s){ vec3 a=texture2D(t,p.zy/s).rgb,b=texture2D(t,p.xz/s).rgb,c=texture2D(t,p.xy/s).rgb; vec2 A=a.xy*2.-1.,B=b.xy*2.-1.,C=c.xy*2.-1.; return vec4(vec3(0.,A.y,A.x)*w.x+vec3(B.x,0.,-B.y)*w.y+vec3(C.x,C.y,0.)*w.z,a.z*w.x+b.z*w.y+c.z*w.z); }
#else
/* phones: only from the side that the surface faces most */
vec3 triW(vec3 n){ vec3 a=abs(n); return a.y>max(a.x,a.z)?vec3(0.,1.,0.):a.x>a.z?vec3(1.,0.,0.):vec3(0.,0.,1.); }
vec2 side(vec3 p,vec3 w){ return w.y>.5?p.xz:w.x>.5?p.zy:p.xy; }
vec4 tri(sampler2D t,vec3 p,vec3 w,float s){ return texture2D(t,side(p,w)/s); }
vec4 triN(sampler2D t,vec3 p,vec3 w,float s){ vec3 a=texture2D(t,side(p,w)/s).rgb; vec2 A=a.xy*2.-1.; return vec4(w.y>.5?vec3(A.x,0.,-A.y):w.x>.5?vec3(0.,A.y,A.x):vec3(A,0.),a.z); }
#endif
`;
const PAINT = /*glsl*/ `
  vec3 dd=vH-abs(vL); float e1=min(dd.x,min(dd.y,dd.z)),e3=max(dd.x,max(dd.y,dd.z)),ed=dd.x+dd.y+dd.z-e1-e3; ed=mix(9.,ed,step(vH.x,8.));
  float edge=1.-smoothstep(0.,.055,ed+(fA.b-.5)*.07), low=1.-smoothstep(.0,1.6,vW.y);
  float amt=clamp(cover*(.45+1.1*fB.r)+(vV-.5)*.10+low*.16+edge*.55,0.,1.), f=fA.r*.62+fA.b*.38;
  float ru=smoothstep(1.-amt-.025,1.-amt+.025,f*.92+.04), halo=smoothstep(1.-amt-.16,1.-amt,f*.92+.04);
  vec3 ra=tri(tRA,P,w,2.).rgb; vec4 rb=triN(tRN,P,w,2.);
  vec3 pa=paint*(.80+.36*fB.g)*(.92+.16*fA.b); float str=smoothstep(.70,1.,texture2D(tF,vec2(P.x+P.z,P.y)/3.3).g)*(1.-abs(on.y)); pa=mix(pa,pa*vec3(.62,.44,.32)+vec3(.030,.012,.004),clamp(str*(.35+cover)+halo*.45,0.,.85));
  float mud=uMud*(1.-smoothstep(.25,1.15,vP.y+(fA.r-.5)*.75)); pa=mix(pa,vec3(.105,.080,.055)*(.8+.5*fA.b),mud*.85); ra=mix(ra,vec3(.085,.062,.042),mud*.6);
  alb=mix(pa,ra,ru); gR=mix(.42+.22*fA.b+.16*fB.r,rb.w,ru); bmp=mix(rb.xyz*.10,rb.xyz*.9,ru);
  #if Q>0
  { vec3 px=dFdx(vP),py=dFdy(vP); float hx=dFdx(ru),hy=dFdy(ru); vec3 r1=cross(py,on),r2=cross(on,px); float det=dot(px,r1); vec3 gr=sign(det)*(hx*r1+hy*r2)/max(abs(det),1e-9); bmp+=clamp(gr*.0011,-.6,.6); }
  #endif
`;
const RUST = /*glsl*/ `
  vec4 rb=triN(tRN,P,w,2.); alb=tri(tRA,P,w,2.).rgb; bmp=rb.xyz; gR=rb.w;
  vec3 dd=vH-abs(vL); float e1=min(dd.x,min(dd.y,dd.z)),e3=max(dd.x,max(dd.y,dd.z)),ed=dd.x+dd.y+dd.z-e1-e3; ed=mix(9.,ed,step(vH.x,8.)); float edge=1.-smoothstep(0.,.03,ed+(fA.b-.5)*.05);
  alb*=.50+.62*fB.r; alb=mix(alb,vec3(lum(alb))*vec3(1.25,.92,.72),.30); float ds=texture2D(tF,vec2(P.x+P.z,P.y)/4.1+.6).g; alb*=1.-.55*smoothstep(.55,1.,ds)*(1.-abs(on.y));
  float scale=smoothstep(.60,.72,fA.r*.6+fB.b*.4); alb=mix(alb,vec3(.055,.056,.060)*(.8+.5*fA.b),scale*.8); gR=mix(gR,.52+.2*fA.b,scale); gM=scale*.35; alb=mix(alb,vec3(.24,.22,.20),edge*.45); gR=mix(gR,.38,edge*.6); gM=mix(gM,.8,edge*.5);
`;
const STEEL = /*glsl*/ `alb=vec3(.30,.29,.275)*(.75+.5*fA.b); gR=.26+.30*fA.r+.12*fB.g; gM=.95; float sp=smoothstep(.72,.8,fA.r); alb=mix(alb,tri(tRA,P,w,2.).rgb,sp); gR=mix(gR,.85,sp); gM*=1.-sp;`;
const STONE = /*glsl*/ `
  vec4 bn=triN(tN,P,w,uTile); alb=tri(tA,P,w,uTile).rgb; bmp=bn.xyz; gR=bn.w;
  float gnd=vW.y-flo(vW.x); alb*=.72+.52*fB.r; float dmp=(1.-smoothstep(.05,1.1+1.3*fB.b,gnd+(fA.r-.5)*.7)); alb*=mix(vec3(1.),vec3(.46,.45,.40),dmp*.85); gR=mix(gR,.46,dmp*.7);
  float gst=smoothstep(.62,.98,texture2D(tF,vec2(P.x+P.z,P.y)/5.7+.3).g)*(1.-abs(on.y)); alb*=1.-.55*gst; alb=mix(alb,alb*vec3(.62,.78,.42),smoothstep(.55,.9,fB.g)*dmp*.7);
`;
const FLOOR = /*glsl*/ `
  vec2 q=vW.xz; alb=texture2D(tA,q/6.).rgb; vec3 bn=texture2D(tN,q/6.).rgb; bmp=vec3(bn.x*2.-1.,0.,1.-bn.y*2.)*.9; gR=bn.z;
  float n1=texture2D(tF,q/27.+.11).r,n2=texture2D(tF,q.yx/9.7+.4).r,n3=texture2D(tF,q/2.9).r,n4=texture2D(tF,q/41.+.63).r; float dk=dockD(q);
  float hol=n1*.40+n4*.38+n2*.17+n3*.05+.16*exp(-max(dk,0.)*.35)+.07*exp(-abs(q.x+5.45)*1.2);
  gPud=smoothstep(.625,.668,hol-(fA.b-.5)*.02); gWet=max(smoothstep(.40,.63,hol+(n3-.5)*.03),smoothstep(.16,.02,vW.y-uWY)*uSlope);
  if(uGround>.5&&uGround<1.5){ /* the yard: trodden earth, gravel, and mud where it is deep */
    float gr=lum(alb)*3.4; alb=mix(vec3(.17,.118,.075),vec3(.36,.275,.19),n2*.6+n3*.3)*(.55+.5*gr); alb=mix(alb,vec3(.30,.28,.25)*gr,smoothstep(.60,.86,n1*.5+fA.b*.5)*.7); gR=.93; float mu=0.; for(int i=0;i<3;i++){ float d=length(q-uMuds[i].xy)+(n3-.5)*2.2; mu=max(mu,smoothstep(uMuds[i].z+.5,uMuds[i].z-.9,d)); } gPud=max(gPud*.5,mu*smoothstep(.42,.60,n3*.6+n2*.4)); gWet=max(gWet*.45,mu); alb=mix(alb,vec3(.085,.055,.034)*(.7+.6*fA.b),mu); bmp*=1.+mu*1.4; }
  if(uGround>1.5){ /* the deck: painted steel plates, welded, worn down to rust */
    vec2 pl=vec2(q.x/2.4,(q.y+3.*step(1.,mod(q.x/2.4,2.)))/6.); vec2 e=abs(fract(pl)-.5); float seam=max(smoothstep(.488,.497,e.x),smoothstep(.4945,.4985,e.y)); float ru=smoothstep(.60,.66,n3*.45+fA.r*.35+n1*.2+seam*.14); vec3 ra=texture2D(tRA,q/2.).rgb; alb=mix(vec3(.105,.150,.130)*(.75+.5*n2)*(.9+.2*fA.b),ra,ru); alb*=1.-seam*.45; vec3 rn=texture2D(tRN,q/2.).rgb; bmp=mix(bmp*.12,vec3(rn.x*2.-1.,0.,1.-rn.y*2.)*.8,ru)+vec3(sign(fract(pl.x)-.5)*smoothstep(.480,.49,e.x)*.35,0.,0.); gR=mix(.46,rn.z,ru); gWet=max(gWet,uStorm*.85); gPud=max(gPud*.8,smoothstep(.60,.66,hol)*uStorm); }
  alb*=.70+.60*n2; float dirt=smoothstep(.45,.95,n2*.6+n3*.4); alb=mix(alb,vec3(.115,.088,.060),dirt*.42);
  float rst=(exp(-abs(q.x+6.2)*2.4)+exp(-abs(q.x+4.7)*2.4))*uSlope; alb=mix(alb,alb*vec3(.95,.60,.36),clamp(rst,0.,1.)*.75);
  /* worn safety stripes round the dock */
  float ln=step(uGround,.5)*smoothstep(.55,.60,dk)*(1.-smoothstep(1.15,1.2,dk)), st=step(.5,fract((q.x+q.y)*.9)), keep=smoothstep(.30,.52,n3*.55+fA.b*.45); alb=mix(alb,mix(vec3(.040,.037,.034),vec3(.40,.25,.045),st),ln*keep*.9);
  #if Q>0
  float tm=0.; for(int i=0;i<4;i++){ float fi=float(i); vec2 c=vec2(-26.+fi*13.,-6.+fi*9.); float R=17.+fi*4.; float d=length(q-c)-R; tm+=(exp(-pow(d/.13,2.))+exp(-pow((d-1.6)/.13,2.)))*smoothstep(.35,.7,n2); } alb*=1.-clamp(tm,0.,1.)*.5;
  #endif
  alb*=mix(vec3(1.),vec3(.50,.48,.45),gWet); gR=mix(gR,.30,gWet*.85); gR=mix(gR,.045,gPud); alb=mix(alb,alb*.62,gPud); bmp*=1.-.55*gWet;
  vec2 rp=(texture2D(tRip,q/3.+vec2(.02,.013)*uT).rg-.5)+(texture2D(tRip,q.yx/5.-vec2(.011,.02)*uT).rg-.5); bmp=mix(bmp,vec3(rp.x,0.,rp.y)*.055,gPud);
`;
const MANY = /*glsl*/ `
  int k=int(vK+.5); float glow=0.; float gold=uGlint*step(1.5,vBrake)*step(vBrake,2.1);
  if(k<2){ vec3 paint=k==0?vCol:vC.rgb; float cover=vC.a; ${PAINT} }
  else if(k==2){ ${RUST} }
  else if(k==3){ ${STEEL} }
  else if(k==4){ alb=vC.rgb*(.8+.4*fB.r); gR=.86; }
  else if(k==5){ alb=vC.rgb; gR=.12; }
  else if(k==8){ alb=texture2D(tNo,vec2((mod(floor(vSeed+.5),4.)+vL.x)/4.,1.-(floor((vSeed+.5)/4.)+1.-vL.y)/2.)).rgb*(.72+.4*fA.b); gR=.7; }
  else { glow=k==6?4.:1.; alb=k==6?vC.rgb:vec3(vBrake,.010,.006); }
`;
export type Kind = "floor" | "stone" | "paint" | "rust" | "steel" | "many";
export interface Look { kind: Kind; a?: THREE.Texture; n?: THREE.Texture; tile?: number; paint?: string; cover?: number; dust?: number; mud?: number; moves?: boolean; side?: THREE.Side; scrap?: boolean; bump?: number }
const all: THREE.ShaderMaterial[] = [];
let quality = 2;
/** The game was closed: its materials are gone. */
export const forget = () => void all.splice(0);
/** Changes how much work every material does. */
export function setShading(q: number) { quality = q; for (const m of all) { m.defines.Q = q; m.needsUpdate = true; } }
export function material(p: THREE.ShaderMaterialParameters & { uniforms: Record<string, THREE.IUniform> }) { const m = new THREE.ShaderMaterial(p); m.defines = { ...m.defines, Q: quality }; all.push(m); return m; }
export function surf(o: Look): THREE.ShaderMaterial {
  const many = o.kind === "many", floor = o.kind === "floor", moves = many || !!o.moves;
  const defines: Record<string, number> = {}; if (moves) defines.MOVES = 1;
  return material({
    side: o.side ?? THREE.FrontSide, defines,
    uniforms: { ...U, tA: { value: o.a ?? null }, tN: { value: o.n ?? null }, uTile: { value: o.tile ?? 2 }, uPaint: { value: new THREE.Color(o.paint ?? "#fff") }, uCover: { value: o.cover ?? 0.3 }, uDust: { value: o.dust ?? 0.35 }, uMud: { value: o.mud ?? 0 } },
    vertexShader: /*glsl*/ `attribute vec3 aL,aH; attribute float aV; varying vec3 vW,vP,vNo,vL,vH; varying float vV;
      #ifdef MOVES
      varying mat3 vR;
      #endif
      ${many ? "attribute vec4 aC; attribute float aK; attribute vec4 iCol; varying vec4 vC; varying vec3 vCol; varying float vK,vSeed,vBrake; attribute float iBrake;" : ""}
      void main(){ mat4 m=modelMatrix;
      #ifdef USE_INSTANCING
        m=m*instanceMatrix;
      #endif
      vec4 p=m*vec4(position,1.); vW=p.xyz; vP=position; vNo=normal; vL=aL; vH=aH; vV=aV;
      #ifdef MOVES
        vR=mat3(m);
      #endif
      ${many ? "vC=aC; vK=aK; vCol=iCol.rgb; vSeed=iCol.a; vBrake=iBrake; vV=aV+iCol.a*.0;" : ""}
      gl_Position=projectionMatrix*viewMatrix*p; }`,
    fragmentShader: HEAD + LIGHT + /*glsl*/ `uniform sampler2D tA,tN,tNo; uniform vec3 uPaint; uniform float uTile,uCover,uDust,uMud,uGlint;
      ${many ? "varying vec4 vC; varying vec3 vCol; varying float vK,vSeed,vBrake;" : ""}` + SURF + /*glsl*/ `
      void main(){
        if(uMir>.5&&(${floor ? "true" : "vW.y<uMy-.02"})) discard;
        ${floor || many ? "" : /*glsl*/ `/* what stands between you and your truck is seen through */
        if(uMe.w>.5){ vec3 a=vW-cameraPosition,b=uMe.xyz-cameraPosition; float t=dot(a,b)/dot(b,b); if(t<.92&&t>-.1){ float s=length(a-b*t); if(grain(gl_FragCoord.xy)>smoothstep(.75,1.9,s)*.86+.14) discard; } }`}
        vec3 on=normalize(vNo); if(!gl_FrontFacing) on=-on; vec3 w=triW(on); vec3 P=vP+${floor || o.kind === "stone" ? "vec3(0.)" : `(vV+${many ? "vSeed*.37" : "0."})*vec3(7.3,3.1,5.7)`};
        vec3 alb=vec3(.5),bmp=vec3(0.); float gR=.8,gM=0.,gPud=0.,gWet=0.;
        vec3 fA=${floor ? "texture2D(tF,(vW.xz+3.3)/3.).rgb" : "tri(tF,P+3.3,w,3.).rgb"}, fB=${floor ? "vec3(.5)" : "tri(tF,P.zxy+7.7,w.zxy,11.).rgb"};
        ${{ floor: FLOOR, stone: STONE, paint: `vec3 paint=uPaint; float cover=uCover; ${PAINT}`, rust: RUST, steel: STEEL, many: MANY }[o.kind]}
        ${floor ? "" : "float du=smoothstep(.35,.95,on.y)*(.35+.65*fA.b)*uDust; alb=mix(alb,vec3(.20,.17,.135),du); gR=mix(gR,.93,du); gM*=1.-du;"}
        #if Q==0
          bmp*=0.;
        #endif
        vec3 lo=normalize(on+bmp*${(o.bump ?? 1).toFixed(2)}), N=lo, Ng=on;
        #ifdef MOVES
          N=normalize(vR*lo); Ng=normalize(vR*on);
        #endif
        vec3 V=normalize(cameraPosition-vW); gR=clamp(gR,.05,1.); float NV=max(dot(N,V),.02);
        vec3 F0=mix(vec3(.04),alb,gM), dif=alb*(1.-gM)*.3183;
        /* the sun */
        float NL=max(dot(N,uSun),0.)*smoothstep(-.05,.12,dot(Ng,uSun)); float sh=NL>0.?sunAt(vW,Ng,gl_FragCoord.xy):0.; vec3 dir=SUNC*NL*sh;
        vec3 H=normalize(uSun+V); float nh=max(dot(N,H),0.),vh=max(dot(V,H),0.),a=max(gR*gR,.012),a2=a*a,dn=nh*nh*(a2-1.)+1.; vec3 spc=(F0+(1.-F0)*pow(1.-vh,5.))*a2*.3183/(dn*dn)*.5/max(mix(2.*NL*NV,NL+NV,a),.02);
        /* bounced light, darker where things are close */
        float occ=${floor ? "under(vW)" : many ? "mix(1.,.28+.72*smoothstep(.15,1.0,vP.y),step(.5,uMud)*(.35+.65*max(0.,-N.y*.5+.5)))" : "1."};
        vec3 am=ambient(vW,N)*occ;${many ? " am=am*1.25+vec3(.16,.17,.18)*occ;" : ""}
        vec3 dl=dif*dir, il=dif*am, sl=spc*min(dir,vec3(9.));
        /* reflections of the hall */
        vec3 rd=reflect(-V,N);
        #if Q>0
          float so=clamp(lum(ambient(vW,rd))/uEnvMean,0.,1.6)*occ;
        #else
          float so=clamp(lum(am)/uEnvMean,0.,1.2);
        #endif
        vec4 r0=gR*vec4(-1.,-.0275,-.572,.022)+vec4(1.,.0425,1.04,-.04); float a4=min(r0.x*r0.x,exp2(-9.28*NV))*r0.x+r0.y; vec2 ab=vec2(-1.04,1.04)*a4+r0.zw;
        vec3 rf=envS(vW,rd,gR*6.5)*so*uEnvOn;
        #if Q>1
          { vec3 L[4]=vec3[4](vec3(-13.,13.6,-30.),vec3(13.,13.6,-30.),vec3(13.,13.6,18.),vec3(-22.2,2.5,-3.9)); vec3 C[4]=vec3[4](vec3(90.,72.,47.),vec3(90.,72.,47.),vec3(40.,32.,21.),vec3(7.,.35,.14)); for(int i=0;i<4;i++){ vec3 l=L[i]-vW; float d2=dot(l,l); il+=dif*C[i]*max(dot(N,l),0.)/(d2*sqrt(d2)+.05)*smoothstep(400.,100.,d2); } }
        #endif
        ${floor ? /*glsl*/ `/* wet floor: a mirror where the puddles are, a blurred one where it is only damp */
          vec3 up=vec3(0.,1.,0.),rr=reflect(-V,up); float F=.02+.98*pow(1.-max(V.y,0.),5.); vec3 mc,bl=vec3(0.);
          #if Q>1
            vec4 mp=uMirM*vec4(vW+rr*9.,1.); vec2 uv=mp.xy/mp.w,off=N.xz*(.10+.5*gPud); mc=dec(texture2D(tMir,clamp(uv+off,.002,.998)).rgb); float j=(fA.b-.5)*.02; for(int i=-2;i<=2;i++){ float fi=float(i); bl+=dec(texture2D(tMir,clamp(uv+off+vec2(fi*.003,fi*.022+j),.002,.998)).rgb); } bl/=5.;
          #else
            mc=envS(vW,normalize(rr+vec3(N.x,0.,N.z)*.6),.5)*min(1.,occ*1.4); bl=envS(vW,rr,3.2)*min(1.,occ*1.4);
          #endif
          rf*=1.-max(gPud,gWet*.7);` : ""}
        vec3 col=dl+il+sl+rf*(F0*ab.x+ab.y);
        ${many ? "if(glow>0.) col=alb*glow; if(gold>0.) col=mix(col,vec3(1.,.60,.14)*(lum(col)*2.6+.22+.5*pow(1.-NV,2.)),gold*.85);" : ""}
        /* under water: ripples focus the sun, light fades with depth and turns green */
        if(wetHere(vW)){ vec3 r=refract(-uSun,vec3(0.,1.,0.),.75); float c=1.;
          #if Q>0
            c=cau(vW.xz-r.xz/r.y*(vW.y-uWY));
          #endif
          float deep=uWY-vW.y; col=dl*mix(1.,c,smoothstep(.02,.3,deep))+il*(.55+.45*mix(1.,min(c,2.),.35)); float path=deep*(1.+1./max(.25,V.y)); col*=exp(-path*vec3(.42,.21,.26)); col+=vec3(.020,.026,.018)*(1.-exp(-path*.5))*lum(ambient(vec3(vW.x,uWY+.5,vW.z),vec3(0.,1.,0.))); }
        #if Q>0
        else if(uSlope>.5){ float d2=dockD(vW.xz); if(d2<7.&&vW.y<6.){ float u2=exp(-max(d2,0.)*.42)*exp(-max(vW.y-1.2,0.)*.30)*(1.-.8*max(N.y,0.)); col+=alb*vec3(1.,.93,.78)*cau(vec2(vW.x+vW.z*.7,vW.y*1.25+vW.z*.35)*.72)*u2*1.15*(1.-gM); } }
        #endif
        ${floor ? "if(!wetHere(vW)) col=mix(col,mix(bl,mc,gPud),clamp((gPud*F+(1.-gPud)*gWet*F*.42)*uEnvOn,0.,1.));" : ""}
        gl_FragColor=enc(col); }`,
  });
}
/** Leaves glow when the sun is behind them. */
export const leaves = (map: THREE.Texture) => material({
  side: THREE.DoubleSide, uniforms: { ...U, map: { value: map } },
  vertexShader: `varying vec3 vW,vN,vT; varying vec2 vUv; void main(){ vec4 p=instanceMatrix*vec4(position,1.); vW=p.xyz; vN=mat3(instanceMatrix)*normal; vT=instanceColor; vUv=uv; gl_Position=projectionMatrix*viewMatrix*p; }`,
  fragmentShader: HEAD + LIGHT + `uniform sampler2D map; varying vec3 vW,vN,vT; varying vec2 vUv; void main(){ if(uMir>.5&&vW.y<uMy-.02) discard; vec4 t=texture2D(map,vUv); if(t.a<.5) discard; vec3 alb=t.rgb*vT; vec3 N=normalize(vN); vec3 V=normalize(cameraPosition-vW); if(dot(N,V)<0.) N=-N;
    float sh=sunAt(vW,N,gl_FragCoord.xy); vec3 col=alb*.3183*(SUNC*max(dot(N,uSun),0.)*sh+ambient(vW,N)+ambient(vW,-N)*.45);
    float bk=max(dot(-N,uSun),0.),fw=pow(max(dot(-V,uSun),0.),3.); col+=vec3(.62,.80,.12)*(.35+.65*alb.g/.25)*SUNC*sh*(bk*.17+fw*.16); gl_FragColor=enc(col); }`,
});
export const water = () => material({
  transparent: true, depthWrite: false, uniforms: U,
  vertexShader: "varying vec3 vW; void main(){ vW=(modelMatrix*vec4(position,1.)).xyz; gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.); }",
  fragmentShader: HEAD + LIGHT + /*glsl*/ `varying vec3 vW; void main(){ vec3 V=normalize(cameraPosition-vW); vec2 q=vW.xz; float dk=dockD(q); float bed=dk<0.?-2.4:flo(q.x); float deep=vW.y-bed; if(deep<0.) discard;
    vec2 r=(texture2D(tRip,q/3.6+vec2(.021,.013)*uT).rg-.5)+(texture2D(tRip,q.yx/6.1-vec2(.012,.019)*uT).rg-.5)+(texture2D(tRip,q/13.+vec2(.004,.006)*uT).rg-.5)*.8;
    /* rings of ripples round trucks that stand in it */
    #if Q>0
    for(int i=0;i<${TRUCKS};i++){ vec2 d=q-uCar[i].xy; float l=length(d); if(l<6.) r+=d/max(l,.2)*sin(l*7.-uT*9.)*.32*exp(-max(l-1.4,0.)*.9); }
    #endif
    r*=smoothstep(0.,.25,deep)*.6+.4; vec3 n=normalize(vec3(r.x*.22,1.,r.y*.22)); float F=.02+.98*pow(1.-max(dot(n,V),0.),5.);
    vec3 rr=reflect(-V,vec3(0.,1.,0.)); vec3 mc;
    #if Q>1
      vec4 m=uMirM*vec4(vW+rr*9.,1.); mc=dec(texture2D(tMir,clamp(m.xy/m.w+n.xz*vec2(.35,.8),.002,.998)).rgb);
    #else
      vec3 r2=reflect(-V,normalize(vec3(n.x*1.5,n.y,n.z*1.5))); r2.y=abs(r2.y)+.01; mc=envS(vW,r2,.8);
    #endif
    vec3 am=ambient(vW+vec3(0.,.5,0.),vec3(0.,1.,0.))/3.14; float f2=texture2D(tF,q/2.1).b; float scum=smoothstep(.62,.74,texture2D(tF,q/7.).r*.6+f2*.4)*.35*smoothstep(-2.2,-.1,dk)*step(dk,0.);
    float foam=smoothstep(.10,.0,deep-.05*f2)*smoothstep(.25,.6,f2)*.65; float a=clamp(F+scum+foam,0.,1.); vec3 col=mix(mc,vec3(.10,.095,.07)*am,scum/max(a,.01)); col=mix(col,vec3(.55,.52,.46)*am,foam/max(a,.01)); gl_FragColor=vec4(enc(col).rgb,a); }`,
});

/** The sky outside. In the open it has clouds, and it darkens with the storm. */
export const SKY_IN = "uniform sampler2D tF; uniform vec3 uSun; uniform float uOpen,uStorm,uRoll,uT;\n";
export const SKY = /*glsl*/ `vec3 skyC(vec3 d){ float s=max(dot(d,uSun),0.); float g=pow(s,6.)*2.6+pow(s,40.)*5.; float cr=cos(uRoll),sr=sin(uRoll); d.xy=vec2(cr*d.x+sr*d.y,cr*d.y-sr*d.x); float h=max(d.y,0.),k=pow(1.-h,3.); vec3 c=vec3(.72+.75*k+g,.92+.62*k+g*.8,1.22+.40*k+g*.56);
  if(uOpen>.5){ c=vec3(.34+.95*k+g*.8,.62+.78*k+g*.65,1.16+.50*k+g*.45); vec2 q=d.xz/(h+.16)*.16+vec2(uT*.0022,0.); float n=texture2D(tF,q).r*.58+texture2D(tF,q*2.9+.3).r*.28+texture2D(tF,q*8.1).b*.14; float cl=smoothstep(.50-.24*uStorm,.80-.18*uStorm,n)*smoothstep(.0,.16,h); c=mix(c,vec3(2.05,1.9,1.72)*(.62+.55*n)+g*.35,cl*.9); c=mix(c,vec3(.52,.56,.62)*(.55+.9*n),uStorm*.86); return mix(c,vec3(1.25,1.16,1.02)*(1.-.62*uStorm),smoothstep(.07,-.02,d.y)); }
  return mix(c,vec3(.95,.85,.70),smoothstep(.02,-.08,d.y)); }`;
/** The sea round the ship. */
export const sea = () => material({
  uniforms: U,
  vertexShader: "uniform float uT; varying vec3 vW; void main(){ vec3 p=position; float f=exp(-length(p.xz)*.012); p.y+=(sin(p.x*.11+uT*.9)*.5+sin(p.z*.083-uT*.7+p.x*.05)*.6)*f; vec4 w=modelMatrix*vec4(p,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }",
  fragmentShader: HEAD + LIGHT + "uniform float uRoll;\n" + SKY + /*glsl*/ `
    varying vec3 vW; void main(){ vec3 V=normalize(cameraPosition-vW); float dist=length(cameraPosition-vW); vec2 q=vW.xz; vec2 r=(texture2D(tRip,q/9.+vec2(.011,.016)*uT).rg-.5)*1.2+(texture2D(tRip,q.yx/23.-vec2(.009,.006)*uT).rg-.5)*1.5+(texture2D(tRip,q/61.+vec2(.003,.004)*uT).rg-.5)*1.6; r*=1./(1.+dist*.006)*(1.+uStorm*.8); vec3 n=normalize(vec3(r.x*.42,1.,r.y*.42)); float F=.02+.98*pow(1.-max(dot(n,V),0.),5.);
    vec3 d=reflect(-V,n); d.y=abs(d.y); vec3 deep=vec3(.020,.062,.070)*(1.-.4*uStorm); vec3 col=mix(deep*3.,skyC(d)*.85,F); float sp=pow(max(dot(d,uSun),0.),260.); col+=SUNC*sp*2.5*(1.-uStorm); float cap=smoothstep(.62-.10*uStorm,.80,texture2D(tF,q/31.+uT*.004).r*.6+texture2D(tF,q/7.3).b*.4); col=mix(col,vec3(1.1,1.12,1.1)*(1.-.5*uStorm),cap*.5); vec3 hz=vec3(1.25,1.16,1.02)*(1.-.62*uStorm); col=mix(col,hz,smoothstep(60.,300.,dist)); gl_FragColor=enc(col); }`,
});
