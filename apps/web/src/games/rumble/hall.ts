// The Rust Rumble hall as triangles, grouped by material. Built when the game opens; the same shapes were used to work out the bounced light.
import * as THREE from "three";
export type Kind = "floor"|"wall"|"brick"|"green"|"yellow"|"red"|"blue"|"rust"|"dark"|"corr"|"wood"|"rubble"|"glass"|"white"|"rubber";
let seed=5; export const rnd=()=>((seed=(seed*16807)%2147483647)/2147483647); export const reseed=(s:number)=>{seed=s;};
const V=(x:number,y:number,z:number)=>new THREE.Vector3(x,y,z);
export class Bag{ // collects parts for one material
  p:number[]=[];n:number[]=[];l:number[]=[];h:number[]=[];v:number[]=[];
  add(g:THREE.BufferGeometry,m:THREE.Matrix4,half:THREE.Vector3|null,vr=rnd()){const q=g.index?g.toNonIndexed():g,P=q.attributes.position,N=q.attributes.normal,nm=new THREE.Matrix3().getNormalMatrix(m),a=V(0,0,0);const flip=m.determinant()<0;
    for(let i=0;i<P.count;i++){const j=flip?(i%3===1?i+1:i%3===2?i-1:i):i;a.fromBufferAttribute(P,j);if(half)this.l.push(a.x,a.y,a.z),this.h.push(half.x,half.y,half.z);else this.l.push(0,0,0),this.h.push(9,9,9);a.applyMatrix4(m);this.p.push(a.x,a.y,a.z);a.fromBufferAttribute(N,j).applyMatrix3(nm).normalize();this.n.push(a.x,a.y,a.z);this.v.push(vr);}}
  geo(){const g=new THREE.BufferGeometry();g.setAttribute("position",new THREE.Float32BufferAttribute(this.p,3));g.setAttribute("normal",new THREE.Float32BufferAttribute(this.n,3));g.setAttribute("aL",new THREE.Float32BufferAttribute(this.l,3));g.setAttribute("aH",new THREE.Float32BufferAttribute(this.h,3));g.setAttribute("aV",new THREE.Float32BufferAttribute(this.v,1));return g;}
}
export type Bags=Record<string,Bag>;
const T=(x:number,y:number,z:number,rx=0,ry=0,rz=0)=>new THREE.Matrix4().compose(V(x,y,z),new THREE.Quaternion().setFromEuler(new THREE.Euler(rx,ry,rz,"YXZ")),V(1,1,1));
export {T};
/** A box with cut edges, so every edge catches light. */
export function chamfer(w:number,h:number,d:number,c:number){const X=w/2,Y=h/2,Z=d/2;c=Math.min(c,X*.8,Y*.8,Z*.8);const p:number[]=[];const tri=(a:number[],b:number[],e:number[])=>{const u=[b[0]-a[0],b[1]-a[1],b[2]-a[2]],v=[e[0]-a[0],e[1]-a[1],e[2]-a[2]],n=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]];const o=(a[0]+b[0]+e[0])*n[0]+(a[1]+b[1]+e[1])*n[1]+(a[2]+b[2]+e[2])*n[2];o>0?p.push(...a,...b,...e):p.push(...a,...e,...b);};const quad=(a:number[],b:number[],e:number[],f:number[])=>{tri(a,b,e);tri(a,e,f);};
  for(const s of [1,-1]){quad([s*X,-Y+c,-Z+c],[s*X,Y-c,-Z+c],[s*X,Y-c,Z-c],[s*X,-Y+c,Z-c]);quad([-X+c,s*Y,-Z+c],[X-c,s*Y,-Z+c],[X-c,s*Y,Z-c],[-X+c,s*Y,Z-c]);quad([-X+c,-Y+c,s*Z],[X-c,-Y+c,s*Z],[X-c,Y-c,s*Z],[-X+c,Y-c,s*Z]);
    for(const t of [1,-1]){quad([s*X,t*(Y-c),-Z+c],[s*X,t*(Y-c),Z-c],[s*(X-c),t*Y,Z-c],[s*(X-c),t*Y,-Z+c]);quad([s*X,-Y+c,t*(Z-c)],[s*X,Y-c,t*(Z-c)],[s*(X-c),Y-c,t*Z],[s*(X-c),-Y+c,t*Z]);quad([-X+c,s*Y,t*(Z-c)],[X-c,s*Y,t*(Z-c)],[X-c,s*(Y-c),t*Z],[-X+c,s*(Y-c),t*Z]);for(const r of [1,-1])tri([s*X,t*(Y-c),r*(Z-c)],[s*(X-c),t*Y,r*(Z-c)],[s*(X-c),t*(Y-c),r*Z]);}}
  const g=new THREE.BufferGeometry();g.setAttribute("position",new THREE.Float32BufferAttribute(p,3));g.computeVertexNormals();return g;}
const HW=30,HL=48,CX=21; /** The floor climbs gently away from the dock, 92 cm in all, so a flood leaves dry ground on the left. */
export const floorY=(x:number)=>.03+.92*Math.min(1,Math.max(0,(7-x)/27));
/** Lifts everything that stands on the floor. The roof stays where it is. */
const lift=(B:Bags)=>{for(const k in B){const p=B[k].p;for(let i=0;i<p.length;i+=3){const y=Math.min(1,Math.max(0,p[i+1]/12));p[i+1]+=floorY(p[i])*(1-y*y*(3-2*y));}}};
export const POOL={x0:7,x1:19,z0:-10,z1:20,d:2.4};
export const HALL={HW,HL,CX};
export function buildHall():Bags{
  const B:Bags={};const bag=(k:Kind)=>B[k]??=new Bag();reseed(5);
  const box=(k:Kind,w:number,h:number,d:number,x:number,y:number,z:number,rx=0,ry=0,rz=0,c=.012)=>bag(k).add(Math.min(w,h,d)<.13?new THREE.BoxGeometry(w,h,d):chamfer(w,h,d,c),T(x,y,z,rx,ry,rz),V(w/2,h/2,d/2));
  const cyl=(k:Kind,r:number,len:number,x:number,y:number,z:number,ax:"x"|"y"|"z",seg=20)=>bag(k).add(new THREE.CylinderGeometry(r,r,len,seg,1),T(x,y,z,ax==="z"?Math.PI/2:0,0,ax==="x"?Math.PI/2:0),null);
  const bar=(k:Kind,a:THREE.Vector3,b:THREE.Vector3,w:number,h:number)=>{const d=a.distanceTo(b),m=new THREE.Matrix4().lookAt(a,b,V(0,1,0.001));m.setPosition(a.clone().add(b).multiplyScalar(.5));bag(k).add(new THREE.BoxGeometry(w,h,d),m,V(w/2,h/2,d/2));};
  const tube=(k:Kind,pts:THREE.Vector3[],r:number,seg=24,rs=8,closed=false)=>bag(k).add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts,closed),seg,r,rs,closed),new THREE.Matrix4(),null);
  // ---- floor, cut open for the flooded dock
  const fl=(x0:number,x1:number,z0:number,z1:number)=>{const nx=Math.max(1,Math.round((x1-x0)/2)),nz=Math.max(1,Math.round((z1-z0)/2));bag("floor").add(new THREE.PlaneGeometry(x1-x0,z1-z0,nx,nz).rotateX(-Math.PI/2),T((x0+x1)/2,0,(z0+z1)/2),null,.5);};
  const P=POOL;fl(-HW,P.x0,-HL,HL);fl(P.x1,HW,-HL,HL);fl(P.x0,P.x1,-HL,P.z0);fl(P.x0,P.x1,P.z1,HL);
  const pw=P.x1-P.x0,pl=P.z1-P.z0,mx=(P.x0+P.x1)/2,mz=(P.z0+P.z1)/2;
  box("wall",.6,P.d+.1,pl+1.2,P.x0-.29,-P.d/2+.0,mz,0,0,0,.05);box("wall",.6,P.d+.1,pl+1.2,P.x1+.29,-P.d/2,mz,0,0,0,.05);box("wall",pw,P.d+.1,.6,mx,-P.d/2,P.z0-.29,0,0,0,.05);
  bag("wall").add(new THREE.PlaneGeometry(pw,pl).rotateX(-Math.PI/2),T(mx,-P.d,mz),null,.5);
  for(let i=0;i<7;i++)box("wall",pw,.36,.9,mx,-.2-i*.36,P.z1-.45-i*.9,0,0,0,.03);         // steps into the water
  for(const x of [P.x0,P.x1]){for(let i=0;i<6;i++)box("wall",.46,.40,pl/6-.05,x,.10,P.z0+pl/12+i*pl/6,0,0,0,.05);box("yellow",.30,.035,pl,x,.31,mz);}
  for(const z of [P.z0,P.z1]){for(let i=0;i<3;i++)box("wall",pw/3-.05,.40,.46,P.x0+pw/6+i*pw/3,.10,z,0,0,0,.05);box("yellow",pw,.035,.30,mx,.31,z);}   // concrete kerb with a painted steel cap
  for(let i=0;i<4;i++){const z=P.z0+4+i*7;for(const s of [0,1]){const x=s?P.x1+.05:P.x0+.05;cyl("rust",.15,.34,x,.47,z,"y",14);cyl("rust",.24,.10,x,.66,z,"y",14);}} // mooring posts
  for(let i=0;i<8;i++)box("rust",.5,.05,.05,P.x0+.18,-.25-i*.3,P.z0+7,0,0,0,.01);           // ladder
  // rails for the old trolleys
  for(const x of [-6.2,-4.7]){box("rust",.07,.035,HL*2,x,.008,0,0,0,0,.006);box("dark",.05,.012,HL*2,x+.10,.004,0);}
  // ---- columns with braces
  const zs=[-48,-36,-24,-12,0,12,24,36,48];
  for(const s of [-1,1])for(const z of zs){const x=s*CX,v=rnd();const c=(w:number,h:number,d:number,xx:number,y:number,zz:number)=>bag("green").add(chamfer(w,h,d,.014),T(xx,y,zz),V(w/2,h/2,d/2),v);
    c(.05,17.6,.62,x-.36,8.8,z);c(.05,17.6,.62,x+.36,8.8,z);c(.70,17.6,.035,x,8.8,z);                              // I shape
    c(1.1,.06,1.0,x,.33,z);for(const a of [-1,1])for(const b of [-1,1]){cyl("rust",.035,.12,x+a*.45,.41,z+b*.4,"y",8);c(.22,.5,.025,x+a*.47,.6,z+b*.18);}
    for(let y=1.6;y<12;y+=1.15){c(.62,.24,.05,x,y,z+.05);for(const a of [-1,1])for(const b of [-1,1]){bag("green").add(new THREE.OctahedronGeometry(.026),T(x+a*.22,y+b*.07,z+.085),null,v);bag("green").add(new THREE.OctahedronGeometry(.026),T(x+a*.395,y+b*.07,z+a*b*.2),null,v);}}
    box("wall",1.5,.62,1.4,x,.0,z,0,0,0,.05);
    c(1.2,.9,.05,x-s*.75,11.9,z);c(1.5,.08,.5,x-s*.7,12.4,z);}
  // crane rails
  for(const s of [-1,1]){const x=s*(CX-1.0);box("rust",.10,.95,HL*2,x,12.95,0);box("rust",.46,.05,HL*2,x,13.42,0);box("rust",.40,.05,HL*2,x,12.48,0);box("dark",.08,.10,HL*2,x,13.5,0);}
  // ---- roof frames and skin
  const RY=17.6,TOP=22.2;
  for(const z of zs){const L=V(-CX,RY,z),R=V(CX,RY,z),M=V(0,TOP,z);bar("green",L,M,.26,.26);bar("green",M,R,.26,.26);bar("green",L,R,.2,.22);const n=7;for(let i=1;i<n*2;i++){const t=i/(n*2),x=-CX+2*CX*t,yt=RY+(TOP-RY)*(1-Math.abs(t*2-1));bar("green",V(x,RY,z),V(x,yt,z),.09,.09);if(i<n*2-1){const t2=(i+1)/(n*2),x2=-CX+2*CX*t2,y2=RY+(TOP-RY)*(1-Math.abs(t2*2-1));bar("green",i<n?V(x,yt,z):V(x,RY,z),i<n?V(x2,RY,z):V(x2,y2,z),.08,.08);}}}
  for(const s of [-1,1])for(let i=0;i<=8;i++){const t=i/8;box("rust",.10,.2,HL*2,s*(CX-CX*t),RY+(TOP-RY)*t+.22,0,0,0,s*.2);}
  const slope=Math.atan2(TOP-RY,CX);
  const sheet=(s:number,u0:number,u1:number,z0:number,z1:number,droop=0)=>{const len=(u1-u0)*Math.hypot(CX,TOP-RY),um=(u0+u1)/2;const g=corr(len,z1-z0);const m=T(s*(CX-CX*um),RY+(TOP-RY)*um+.36-droop*.6,(z0+z1)/2,droop*.25*s,0,-s*slope*1+droop*s*.35);bag("corr").add(g,m,null);};
  const corr=(len:number,w:number)=>{const n=Math.round(w/.09);const g=new THREE.PlaneGeometry(len,w,1,n).rotateX(-Math.PI/2),p=g.attributes.position;for(let i=0;i<p.count;i++)p.setY(i,Math.sin(p.getZ(i)/.18*Math.PI)*.028);g.computeVertexNormals();return g;};
  for(const s of [-1,1])for(let k=0;k<24;k++){const z0=-HL+k*4,z1=z0+3.98;for(const [a,b,gone] of [[0,.27,.05],[.27,.54,.10],[.54,.80,.13]] as number[][]){const hole=(s===1&&k%6===3&&a>0)||(s===-1&&(k===10||k===11||(k===9&&a>.2)||(k===12&&a<.2)))||(s===-1&&k===17&&a>.2)||(s===-1&&k===4&&a<.5);if(hole||rnd()<gone)continue;sheet(s,a,b+.02,z0,z1,rnd()<.06?rnd():0);}
    if(rnd()<.55){const g=new THREE.PlaneGeometry(4.4,3.9).rotateX(-Math.PI/2);bag("glass").add(g,T(s*2.05,TOP-.12,(z0+z1)/2,0,0,-s*slope),null);}
    for(let j=0;j<3;j++)box("rust",4.4,.05,.05,s*2.05,TOP-.08,z0+j*1.33,0,0,-s*slope);}
  // side aisles
  for(const s of [-1,1])for(let k=0;k<24;k++){const z0=-HL+k*4;if((s===-1&&(k===8||k===15||k===16))||rnd()<.06)continue;bag("corr").add(corr(9.6,3.98),T(s*(CX+4.5),11.6,z0+2,0,0,-s*.14),null);}
  for(const s of [-1,1])for(const z of zs){bar("green",V(s*CX,12.2,z),V(s*HW,10.7,z),.2,.3);bar("green",V(s*CX,9.8,z),V(s*(CX+3.2),11.6,z),.12,.12);}
  // ---- high windows on both long sides (y 13.6 to 17.4)
  const pane=(x:number,y:number,z:number,h:number,w:number,axis:"x"|"z",broken:number)=>{if(rnd()<broken)return;const g=new THREE.PlaneGeometry(w,h);if(axis==="x")g.rotateY(Math.PI/2);bag("glass").add(g,T(x,y,z),null);};
  for(const s of [-1,1]){const x=s*CX;box("brick",.4,1.2,HL*2,x,13.0,0,0,0,0,.02);box("wall",.5,.3,HL*2,x,17.55,0,0,0,0,.02);
    for(let b=0;b<8;b++){const z0=-HL+b*12+.5;for(let j=0;j<=8;j++)box("dark",.07,3.9,.05,x,15.5,z0+j*1.375);for(let i=0;i<=4;i++)box("dark",.06,.05,11,x,13.62+i*.95,z0+5.5);for(let j=0;j<8;j++)for(let i=0;i<4;i++)pane(x,14.1+i*.95,z0+.69+j*1.375,.9,1.32,"x",s===-1?.72:.35);}}
  // ---- outer walls: concrete below, brick above, broken windows
  for(const s of [-1,1]){const x=s*(HW+.2);box("wall",.5,3.2,HL*2,x,1.6,0,0,0,0,.03);
    for(let b=0;b<8;b++){const z0=-HL+b*12;box("brick",.4,7.6,3.4,x,7.0,z0+1.7,0,0,0,.02);box("brick",.4,1.6,8.6,x,10.0,z0+7.7,0,0,0,.02);box("wall",.6,.22,8.8,x-s*.06,3.3,z0+7.7,0,0,0,.02);for(let j=0;j<=6;j++)box("dark",.06,5.8,.05,x,6.3,z0+3.45+j*1.42);for(let i=0;i<=5;i++)box("dark",.05,.05,8.5,x,3.42+i*1.15,z0+7.7);for(let j=0;j<6;j++)for(let i=0;i<5;i++)pane(x,4.0+i*1.15,z0+4.16+j*1.42,1.1,1.36,"x",.45);
      box("wall",.35,10.6,.7,x-s*.35,5.3,z0,0,0,0,.03);}}
  // ---- end walls with a tall door left half open
  for(const e of [-1,1]){const z=e*(HL+.2);box("brick",22,12.5,.5,-19,6.25,z,0,0,0,.02);box("brick",22,12.5,.5,19,6.25,z,0,0,0,.02);box("wall",17,.9,.7,0,9.4,z,0,0,0,.03);
    for(const s of [-1,1])box("wall",.7,9.4,.8,s*8.2,4.7,z,0,0,0,.03);
    box("brick",HW*2,1.0,.5,0,12.9,z,0,0,0,.02);for(let j=0;j<=14;j++)box("dark",.07,8,.07,-CX+j*3,17,z);for(let i=0;i<6;i++)box("dark",CX*2,.06,.06,0,13.5+i*1.35,z);for(let j=0;j<28;j++)for(let i=0;i<5;i++){const x=-CX+.75+j*1.5,y=14.1+i*1.35;if(y>RY+(TOP-RY)*(1-Math.abs(x)/CX)-.3)continue;pane(x,y,z,1.25,1.42,"z",.4);}
    for(let j=0;j<11;j++)for(const i of [0,1])pane(-7.5+j*1.5,10.4+i*1.15,z,1.1,1.42,"z",.4);
    const lf=(x:number,ry:number)=>{const m=T(x,4.4,z+(e<0?.55:-.55),0,ry,0);const add=(k:Kind,w:number,h:number,d:number,xx:number,yy:number,zz:number)=>bag(k).add(chamfer(w,h,d,.015),m.clone().multiply(T(xx,yy,zz)),V(w/2,h/2,d/2));add("red",7.4,8.7,.07,0,0,0);for(let i=0;i<4;i++)add("red",7.4,.2,.12,0,-4.2+i*2.8,.08);for(let i=0;i<4;i++)add("red",.2,8.7,.12,-3.6+i*2.4,0,.08);};
    if(e<0){lf(-9.2,0);lf(9.8,0);}else{lf(-3.9,0);lf(3.9,0);}}
  // ---- pipes, tanks, cabinets along the walls
  for(const s of [-1,1]){for(const [y,r,k,o] of [[8.6,.22,"rust",.75],[8.05,.14,"green",.7],[2.7,.17,"red",.62]] as [number,number,Kind,number][]){cyl(k,r,HL*2-1,s*(HW-o),y,0,"z",20);for(let z=-44;z<48;z+=6){cyl(k,r*1.45,.10,s*(HW-o),y,z,"z",20);box("dark",.5,.06,.08,s*(HW-.35),y-r-.05,z+3);}}
    for(const z of [-30,-6,18]){cyl("rust",.17,8.6,s*(HW-.75),4.3,z,"y",18);cyl("red",.30,.09,s*(HW-1.05),1.35,z,"x",24);}}
  const tank=(k:Kind,x:number,z:number,r:number,h:number)=>{const pr=[[0,h+r*.35],[r*.5,h+r*.3],[r*.85,h+r*.14],[r,h],[r,h*.5],[r*1.012,h*.5],[r*1.012,h*.5-.08],[r,h*.5-.08],[r,.35],[r*.85,.2],[0,.15]].map(([a,b])=>new THREE.Vector2(a,b));bag(k).add(new THREE.LatheGeometry(pr.reverse(),40),T(x,0,z),null);for(let i=0;i<4;i++)box("dark",.16,.7,.16,x+Math.cos(i*1.57+.78)*r*.8,.3,z+Math.sin(i*1.57+.78)*r*.8);cyl(k,.12,1.6,x+r*.4,h+r*.5,z,"y",14);};
  tank("rust",25.6,-19,2.0,5.2);tank("green",25.7,-13.6,1.7,4.4);tank("rust",-25.8,-26,1.9,6.0);tank("blue",25.4,28,1.6,3.6);tank("rust",-26,9,1.5,3.4);
  const cab=(k:Kind,x:number,z:number,ry:number,h=2.1)=>{const m=T(x,0,z,0,ry,0);const add=(kk:Kind,w:number,hh:number,d:number,xx:number,yy:number,zz:number)=>bag(kk).add(chamfer(w,hh,d,.012),m.clone().multiply(T(xx,yy,zz)),V(w/2,hh/2,d/2));add(k,1.1,h,.55,0,h/2+.08,0);add(k,.50,h-.2,.03,-.27,h/2+.08,.29);add(k,.50,h-.2,.03,.27,h/2+.08,.29);add("dark",.03,.2,.05,-.06,h*.55,.32);add("dark",.03,.2,.05,.08,h*.55,.32);for(let i=0;i<5;i++)add("dark",.34,.02,.02,-.27,h*.25+i*.05,.31);};
  cab("green",-22.6,-3.2,Math.PI/2);cab("green",-22.6,-4.5,Math.PI/2);cab("blue",23.0,-6.8,-Math.PI/2,1.7);
  // old lathe / press block
  {const x=-25.2,z=-18.5;box("green",3.2,1.1,1.6,x,.55,z,0,.2,0,.05);box("green",1.2,2.6,1.4,x-1,1.6,z,0,.2,0,.06);cyl("rust",.42,1.6,x+.7,1.65,z,"x",28);cyl("dark",.62,.18,x-.15,1.65,z,"x",32);tube("rust",Array.from({length:14},(_,i)=>V(x-.3,2.1+Math.sin(i/14*6.283)*.34,z+.85+Math.cos(i/14*6.283)*.34)),.028,40,6,true);}
  // ---- loose things: beams, planks, drums, rubble
  const heap=(x:number,z:number,n:number,r:number)=>{for(let i=0;i<n;i++){const g=new THREE.IcosahedronGeometry(1,1),p=g.attributes.position,a=rnd()*9;for(let j=0;j<p.count;j++){const q=V(p.getX(j),p.getY(j),p.getZ(j)),k=.75+.35*Math.sin(q.x*3.1+a)*Math.cos(q.y*2.7+a*2)+.2*Math.sin(q.z*4+a);p.setXYZ(j,q.x*k,q.y*k*.7,q.z*k);}g.computeVertexNormals();const an=rnd()*6.28,d=Math.sqrt(rnd())*r,s=(.05+rnd()**3*.34)*(1.25-d/r);const m=T(x+Math.cos(an)*d,s*.35+Math.max(0,(1-d/r))*r*.16*rnd(),z+Math.sin(an)*d,rnd()*6,rnd()*6,0);m.scale(V(s,s,s));bag(rnd()<.25?"brick":"rubble").add(g,m,null);}
    for(let i=0;i<n/14;i++){const a=rnd()*6.28;tube("rust",[V(x+Math.cos(a)*r*.2,.1,z+Math.sin(a)*r*.2),V(x+Math.cos(a)*r*.5,.5+rnd()*.5,z+Math.sin(a)*r*.5),V(x+Math.cos(a+.4)*r*.8,.4+rnd()*.9,z+Math.sin(a+.4)*r*.8)],.011,10,5);}};
  heap(-25,-9,70,2.4);heap(24.6,-2,60,1.7);heap(-24.8,18,80,2.2);heap(9,-39.5,80,2.6);heap(25,20,70,2.2);heap(-12,-40,70,2.4);heap(-13,41,70,2.6);heap(12,40.5,60,2.2);
  const drum=(k:Kind,x:number,z:number,lie=false,a=0)=>{const pr=[[0,.02],[.27,.02],[.285,0],[.29,.03],[.28,.05],[.28,.28],[.295,.3],[.28,.32],[.28,.57],[.295,.59],[.28,.61],[.28,.85],[.29,.87],[.285,.9],[.27,.88],[0,.88]].map(([q,b])=>new THREE.Vector2(q,b));bag(k).add(new THREE.LatheGeometry(pr,28),lie?T(x,.29,z,0,a,Math.PI/2):T(x,0,z),null);};
  drum("blue",-22.8,4.2);drum("rust",-22.2,4.8);drum("red",-22.9,5.2);drum("rust",-23.4,6.6,true,.7);drum("yellow",22.4,-15.6);drum("rust",23.0,-15.1);drum("rust",4.4,-36.6);drum("blue",5.6,-36.9,true,2.2);drum("red",-22.6,21.6);drum("blue",-4.6,36.8);drum("rust",-5.3,37.1);drum("red",6.2,36.6);
  const pallet=(x:number,z:number,ry:number,y=0)=>{const m=T(x,y,z,0,ry,0);const a=(w:number,h:number,d:number,xx:number,yy:number,zz:number)=>bag("wood").add(chamfer(w,h,d,.006),m.clone().multiply(T(xx,yy,zz)),V(w/2,h/2,d/2));for(let i=0;i<6;i++)a(1.2,.022,.10,0,.135,-.45+i*.18);for(const o of [-.5,0,.5])a(.09,.1,1,o,.07,0);for(let i=0;i<3;i++)a(1.2,.02,.1,0,.012,-.4+i*.4);};
  for(let i=0;i<5;i++)pallet(-23.4+rnd()*.1,11.4+rnd()*.1,rnd()*.12,i*.15);pallet(-25.0,12.9,.6);pallet(1.2,37.6,.3);pallet(1.25,37.62,.42,.15);
  for(let i=0;i<9;i++)box("wood",.2,.045,3+rnd()*1.6,-24.6+rnd()*1.0,.03+i*.035,28+rnd()*1.0,(rnd()-.5)*.03,.5+rnd()*.5,(rnd()-.5)*.06,.004);
  for(let i=0;i<5;i++){const x=-24.6+i*.42,z=-31,v=rnd();for(const o of [-1,1])bag("rust").add(chamfer(.2,.02,6,.004),T(x,.12+o*.1+(i%2)*.2,z,0,.12+rnd()*.05,0),V(.1,.01,3),v);bag("rust").add(chamfer(.015,.2,6,.004),T(x,.12+(i%2)*.2,z,0,.12,0),V(.0075,.1,3),v);}
  // cut ship plates leaning on columns
  for(const [x,z,ry,w,h] of [[-21.6,14.6,1.57,4.2,3.2],[21.9,5.4,-1.57,5,3.6],[-21.6,-15,1.57,3.6,2.6],[21.9,-28,-1.57,6,4]])box("rust",w,h,.05,x,h/2*.97,z,-.17,ry,0,.01);
  // chains and cables
  for(const [x,z,l] of [[-6,-5,7],[-5.4,-5,8.6],[12.6,-24,9],[-14,-24,6],[9,0,6.5],[15.5,12,8]]){for(let y=0;y<l;y+=.12){const g=new THREE.TorusGeometry(.05,.013,3,6);g.scale(.72,1.25,1);bag("dark").add(g,T(x+Math.sin(y*.2)*.02,17.4-y,z,0,(Math.round(y/.12)%2)*1.57,0),null);}}
  for(let i=0;i<9;i++){const z=-44+i*11,s=i%2?1:-1;const a=V(-CX+rnd()*6,17,z),b=V(CX-rnd()*8,17,z+s*5);tube("dark",[a,V((a.x+b.x)/2-4,15.4-rnd()*1.5,z+s),V((a.x+b.x)/2+4,15.2-rnd()*1.5,z+s*3),b],.02,40,5);}
  // lamps hanging in the aisles
  for(const z of [-30,-6,18])for(const x of [-13,13]){cyl("dark",.012,3.4,x,15.9,z,"y",6);bag("green").add(new THREE.LatheGeometry([[.05,.32],[.08,.3],[.12,.16],[.42,.02],[.44,0],[.41,.01],[.1,.14],[.04,.28]].map(([a,b])=>new THREE.Vector2(a,b)),28),T(x,13.9,z),null);}
  // ---- barriers round the arena, so the edge you can't drive past can be seen
  const block=(x:number,z:number,ry:number,l:number)=>{const sh=new THREE.Shape();[[-.34,0],[-.34,.10],[-.17,.34],[-.12,.86],[.12,.86],[.17,.34],[.34,.10],[.34,0]].forEach(([a,b],i)=>i?sh.lineTo(a,b):sh.moveTo(a,b));const g=new THREE.ExtrudeGeometry(sh,{depth:l-.12,bevelEnabled:false});g.translate(0,0,-(l-.12)/2);bag("wall").add(g,T(x,-.02,z,(rnd()-.5)*.012,ry+(rnd()-.5)*.02,0),null);
    if(rnd()<.5)bag(rnd()<.5?"yellow":"rust").add(new THREE.BoxGeometry(.26,.03,l*.8),T(x,.86,z,0,ry,0),V(.13,.015,l*.4));};
  for(const s of [-1,1])for(let i=0;i<17;i++)block(s*20.42,-32+i*4,0,4);
  for(const e of [-1,1])for(let i=0;i<10;i++)block(-18+i*4,e*34.42,Math.PI/2,4);
  lift(B);
  return B;
}
/** What colour light bounces off each material. */
export const ALB:Record<string,number[]>={rubber:[.045,.043,.04],white:[.52,.50,.45],floor:[.23,.215,.195],wall:[.33,.32,.295],brick:[.23,.11,.075],green:[.13,.15,.12],yellow:[.38,.24,.06],red:[.25,.07,.045],blue:[.08,.14,.19],rust:[.16,.068,.032],dark:[.05,.045,.042],corr:[.17,.12,.09],wood:[.16,.125,.09],rubble:[.3,.285,.26]};
export const SUN=new THREE.Vector3(-.60,.66,-.42).normalize();

type Put=(k:Kind,w:number,h:number,d:number,x:number,y:number,z:number,c?:number)=>void;
const kit=()=>{const B:Bags={};const bag=(k:string)=>B[k]??=new Bag();const box:Put=(k,w,h,d,x,y,z,c=.02)=>bag(k).add(Math.min(w,h,d)<.13?new THREE.BoxGeometry(w,h,d):chamfer(w,h,d,c),T(x,y,z),V(w/2,h/2,d/2));
  const cyl=(k:Kind,r:number,len:number,x:number,y:number,z:number,ax:"x"|"y"|"z",seg=20)=>bag(k).add(new THREE.CylinderGeometry(r,r,len,seg,1),T(x,y,z,ax==="z"?Math.PI/2:0,0,ax==="x"?Math.PI/2:0),null);return{B,bag,box,cyl};};
/** The crane's beam. It runs along the hall: z = 0 is its middle. */
export function buildBeam():Bags{reseed(21);const{B,box,cyl}=kit(),y=14.2;
  for(const o of [-1.1,1.1]){box("yellow",CX*2-2.4,1.5,.5,0,y,o);box("yellow",CX*2-2.4,.06,.72,0,y+.76,o);box("yellow",CX*2-2.4,.06,.72,0,y-.76,o);for(let i=0;i<24;i++)box("yellow",.05,1.4,.66,-CX+2.6+i*1.62,y,o);}
  for(const s of [-1,1]){box("yellow",.9,.8,4.4,s*(CX-1),13.98,0,.03);for(const o of [-1.6,1.6])cyl("rust",.32,.16,s*(CX-1),13.72,o,"x",16);}
  box("yellow",2.0,2.2,1.8,-CX+4.2,y-2.0,1.2,.04);for(const a of [0,1])box("dark",1.5,1.0,.02,-CX+4.2,y-1.7,1.2+(a?.92:-.92));return B;}
/** The trolley with the hook. It runs along the beam. */
export function buildHook():Bags{reseed(22);const{B,bag,box,cyl}=kit(),y=14.2;
  box("yellow",2.4,1.0,2.7,0,y+1.2,0,.04);cyl("rust",.42,1.8,0,y+1.3,0,"x",20);box("dark",.9,.7,.9,-1.4,y+1.9,0);
  for(const o of [-.22,-.07,.07,.22])cyl("dark",.018,6.4,o,y-3.4,0,"y",5);box("yellow",.7,.9,.36,0,7.4,0,.05);cyl("rust",.36,.12,0,7.55,0,"z",16);
  bag("rust").add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([V(0,6.95,0),V(0,6.55,0),V(.05,6.3,0),V(.32,6.1,0),V(.3,5.82,0),V(0,5.7,0),V(-.28,5.86,0),V(-.3,6.08,0)]),24,.085,8),new THREE.Matrix4(),null);return B;}
/** A free-standing column inside the arena: from the floor to the roof frame. */
export function buildColumns(at:Array<[number,number]>):Bags{reseed(31);const{B,bag,box}=kit();
  for(const [x,z] of at){const v=rnd(),f=floorY(x),c=(w:number,h:number,d:number,xx:number,y:number,zz:number)=>bag("green").add(Math.min(w,h,d)<.13?new THREE.BoxGeometry(w,h,d):chamfer(w,h,d,.014),T(xx,y,zz),V(w/2,h/2,d/2),v);
    const h=17.6-f;c(.06,h,.62,x-.34,f+h/2,z);c(.06,h,.62,x+.34,f+h/2,z);c(.66,h,.05,x,f+h/2,z);
    for(let y=1.9;y<13;y+=1.15){c(.60,.24,.06,x,f+y,z+.05);for(const a of [-1,1])for(const b of [-1,1]){bag("green").add(new THREE.OctahedronGeometry(.026),T(x+a*.22,f+y+b*.07,z+.09),null,v);bag("green").add(new THREE.OctahedronGeometry(.026),T(x+a*.375,f+y+b*.07,z+a*b*.2),null,v);}}
    box("wall",1.46,.62,1.46,x,f+.22,z,.06);for(let i=0;i<4;i++){const q=i*Math.PI/2;bag("yellow").add(new THREE.BoxGeometry(1.1,.9,.05),T(x+Math.sin(q)*.56,f+1.0,z+Math.cos(q)*.56,0,q,0),V(.55,.45,.025));}}
  return B;}
