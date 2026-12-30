// A scrap-yard truck, built part by part. Forward is +z. Same kinds of parts as the hall, so it uses the same materials.
import * as THREE from "three"; import {Bag,Bags,T,chamfer,rnd,reseed} from "./hall";
const V=(x:number,y:number,z:number)=>new THREE.Vector3(x,y,z);
/** `lo`: the same truck with fewer triangles, for the ones further away. */
export function buildTruck(kind:0|1|2,s=1,lo=false):Bags{reseed(s);
  const B:Bags={};const bag=(k:string)=>B[k]??=new Bag();
  const box=(k:string,w:number,h:number,d:number,x:number,y:number,z:number,rx=0,ry=0,rz=0,c=.012,v=rnd())=>bag(k).add(Math.min(w,h,d)<(lo?.3:.07)?new THREE.BoxGeometry(w,h,d):chamfer(w,h,d,c),T(x,y,z,rx,ry,rz),V(w/2,h/2,d/2),v);
  const cyl=(k:string,r:number,len:number,x:number,y:number,z:number,ax:"x"|"y"|"z",seg=20,r2=r)=>bag(k).add(new THREE.CylinderGeometry(r2,r,len,lo?Math.min(8,seg):seg,1),T(x,y,z,ax==="z"?Math.PI/2:0,0,ax==="x"?Math.PI/2:0),null);
  const tube=(k:string,p:number[][],r:number,seg=20,rs=10)=>bag(k).add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(p.map(q=>V(q[0],q[1],q[2])),false,"catmullrom",.25),lo?Math.ceil(seg/3):seg,r,lo?4:Math.min(8,rs)),new THREE.Matrix4(),null);
  const rivets=(x:number,y0:number,y1:number,z0:number,z1:number,n:number,m:number)=>{if(lo){for(let i=0;i<n*2+Math.max(0,m-2)*2;i++)rnd();return;}for(let i=0;i<n;i++)for(const y of [y0,y1])bag("dark").add(new THREE.OctahedronGeometry(.016),T(x,y,z0+(z1-z0)*i/(n-1)),null);for(let i=1;i<m-1;i++)for(const z of [z0,z1])bag("dark").add(new THREE.OctahedronGeometry(.016),T(x,y0+(y1-y0)*i/(m-1),z),null);};
  const F=1.48,R=-1.42,WR=.47,arch=.62;
  // side outline, pushed out to the width of the truck, with rounded edges
  const ex=(pts:number[][],w:number,bev:number,k:string,arches:boolean,taper=0,y0=0)=>{const sh=new THREE.Shape();pts.forEach(([z,y],i)=>i?sh.lineTo(z,y):sh.moveTo(z,y));if(arches){sh.lineTo(F+Math.sqrt(arch*arch-.0196),.60);sh.absarc(F,WR,arch,Math.asin(.13/arch),Math.PI-Math.asin(.13/arch),false);sh.lineTo(R+arch,.60);sh.absarc(R,WR,arch,Math.asin(.13/arch),Math.PI-Math.asin(.13/arch),false);sh.lineTo(-2.36,.60);}
    const g=new THREE.ExtrudeGeometry(sh,{depth:w-2*bev,bevelEnabled:true,bevelSize:bev,bevelThickness:bev,bevelSegments:lo?1:3,curveSegments:lo?6:20,bevelOffset:-bev});g.translate(0,0,-(w-2*bev)/2);const p=g.attributes.position;for(let i=0;i<p.count;i++){const z=p.getX(i),y=p.getY(i),x=p.getZ(i);p.setXYZ(i,-x*(1-Math.max(0,y-y0)*taper),y,z);}g.computeVertexNormals();bag(k).add(g,new THREE.Matrix4(),null,.5);};
  ex([[-2.36,.60],[-2.38,.84],[-.72,.84],[-.70,1.16],[.98,1.17],[1.25,1.15],[2.10,1.07],[2.27,1.00],[2.34,.86],[2.34,.60]],1.86,.055,"paint",true);
  const roof=kind===1?1.98:1.86;
  ex([[-.72,1.14],[-.66,roof-.05],[-.58,roof],[.20,roof+.01],[.32,roof-.03],[.95,1.15]],1.72,.05,"paint",false,.17,1.14);
  // hood panel lines, vents and scoop
  box("dark",.02,.012,1.1,0,1.152,1.6,.095);for(let i=0;i<5;i++)for(const x of [-.45,.45])box("dark",.34,.014,.035,x,1.146-.004*i,1.55+i*.075,.095);box("paint",.46,.12,.5,0,1.20,1.22,.05,0,0,.03);
  // load bed: walls, floor, tailgate
  for(const x of [-.885,.885]){box("paint",.075,.40,1.64,x,1.01,-1.55,0,0,0,.02);box("paint",.12,.05,1.66,x,1.22,-1.55,0,0,0,.018);for(let i=0;i<4;i++)box("paint",.03,.34,.05,x+Math.sign(x)*.045,1.0,-2.2+i*.42);}
  box("paint",1.72,.40,.07,0,1.01,-2.36,0,0,0,.02);box("paint",1.5,.05,.03,0,1.10,-2.405);box("paint",1.5,.05,.03,0,.92,-2.405);for(const x of [-.6,0,.6])box("paint",.05,.24,.03,x,1.01,-2.405);box("dark",1.7,.02,1.6,0,.855,-1.55);
  // what is in the bed
  cyl("rubber",.40,.26,.12,1.18,-1.02,"z",26);cyl("rust",.22,.27,.12,1.18,-1.02,"z",20);box("red",.17,.42,.32,-.62,1.07,-1.15,0,0,0,.03);
  // cab glass, bars
  const quad=(k:string,a:number[],b:number[],c:number[],d:number[])=>{const g=new THREE.BufferGeometry();g.setAttribute("position",new THREE.Float32BufferAttribute([...a,...b,...c,...a,...c,...d],3));g.computeVertexNormals();bag(k).add(g,new THREE.Matrix4(),null);};
  const hw=(y:number)=>.86*(1-(y-1.14)*.17),top=roof-.10;
  quad("pane",[.70,1.24,-.722],[-.70,1.24,-.722],[-.62,top,-.684],[.62,top,-.684]);quad("pane",[-.74,1.22,.905],[.74,1.22,.905],[.63,top,.345],[-.63,top,.345]);
  for(const s of [-1,1]){const p=(y:number,z:number)=>[s*(hw(y)+.004),y,z];const a=p(1.24,-.62),b=p(1.24,.70),c=p(top,.26),d=p(top,-.57);s>0?quad("pane",b,a,d,c):quad("pane",a,b,c,d);box("paint",.03,.62,.05,s*(hw(1.45)+.012),1.47,-.08);
    for(let i=0;i<3;i++)tube("rust",[[s*(hw(1.24)+.03),1.24,-.42+i*.36],[s*(hw(top)+.03),top+.02,-.40+i*.27]],.014,2,6);
    // armour on the doors
    box("rust",.03,.46,1.18,s*.945,.93,.06,0,0,0,.006);rivets(s*.965,.75,1.11,-.48,.60,9,4);box("dark",.02,.03,.16,s*.962,1.13,-.30);for(const z of [-.66,.80])box("dark",.012,.50,.014,s*.929,.90,z,0,0,0,.002);box("dark",.012,.012,1.46,s*.929,1.16,.07,0,0,0,.002);
    box("paint",.05,.13,.2,s*1.02,1.36,.74,0,0,0,.02);tube("dark",[[s*.86,1.24,.72],[s*1.0,1.34,.74]],.012,4,6);
    // wheel arches
    for(const z of [F,R]){const g=new THREE.TorusGeometry(arch+.015,.055,lo?4:8,lo?9:26,Math.PI*.98);bag("dark").add(g,T(s*.955,WR,z,0,Math.PI/2,0),null);}
    // side steps, stacks
    tube("rust",[[s*.90,.62,.78],[s*1.02,.50,.62],[s*1.02,.50,-.62],[s*.90,.62,-.78]],.032,24);tube("steel",[[s*.80,.62,-.80],[s*.955,.66,-.80],[s*.985,.95,-.80],[s*.985,1.95,-.80],[s*.99,2.06,-.86]],.048,30,14);cyl("dark",.066,.62,s*.985,1.40,-.80,"y",14);}
  for(let i=0;i<6;i++)tube("rust",[[-.58+i*.232,1.22,-.745],[-.52+i*.208,top+.03,-.705]],.012,2,6);tube("rust",[[-.72,1.50,-.735],[.72,1.50,-.735]],.012,2,6);
  // cage over the cab, lamps
  for(const s of [-1,1])tube("rust",[[s*.80,1.22,-.86],[s*.72,roof+.02,-.80],[s*.70,roof+.09,-.62],[s*.70,roof+.09,.22],[s*.80,1.40,.86],[s*.84,1.18,1.02]],.03,40);for(const z of [-.7,.2])tube("rust",[[-.70,roof+.09,z],[.70,roof+.09,z]],.026,4);
  for(let i=0;i<4;i++){const x=-.48+i*.32;cyl("dark",.095,.09,x,roof+.20,.20,"z",20);cyl("lamp",.08,.02,x,roof+.20,.252,"z",20);}
  // back: beam, lights, tow hook, plate, flaps
  box("rust",1.98,.20,.12,0,.62,-2.47,0,0,0,.02);for(const x of [-.98,.98])box("rust",.05,.32,.36,x,.64,-2.36,0,0,0,.012);tube("rust",[[-.1,.60,-2.53],[-.09,.60,-2.64],[0,.60,-2.68],[.09,.60,-2.64],[.1,.60,-2.53]],.026,20);
  for(const s of [-1,1]){for(const [r,y] of [[.075,1.06],[.075,.88]]){cyl("dark",r+.018,.05,s*.80,y,-2.41,"z",20);cyl("tail",r,.02,s*.80,y,-2.438,"z",20);bag("dark").add(new THREE.TorusGeometry(r+.004,.012,lo?3:6,lo?8:24),T(s*.80,y,-2.448),null);cyl("dark",.018,.02,s*.80,y,-2.444,"z",10);}box("rubber",.36,.36,.02,s*.78,.33,-2.02,.12);}
  // underneath
  box("dark",.9,.16,3.9,0,.52,0);for(const z of [F,R]){cyl("dark",.06,1.5,0,WR,z,"x",10);cyl("dark",.16,.3,0,WR,z,"z",14);}
  // front: ram
  if(kind!==1){for(const s of [-1,1]){const g=chamfer(1.24,.62,.05,.01);bag("yellow").add(g,T(s*.50,.62,2.64,-.18,s*.50,0),V(.62,.31,.025));for(let i=0;i<3;i++)bag("rust").add(chamfer(1.24,.05,.05,.008),T(s*.50,.42+i*.21,2.68,-.18,s*.50,0),V(.62,.025,.025));}box("rust",.1,.7,.14,0,.64,2.92,-.2);}else tube("rust",[[-.8,.5,2.5],[-.75,1.0,2.55],[.75,1.0,2.55],[.8,.5,2.5]],.05,30);
  box("dark",1.3,.26,.03,0,.92,2.335);for(let i=0;i<9;i++)box("steel",.03,.24,.03,-.56+i*.14,.92,2.35);for(const s of [-1,1]){cyl("dark",.13,.06,s*.76,.94,2.33,"z",20);cyl("lamp",.11,.02,s*.76,.94,2.365,"z",20);}
  // race number on tailgate and doors is drawn by the "plate" material
  const plate=(a:number[],b:number[],c:number[],d:number[])=>{quad("plate",a,b,c,d);const l=bag("plate").l,n=l.length-18;[[0,0],[1,0],[1,1],[0,0],[1,1],[0,1]].forEach(([u,v],i)=>{l[n+i*3]=u;l[n+i*3+1]=v;});};
  plate([.34,.86,-2.424],[-.34,.86,-2.424],[-.34,1.18,-2.424],[.34,1.18,-2.424]);
  plate([.46,roof+.052,-.50],[-.46,roof+.052,-.50],[-.46,roof+.058,.10],[.46,roof+.058,.10]);
  for(const s of [-1,1])plate([s*.972,.76,s*-.42+.06],[s*.972,.76,s*.42+.06],[s*.972,1.10,s*.42+.06],[s*.972,1.10,s*-.42+.06]);
  return B;}
export const WHEELS:number[][]=[[.80,.47,1.48],[-.80,.47,1.48],[.80,.47,-1.42],[-.80,.47,-1.42]];
export function buildWheel(lo=false):Bags{reseed(3);const B:Bags={};const bag=(k:string)=>B[k]??=new Bag();const ry=T(0,0,0,0,0,Math.PI/2);
  const L=(k:string,pts:number[][],seg=44)=>bag(k).add(new THREE.LatheGeometry(pts.map(([r,x])=>new THREE.Vector2(r,x)),lo?14:Math.min(28,seg)),ry,null);
  L("rubber",[[.25,-.15],[.30,-.175],[.40,-.18],[.445,-.165],[.455,-.13],[.455,.13],[.445,.165],[.40,.18],[.30,.175],[.25,.15]]);
  if(!lo)for(let i=0;i<22;i++){const a=i/22*6.2832;for(const s of [-1,1]){const m=new THREE.Matrix4().makeRotationX(a+(s>0?.12:0)).multiply(T(s*.095,0,.458,0,0,s*.28));bag("rubber").add(new THREE.BoxGeometry(.155,.062,.03),m,V(.077,.031,.015));bag("rubber").add(new THREE.BoxGeometry(.02,.05,.06),new THREE.Matrix4().makeRotationX(a+(s>0?.12:0)).multiply(T(s*.180,0,.425)),V(.01,.025,.03));}}
  for(const s of [1,-1])L("rim",[[.255,s*.15],[.262,s*.165],[.25,s*.168],[.235,s*.10],[.20,s*.07],[.13,s*.085],[.09,s*.12],[.0,s*.125]].map(q=>q),36);
  if(!lo)for(const s of [1,-1])for(let i=0;i<8;i++){const a=i/8*6.2832;bag("dark").add(new THREE.CylinderGeometry(.026,.026,.012,8),new THREE.Matrix4().makeRotationX(a).multiply(T(s*.082,0,.175,0,0,Math.PI/2)),null);if(i<6){const b=i/6*6.2832;bag("steel").add(new THREE.CylinderGeometry(.012,.012,.03,6),new THREE.Matrix4().makeRotationX(b).multiply(T(s*.12,0,.075,0,0,Math.PI/2)),null);}}
  return B;}

/** Paint colours of the fixed parts, and how much of them has rusted. */
const PART:Record<string,[number,string,number]>={paint:[0,"#ffffff",.30],rim:[1,"#8d8878",.40],dark:[1,"#1d1d1c",.36],red:[1,"#7c2a1c",.42],green:[1,"#50605a",.40],blue:[1,"#2d4f63",.42],yellow:[1,"#b98a1e",.34],rust:[2,"#ffffff",1],steel:[3,"#ffffff",0],rubber:[4,"#161514",0],pane:[5,"#0a0c0c",0],lamp:[6,"#ffdb9e",0],tail:[7,"#ff0603",0],plate:[8,"#ffffff",0]};
/** All parts in one piece, so that eight trucks are one drawing call. */
export function weld(b:Bags):THREE.BufferGeometry{const all=new Bag(),c:number[]=[],k:number[]=[];
  for(const n in b){const s=b[n],[kind,hex,cover]=PART[n]??PART.dark,col=new THREE.Color(hex);for(const f of ["p","n","l","h","v"] as const)for(const x of s[f])all[f].push(x);for(let i=0;i<s.v.length;i++){c.push(col.r,col.g,col.b,cover);k.push(kind);}}
  const g=all.geo();g.setAttribute("aC",new THREE.Float32BufferAttribute(c,4));g.setAttribute("aK",new THREE.Float32BufferAttribute(k,1));return g;}
/** Three kinds of scrap: a bent plate, a cut pipe with a flange, a gear ring. */
export function buildScrap(i:number):Bags{reseed(40+i);const B:Bags={};const bag=(k:string)=>B[k]??=new Bag();const M=(x:number,y:number,z:number,rx=0,ry=0,rz=0)=>T(x,y,z,rx,ry,rz);
  if(i===0){bag("yellow").add(chamfer(.56,.035,.44,.01),M(-.1,.02,0,0,0,.16),V(.28,.0175,.22));bag("rust").add(chamfer(.34,.035,.44,.01),M(.27,.13,0,0,0,.95),V(.17,.0175,.22));bag("rust").add(chamfer(.06,.10,.46,.01),M(-.32,.02,0),V(.03,.05,.23));}
  else if(i===1){bag("rust").add(new THREE.CylinderGeometry(.13,.13,.62,14,1,true),M(0,.13,0,0,0,Math.PI/2),null);bag("dark").add(new THREE.CylinderGeometry(.10,.10,.60,12),M(0,.13,0,0,0,Math.PI/2),null);for(const s of [-1,1])bag("rust").add(new THREE.CylinderGeometry(.20,.20,.05,14),M(s*.30,.13,0,0,0,Math.PI/2),null);}
  else{bag("steel").add(new THREE.CylinderGeometry(.27,.27,.12,16),M(0,.08,0),null);bag("dark").add(new THREE.CylinderGeometry(.11,.11,.13,12),M(0,.08,0),null);for(let j=0;j<10;j++){const a=j/10*6.2832;bag("rust").add(new THREE.BoxGeometry(.09,.12,.09),M(Math.cos(a)*.29,.08,Math.sin(a)*.29,0,-a,0),V(.045,.06,.045));}}
  return B;}
