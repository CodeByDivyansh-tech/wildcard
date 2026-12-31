// A small racing plane, lofted from cross-sections. Forward is +z.
import * as THREE from "three";
const {sin,cos,PI,abs,sign,pow,max,min}=Math;type V3=[number,number,number];
/** Fewer points for planes far away. */
let Q=1;
export class Shell{p:number[]=[];n:number[]=[];u:number[]=[];
  grid(f:(i:number,j:number)=>V3,nu:number,nv:number,part:number,uv:(i:number,j:number)=>[number,number],flip=false){nu=Math.max(2,Math.round(nu*Q));nv=Math.max(4,Math.round(nv*Q));const g=new THREE.BufferGeometry(),P:number[]=[],I:number[]=[];for(let i=0;i<=nu;i++)for(let j=0;j<=nv;j++)P.push(...f(i/nu,j/nv));for(let i=0;i<nu;i++)for(let j=0;j<nv;j++){const a=i*(nv+1)+j,b=a+1,c=a+nv+1,d=c+1;flip?I.push(a,b,c,b,d,c):I.push(a,c,b,b,c,d);}/* make every face look outwards */{let s=0;const m=nv+1;for(let i=0;i<=nu;i++){let cx=0,cy=0,cz=0;for(let j=0;j<m;j++){const k=(i*m+j)*3;cx+=P[k];cy+=P[k+1];cz+=P[k+2];}cx/=m;cy/=m;cz/=m;if(i<nu)for(let j=0;j<nv;j++){const t=(i*nv+j)*6,A=I[t]*3,B=I[t+1]*3,C=I[t+2]*3;const ux=P[B]-P[A],uy=P[B+1]-P[A+1],uz=P[B+2]-P[A+2],vx=P[C]-P[A],vy=P[C+1]-P[A+1],vz=P[C+2]-P[A+2];s+=(uy*vz-uz*vy)*(P[A]-cx)+(uz*vx-ux*vz)*(P[A+1]-cy)+(ux*vy-uy*vx)*(P[A+2]-cz);}}if(s<0)for(let t=0;t<I.length;t+=3){const w=I[t+1];I[t+1]=I[t+2];I[t+2]=w;}}g.setAttribute("position",new THREE.Float32BufferAttribute(P,3));g.setIndex(I);g.computeVertexNormals();
    const N=g.attributes.normal as THREE.BufferAttribute;/* close the seam round tubes */for(let i=0;i<=nu;i++){const a=i*(nv+1),b=a+nv;const dx=P[a*3]-P[b*3],dy=P[a*3+1]-P[b*3+1],dz=P[a*3+2]-P[b*3+2];if(dx*dx+dy*dy+dz*dz<1e-8){const v=new THREE.Vector3(N.getX(a)+N.getX(b),N.getY(a)+N.getY(b),N.getZ(a)+N.getZ(b)).normalize();N.setXYZ(a,v.x,v.y,v.z);N.setXYZ(b,v.x,v.y,v.z);}}
    for(const k of I){this.p.push(P[k*3],P[k*3+1],P[k*3+2]);this.n.push(N.getX(k),N.getY(k),N.getZ(k));const i=Math.floor(k/(nv+1))/nu,j=(k%(nv+1))/nv,[a,b]=uv(i,j);this.u.push(a,b,part);}}
  geo(){const g=new THREE.BufferGeometry();g.setAttribute("position",new THREE.Float32BufferAttribute(this.p,3));g.setAttribute("normal",new THREE.Float32BufferAttribute(this.n,3));g.setAttribute("aU",new THREE.Float32BufferAttribute(this.u,3));return g;}}
const lerpK=(K:number[][],z:number)=>{let i=0;while(i<K.length-2&&z<K[i+1][0])i++;const a=K[i],b=K[i+1];let t=(z-a[0])/(b[0]-a[0]);t=max(0,min(1,t));const p=K[max(0,i-1)],q=K[min(K.length-1,i+2)];return a.map((_,k)=>{const m0=(b[k]-p[k])*.5,m1=(q[k]-a[k])*.5,t2=t*t,t3=t2*t;return k===0?z:(2*t3-3*t2+1)*a[k]+(t3-2*t2+t)*m0+(-2*t3+3*t2)*b[k]+(t3-t2)*m1;});};
const tube=(s:Shell,K:number[][],part:number,nz=60,nr=40)=>{const z0=K[0][0],z1=K[K.length-1][0];s.grid((i,j)=>{const z=z0+(z1-z0)*i,k=lerpK(K,z),a=j*2*PI,c=cos(a),d=sin(a),e=2/(k[4]??2);return [sign(c)*pow(abs(c),e)*k[1],k[3]+sign(d)*pow(abs(d),e)*k[2],z];},nz,nr,part,(i,j)=>[z0+(z1-z0)*i,j],false);};
const foil=(x:number,t:number)=>5*t*(.2969*Math.sqrt(x)-.126*x-.3516*x*x+.2843*x*x*x-.1036*x**4);
const wing=(s:Shell,half:number,ch:(q:number)=>number,le:(q:number)=>number,y:(q:number)=>number,t:number,part:number,sd:number,vert=false,x0=0)=>{const n=26,m=44;s.grid((i,j)=>{const q=1-(1-i)**1.35,a=j*2*PI,x=.5+.5*cos(a),c=ch(q),up=sin(a)>=0?1:-1,th=foil(x,t)*(1-.85*max(0,(q-.93)/.07)**2)*c;const camb=.02*c*4*x*(1-x);const X=(x0+half*q)*sd,Z=le(q)-x*c,Y=y(q)+up*th+camb*(vert?0:1);return vert?[Y-y(q),x0+half*q,Z]:[X,Y,Z];},n,m,part,(i,j)=>{const a=j*2*PI;return [(1-(1-i)**1.35)*half,(.5+.5*cos(a))*(sin(a)>=0?1:-1)];},vert?false:sd<0);};
export function buildPlane(q=1){Q=q;
  const body=new Shell(),glass=new Shell(),dark=new Shell();
  tube(body,[[2.02,.30,.30,.02,2],[1.98,.42,.43,.02,2],[1.86,.475,.49,.02,2.1],[1.5,.51,.55,.02,2.2],[.9,.51,.58,.02,2.3],[.2,.48,.58,.04,2.3],[-.7,.42,.53,.07,2.2],[-1.6,.31,.42,.11,2.1],[-2.5,.19,.30,.16,2],[-3.2,.09,.20,.21,2],[-3.62,.02,.10,.24,2]],1,90,48);
  tube(body,[[2.62,.004,.004,.02,2],[2.56,.09,.09,.02,2],[2.40,.18,.18,.02,2],[2.18,.255,.255,.02,2],[2.03,.285,.285,.02,2]],2,18,32);
  tube(dark,[[2.035,.40,.41,.02,2],[2.03,.0,.0,.02,2]],0,2,32);
  // turtle deck behind the seat
  tube(body,[[-.70,.25,.13,.545,2],[-1.1,.21,.13,.52,2],[-1.8,.13,.12,.45,2],[-2.6,.04,.07,.40,2]],1,24,26);
  tube(glass,[[.92,.05,.03,.54,2],[.72,.20,.17,.55,2],[.42,.28,.31,.57,2.1],[0,.31,.41,.59,2.1],[-.40,.30,.40,.60,2.1],[-.85,.23,.29,.59,2],[-1.25,.11,.14,.57,2],[-1.42,.01,.02,.56,2]],3,44,30);
  for(const z of [.42,-.52]){const k=lerpK([[.92,.05,.03,.54,2],[.72,.20,.17,.55,2],[.42,.28,.31,.57,2.1],[0,.31,.41,.59,2.1],[-.40,.30,.40,.60,2.1],[-.85,.23,.29,.59,2],[-1.25,.11,.14,.57,2],[-1.42,.01,.02,.56,2]],z);body.grid((i,j)=>{const a=j*PI,r=1.012;return [cos(a)*k[1]*r,k[3]+sin(a)*k[2]*r,z+(i-.5)*.045];},1,24,1,()=>[9,0]);}
  for(const s of [-1,1]){
    wing(body,4.05,q=>.95+.80*Math.sqrt(max(0,1-q**2.6))-.48*q*0-.0,q=>.86-.34*q*q-.28*max(0,q-.8)**1.5*3,q=>-.26+.40*q,.13,4,s,false,.12);
    wing(body,1.42,q=>.42+.42*Math.sqrt(max(0,1-q**2.4)),q=>-2.72-.22*q*q,_=>.26,.10,5,s,false,.03);
    // wheels in their covers
    const o=1.12*s,K=[[1.28,.01,.01,-1.0,2],[1.12,.10,.14,-1.0,2.2],[.75,.145,.23,-1.0,2.3],[.35,.12,.19,-.98,2.2],[-.1,.05,.09,-.94,2],[-.34,.006,.01,-.92,2]];const sh=new Shell();tube(sh,K,6,30,24);for(let i=0;i<sh.p.length;i+=3)sh.p[i]+=o;body.p.push(...sh.p);body.n.push(...sh.n);body.u.push(...sh.u);
    body.grid((i,j)=>{const a=j*2*PI;return [(.95+.17*i)*s+cos(a)*.03,-.28-.62*i,.62+sin(a)*.12];},6,14,6,(i,j)=>[i,j],s<0);
    dark.grid((i,j)=>{const a=j*2*PI;return [o+(i-.5)*.13,-1.10+cos(a)*.19,.72+sin(a)*.19];},2,24,0,(i,j)=>[i,j]);
    for(let k=0;k<3;k++)dark.grid((i,j)=>{const a=j*2*PI;return [(.47+.10*i)*s+cos(a)*.035,-.17-.05*i+sin(a)*.05,1.42-k*.17-.10*i];},3,10,0,(i,j)=>[i,j],s<0);}
  wing(body,1.18,q=>.50+.55*Math.sqrt(max(0,1-q**2.2)),q=>-2.45-.52*q,_=>0,.10,7,1,true,.26);
  // pilot
  const pil=new Shell();pil.grid((i,j)=>{const a=j*2*PI,b=i*PI;return [sin(b)*cos(a)*.125,.74+cos(b)*.145,-.20+sin(b)*sin(a)*.14];},14,20,1,(i,j)=>[i,j]);pil.grid((i,j)=>{const a=j*2*PI,b=i*PI*.5;return [sin(b)*cos(a)*.23,.42+cos(b)*.15,-.22+sin(b)*sin(a)*.15];},8,20,2,(i,j)=>[i,j]);
  return{body:body.geo(),glass:glass.geo(),dark:dark.geo(),pilot:pil.geo()};}
