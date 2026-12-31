export const HEAD = /*glsl*/ `
precision highp float;
uniform vec3 uSun,uCam,uE; uniform float uT,uExp; uniform sampler2D tN,tS,tRo,tRoN,tGr,tF,tSky,tSkyB;
const float PI_=3.14159265;
vec3 sky(vec3 d){ float e=asin(clamp(d.y,0.,1.)); vec3 c=texture2D(tSky,vec2(fract(atan(d.x,d.z)/6.2831853),sqrt(e/1.5707963)*.994+.003)).rgb; c*=c; return 4.*c/(1.003-c); }
/* the same sky out of focus: what rough water and brushed metal mirror */
vec3 soft(vec3 d){ float e=asin(clamp(d.y,0.,1.)); vec3 c=texture2D(tSkyB,vec2(fract(atan(d.x,d.z)/6.2831853),sqrt(e/1.5707963)*.98+.01)).rgb; c*=c; return 4.*c/(1.003-c); }
/* air between the eye and a point: far things turn pale and bluish, warm toward the sun */
vec3 aerial(vec3 c,vec3 p){ vec3 d=p-uCam; float L=length(d); d/=max(L,.001); float k=exp(-min(max(uCam.y,0.),max(p.y,0.)+80.)/520.); float mu=dot(d,uSun); vec3 bR=vec3(.20,.42,.92)*1.15e-4,bM=vec3(1.75e-4)*k; vec3 ex=exp(-(bR+bM)*L); float g=1.5184-1.44*mu; vec3 s=uE*(bR*.0597*(1.+mu*mu)+bM*.03832/(g*sqrt(g)))/(bR+bM)*1.5+vec3(.57,.774,1.02); return c*ex+s*(1.-ex); }
vec3 enc(vec3 c){ c*=uExp; c=mat3(.8424790,.0423303,.0423757,.0784336,.8784686,.0784336,.0792237,.0791661,.8791430)*max(c,vec3(1e-9)); c=clamp((log2(c)+12.47393)/16.5,0.,1.); vec3 a=c*c,b=a*a; c=15.5*b*a-40.14*b*c+31.96*b-6.868*a*c+.4298*a+.1191*c-.00232;
 c=pow(max(c,vec3(0.)),vec3(1.27)); float l=dot(c,vec3(.2126,.7152,.0722)); c=mix(vec3(l),c,1.26); c=mix(c+vec3(-.006,.002,.016)*(1.-smoothstep(0.,.5,l)),c*vec3(1.030,1.005,.955),smoothstep(.25,.9,l));
 return clamp(mat3(1.19688,-.0528969,-.0529716,-.0980209,1.1519031,-.0980434,-.0990297,-.0989612,1.1510737)*c,0.,1.); }
float over(float g){ float a=(g-.5)*2.; return a<0.?-a*a*46.:a*a*14.; }
vec2 luv(vec2 p){ return (p+3072.)/6144.; }
uniform vec4 uPl[3];
/* shadows of planes low over what is under them */
float planes(vec2 p){ float k=1.; for(int i=0;i<3;i++){ if(uPl[i].w<.02) continue; vec2 q=p-uPl[i].xy; float a=uPl[i].z; vec2 l=vec2(q.x*cos(a)-q.y*sin(a),q.x*sin(a)+q.y*cos(a)); float d=min(max(abs(l.x)-3.9,abs(l.y-.2)-.7),max(abs(l.x)-.45,abs(l.y+.5)-3.)); k*=1.-.55*uPl[i].w*(1.-smoothstep(-.5,1.4,d)); } return k; }
float ggx(vec3 n,vec3 v,float r){ vec3 h=normalize(v+uSun); float a=r*r,a2=a*a,nh=max(dot(n,h),0.),nl=max(dot(n,uSun),0.),nv=max(dot(n,v),.02); float d=nh*nh*(a2-1.)+1.; float k=a*.5; return min(a2/(PI_*d*d)*nl/(nl*(1.-k)+k)/(nv*(1.-k)+k)*.25,60.); }
vec3 amb(vec3 n,float ao){ return (mix(vec3(.341,.363,.341),vec3(.72,1.08,1.62),n.y*.5+.5)*1.42+uE*.055*vec3(1.,.95,.8)*(1.-n.y))*ao; }
`;
const V = "varying vec3 vW;\n";
/** Islands, and with OWN the rocks in the sea. */
export const LAND_V = `${V}\n#ifdef OWN\nattribute vec3 aK; varying vec3 vN,vK;\n#endif\nvoid main(){ vW=position;\n#ifdef OWN\nvN=normal; vK=aK;\n#endif\ngl_Position=projectionMatrix*viewMatrix*vec4(position,1.); }`;
export const LAND_F = HEAD + V + /*glsl*/ `
#ifdef OWN
varying vec3 vN,vK;
#endif
void main(){ vec3 v=uCam-vW; float D=length(v); v/=D; vec3 p=vW; vec2 u=luv(p.xz); vec3 S=texture2D(tS,u).rgb; float hw=over(S.g);
#ifdef OWN
 vec3 n=normalize(vN); vec4 L=vec4(0.,0.,vK.x,vK.y); hw=vK.z;
#else
 if(hw<-1.6) discard;
 vec3 T=texture2D(tN,u).rgb; vec4 L=vec4(T,S.r); vec3 n; n.xz=T.rg*2.-1.; n.y=sqrt(max(.02,1.-dot(n.xz,n.xz))); n=normalize(n);
#endif
 float m1=texture2D(tF,p.xz/410.).r,m2=texture2D(tF,p.xz/73.+.3).r; vec3 w=pow(abs(n),vec3(4.)); w.y*=.6; vec2 q=w.x>w.z?p.zy:p.xy; float sd=clamp((max(w.x,w.z)-min(w.x,w.z))/(w.x+w.z+.001)*4.,0.,1.); vec2 q2=w.x>w.z?p.xy:p.zy;
#if Q>1
 vec3 rock=mix(mix(texture2D(tRo,q2/14.).rgb,texture2D(tRo,q/14.).rgb,.5+.5*sd),texture2D(tRo,q/67.+.3).rgb,.45); rock=mix(rock,texture2D(tRo,q/4.1).rgb,.28*exp(-D/200.));
#elif Q>0
 vec3 rock=mix(texture2D(tRo,q/14.).rgb,texture2D(tRo,q/67.+.3).rgb,.45);
#else
 vec3 rock=texture2D(tRo,q/22.).rgb;
#endif
 rock*=.80+.5*m1; float bd=sin((p.y+m1*26.+m2*5.)*.42)*.5+.5; rock*=mix(vec3(.72,.70,.70),vec3(1.16,1.06,.95),smoothstep(.25,.75,bd));
 vec3 gr=texture2D(tGr,p.xz/21.).rgb*(.75+.6*m1); { /* emerald: wet grass and forest seen from afar */ float fo=smoothstep(.38,.62,m1*.6+m2*.55); gr=mix(gr*vec3(.78,1.10,.62),vec3(.030,.062,.018)*(.6+.9*texture2D(tF,p.xz/19.).g),fo*smoothstep(30.,220.,D)*.85+.12); }
 float sl=n.y+(m2-.5)*.22; float g=smoothstep(.50,.66,sl)*smoothstep(.8,3.5,hw+m2*2.);
#ifdef OWN
 g=smoothstep(.72,.9,sl)*smoothstep(7.,12.,hw);
#endif
 vec3 al=mix(rock,gr,g); al=mix(al,al*vec3(.70,.66,.58),smoothstep(.80,.45,L.b)*(1.-g)*.6);
 float bs=smoothstep(.74,.88,n.y)*(1.-smoothstep(1.,2.6,hw+m2*1.6)); al=mix(al,vec3(.43,.37,.27),bs); float wet=1.-smoothstep(.6,2.6,hw+(m2-.5)*1.6); al*=mix(1.,.42,wet);
#if Q>0
 vec3 b=texture2D(tRoN,q/14.).rgb-.5+(texture2D(tRoN,q/67.+.3).rgb-.5)*1.4; vec3 bump=(w.x>w.z?vec3(0.,b.y,b.x):vec3(b.x,b.y,0.))*2.4*(1.-g)*(1.-bs*.7); n=normalize(n+bump/(1.+D/900.));
#endif
 float nl=max(dot(n,uSun),0.); vec3 E=uE; float sh=L.a*planes(p.xz); vec3 col=al*(E*nl*sh/PI_+amb(n,L.b)/PI_*1.6);
#if Q>0
 col+=ggx(n,v,mix(mix(.82,.95,g),.42,wet))*.05*E*sh;
#endif
 gl_FragColor=vec4(enc(aerial(col,vW)),1.); }`;
/* One water for sea and river. With RIV the surface follows the river: aF is metres downstream, metres from the middle, how steep it falls, how much it churns; aH the way it flows, its murk and its speed. */
export const WATER_V = `uniform vec3 uCam; uniform float uT; ${V}
#ifdef RIV
attribute vec4 aF,aH; varying vec4 vF,vH;
#endif
vec3 gw(vec2 p,vec2 d,float L,float a){ float k=6.2832/L,f=k*dot(d,p)-sqrt(9.81*k)*uT; return vec3(d.x*a*cos(f),a*sin(f),d.y*a*cos(f)); }
void main(){ vec3 p=position;
#ifdef RIV
 vF=aF; vH=aH;
#if Q>0
 p.y+=(sin(aF.x*.21-uT*1.9+aF.y*.13)*.09+sin(aF.x*.37-uT*2.7-aF.y*.31)*.06)*(1.+3.*aF.w)*(1.-min(1.,aF.z*2.));
#endif
#else
 p.xz+=uCam.xz;
#if Q>0
 float fd=exp(-length(position.xz)/420.)*.7; p+=(gw(p.xz,vec2(.86,.51),31.,.26)+gw(p.xz,vec2(.98,-.20),17.3,.15)+gw(p.xz,vec2(.55,.83),9.1,.075)+gw(p.xz,vec2(.90,.43),53.,.24))*fd;
#endif
#endif
 vW=p; gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }`;
/** waves.jpg: rg the slope of the waves, b their height; along v is the way they travel. foam.jpg: r light bent through waves, g a lace of bubbles, b wide soft patches. */
const WAVES = /*glsl*/ `
uniform sampler2D tW,tC; uniform vec4 uDi[4];
vec3 wv(vec2 u){ vec3 t=texture2D(tW,u).rgb; return vec3((t.rg-.5)*6.4,(t.b-.5)*6.5); }
/* one layer of waves, turned by an angle (c,s) so that no two layers repeat together: slope xy, height z */
vec3 lay(vec2 f,float L,vec2 r,float go){ vec3 w=wv(vec2(f.x*r.x-f.y*r.y,f.x*r.y+f.y*r.x+go)/L); return vec3(w.x*r.x+w.y*r.y,-w.x*r.y+w.y*r.x,w.z); }
/* the V that anything moving in the water draws behind it. o: place, heading, strength */
vec2 wake(vec2 p,vec4 o){ vec2 q=p-o.xy; if(o.w<.01||dot(q,q)>4900.) return vec2(0.); float c=cos(o.z),k=sin(o.z),b=-(q.x*k+q.y*c),w=q.x*c-q.y*k,aw=abs(w); if(b<-2.) return vec2(0.); float bb=max(b,0.),arm=.5+bb*.33,wd=.55+bb*.07,e=(aw-arm)/wd,A=exp(-e*e*.55)*exp(-bb/(4.+24.*o.w))*smoothstep(-2.,.5,b);
 vec2 sd=vec2(c,-k)*sign(w),fw=vec2(k,c); float T=exp(-aw*aw/(arm*arm+.3))*exp(-bb/(3.+11.*o.w))*smoothstep(0.,2.,b); return o.w*((sd*.92+fw*.38)*A*cos(e*3.1)*.62+fw*T*sin(b*1.7)*.22); }
vec2 stir(vec2 p){ vec2 s=wake(p,uDi[0])+wake(p,uDi[1]);
#if Q>0
 s+=wake(p,uDi[2])+wake(p,uDi[3]);
#endif
 return s; }
`;
export const WATER_F = HEAD + V + WAVES + /*glsl*/ `
#ifdef RIV
varying vec4 vF,vH;
#endif
/* open water: a long swell, chop across it, ripples close by */
vec3 open(vec2 p,float D){ vec3 a=lay(p,74.,vec2(.80,.60),-uT*3.4)*vec3(.055,.055,1.),b=lay(p,27.,vec2(.98,-.20),-uT*2.6)*vec3(.075,.075,.6)*(.25+.75*exp(-D/620.)),c=lay(p,8.7,vec2(.45,.89),-uT*1.7)*vec3(.085,.085,.3)*exp(-D/190.); vec3 w=a+b+c;
#if Q>1
 w+=lay(p,2.7,vec2(-.6,.8),-uT*.9)*vec3(.07,.07,.1)*exp(-D/90.);
#endif
 return w; }
void main(){ vec3 v=uCam-vW; float D=length(v); v/=D; vec2 p=vW.xz,f=p; float fall=0.,churn=0.,go=0.,se=1.,mu=0.; vec3 w; vec2 s;
#ifdef RIV
 fall=vF.z; churn=vF.w; f=vF.yx; go=-uT*vH.w; se=clamp(vH.z-1.,0.,1.); mu=min(vH.z,1.);
 /* the current carries every layer; small waves run ahead of it, some of them across */
 vec3 a=lay(f,46.,vec2(.985,.174),go*1.08)*vec3(.060,.060,1.),b=lay(f+7.,18.,vec2(.80,-.60),go*.96)*vec3(.080,.080,.7)*(.25+.75*exp(-D/520.)),c3=lay(f,6.3,vec2(.86,.51),go*1.22)*vec3(.090,.090,.4)*exp(-D/170.);
 w=a+b+c3;
#if Q>1
 w+=lay(f,2.1,vec2(.62,-.78),go*1.3)*vec3(.075,.075,.15)*exp(-D/80.);
#endif
 w.xy*=(1.+1.9*churn)*mix(1.,.72,mu); s=vec2(w.x*vH.y+w.y*vH.x,-w.x*vH.x+w.y*vH.y);
 if(se>.002){ vec3 o=open(p,D); s=mix(s,o.xy,se); w.z=mix(w.z,o.z,se); }
#else
 w=open(p,D); s=w.xy;
#endif
 vec2 st0=stir(p); s+=st0;
 vec3 patchy=texture2D(tC,p/310.).rgb; float wide=1.-exp(-D/420.); s*=(.72+.56*patchy.b)*mix(1.,.42,wide); vec3 n=normalize(vec3(-s.x,1.,-s.y)); float ro=mix(.09,.33,wide),nv=max(dot(n,v),.0);
 /* rough water far away mirrors less than a flat sheet would */
 float Fq=.02+.98*pow(1.-nv,5.)*mix(.92,.52,wide); vec3 r=reflect(-v,n); r.y=abs(r.y)+.02; r=normalize(r);
 bool in_=abs(p.x)<3067.&&abs(p.y)<3067.; vec3 S=in_?texture2D(tS,luv(p)).rgb:vec3(1.,0.,0.); vec3 rf=mix(sky(r),soft(r),smoothstep(.10,.22,ro)*.7+.3);
 { /* cliffs and trees in the water: a few steps along the mirrored ray through the height picture. What each step finds is laid under what is nearer, so the edge of a cliff is soft and has no holes */
 float still=.025+.10*exp(-D/60.); vec3 rr=reflect(-v,normalize(vec3(n.x*still,1.,n.z*still))); rr=normalize(vec3(rr.x,abs(rr.y)+.015,rr.z)); float got=0.; vec3 seen=vec3(0.);
#if Q>0
 float t=10.; for(int i=0;i<10;i++){
#else
 float t=20.; for(int i=0;i<4;i++){
#endif
  vec2 q=p+rr.xz*t; if(abs(q.x)>3060.||abs(q.y)>3060.||got>.96) break; float h=texture2D(tS,luv(q)).b*460.,y=vW.y+rr.y*t,k=(1.-got)*smoothstep(-.10,.16,(h-y)/(8.+t*.42))*smoothstep(vW.y+.5,vW.y+5.,h);
  if(k>.02){ vec3 L=texture2D(tN,luv(q)).rgb; float sh=texture2D(tS,luv(q)).r,nn=dot(L.xy*2.-1.,L.xy*2.-1.); vec3 hn=normalize(vec3(L.x*2.-1.,.5,L.y*2.-1.)); vec3 c=mix(vec3(.13,.11,.08),vec3(.05,.085,.03),smoothstep(.55,.8,1.-nn))*(uE*max(dot(hn,uSun),0.)*sh/PI_+amb(hn,L.b)*.5); seen+=k*aerial(c,vec3(q.x,y,q.y)); got+=k; }
#if Q>0
  t*=1.5; }
#else
  t*=2.5; }
#endif
 rf=rf*(1.-got)+seen; }
 float dp=max(0.,-over(S.g)); float sh=S.r*planes(p); vec3 E=uE; float pth=dp*(1.+1./max(.35,v.y+.3));
 /* what the water swallows and what it gives back: clear green in the gorge, tea with milk in the jungle, blue green at the sea */
 vec3 sig=mix(mix(vec3(.40,.082,.100),vec3(.36,.19,.40),mu),vec3(.300,.068,.070),se),sca=mix(mix(vec3(.0036,.0215,.0175),vec3(.0190,.0265,.0110),mu),vec3(.0035,.0285,.0350),se); sca*=.62+.85*patchy.b; 
 vec3 ab=exp(-pth*sig),lit=E*sh*uSun.y/PI_+vec3(.5625,.825,1.2)*mix(.45,1.,S.r*.5+.5);
 /* the bed, bent by the waves: gravel and sand, with the net of light that the surface throws on it */
 vec3 bed=vec3(.30,.27,.19);
 if(dp<9.){ vec2 q=p-v.xz/(v.y+.55)*dp*.55+n.xz*min(dp,3.)*1.3; vec3 gv=texture2D(tRo,q/7.).rgb; bed=mix(gv*vec3(1.35,1.25,1.),vec3(.40,.345,.235)*(.72+.6*gv.g*2.),.45+.35*texture2D(tC,q/61.).b); bed*=mix(.85,.62,smoothstep(0.,3.,dp));
#if Q>0
  float ca=min(texture2D(tC,q/8.3+vec2(.013,.021)*uT).r,texture2D(tC,q.yx/9.7+vec2(-.018,.011)*uT).r); bed*=.80+3.2*ca*ca*S.r*exp(-dp*.16)*exp(-D/170.)*smoothstep(.1,.7,dp)+.2;
#endif
 }
 /* light that has gone through a crest toward you */
 float thru=max(0.,w.z*.5+.35)*pow(max(0.,dot(-v,normalize(vec3(uSun.x,.15,uSun.z)))),3.)*S.r;
 vec3 body=mix(sca*lit*1.75,bed*lit*.66,ab)+sca*lit*exp(-dp*.12)*(1.-ab)*.9+sca*E*thru*1.6+sca*lit*clamp(w.z,-1.5,2.5)*.22;
 vec3 c=mix(body,rf,Fq); c+=min(ggx(n,v,max(.13,ro)),7.)*(.02+.98*pow(1.-max(dot(normalize(v+uSun),v),0.),5.))*E*sh*.85;
 /* foam: how much there is, laid over a lace of bubbles, so that it breaks up instead of fading */
 vec2 g=f+vec2(0.,go); float la=texture2D(tC,g/5.7+s*.05).g; la=mix(la,texture2D(tC,g.yx/13.1+.37).g,.42); float A,fa=0.,st=0.;
#ifdef RIV
 float str=texture2D(tC,g/vec2(23.,96.)).b; A=smoothstep(.50,.0,dp+str*.55-.14)*.66; A+=churn*(smoothstep(.34,.80,str)*.95+smoothstep(.6,2.2,w.z)*.55)+smoothstep(1.9,3.4,w.z)*(.05+churn*.5);
 fa=smoothstep(.12,.55,fall); if(fa>.001) st=texture2D(tF,vec2(vF.y/26.,(vF.x-uT*13.)/90.)).r*.42+texture2D(tF,vec2(vF.y/9.,(vF.x-uT*17.)/52.)).g*.34+texture2D(tF,vec2(vF.y/2.6,(vF.x-uT*23.)/30.)).b*.30;
#else
 float sw=sin(dp*2.1-uT*1.1+patchy.b*9.)*.5+.5; A=smoothstep(2.4,.0,dp-.1)*(.35+.4*sw)+smoothstep(2.1,3.4,w.z)*.22*step(2.,dp);
#endif
 A+=min(.5,length(st0)*.75); float fo=clamp((A+la-1.)*2.1,0.,1.);
#ifdef RIV
 fo=mix(fo,smoothstep(.30,.78,st+.05),fa); c=mix(c,(vec3(.10,.17,.16)+.16*st)*(E*max(sh,.25)*.16+vec3(.41,.58,.77)*.8),fa);
#endif
 c=mix(c,vec3(.78,.83,.85)*(.80+.25*la)*(E*sh*.21*(.8+.4*max(dot(n,uSun),0.))+vec3(.41,.58,.77)),fo*.86);
 gl_FragColor=vec4(enc(aerial(c,vW)),1.); }`;
/** White water down a cliff: a strip that lies on the rock. */
export const STREAM_V = `attribute vec2 aF; ${V} varying vec2 vF; void main(){ vF=aF; vW=position; gl_Position=projectionMatrix*viewMatrix*vec4(position,1.); }`;
export const STREAM_F = HEAD + V + "varying vec2 vF; void main(){ float e=1.-abs(vF.y); float a=texture2D(tF,vec2(vF.y*.7+.3,(vF.x-uT*17.)/60.)).r*.6+texture2D(tF,vec2(vF.y*1.9,(vF.x-uT*22.)/31.)).b*.6; a=smoothstep(.34,.70,a+e*.45-.12)*smoothstep(0.,.25,e); float sh=texture2D(tS,luv(vW.xz)).r; vec3 c=vec3(.78,.83,.86)*(uE*(sh*.8+.1)*.21+vec3(.41,.58,.77)); gl_FragColor=vec4(enc(aerial(c,vW)),a*.92); }";
/** Mist under a waterfall: soft puffs that rise and drift, moved by the graphics chip alone. */
export const MIST_V = "attribute vec4 aS; uniform float uT,uH; varying float vA; varying vec3 vW; void main(){ float k=fract(aS.w+uT*(.055+.03*aS.x)); vec3 p=position+vec3((aS.x-.5)*50.*(.4+k),k*aS.y*52.,(aS.z-.5)*50.*(.4+k)); vW=p; vA=smoothstep(0.,.18,k)*(1.-k)*(1.-k); vec4 m=viewMatrix*vec4(p,1.); gl_Position=projectionMatrix*m; gl_PointSize=min(uH*(16.+34.*k)/max(6.,-m.z),340.); }";
export const MIST_F = HEAD + "varying float vA; varying vec3 vW; void main(){ vec2 q=gl_PointCoord-.5; float r=length(q)*2.; float n=texture2D(tF,q*.35+vA+.2).r; vec3 c=vec3(.85,.9,.92)*(uE*.17+vec3(.41,.58,.77)); gl_FragColor=vec4(enc(aerial(c,vW)),(1.-smoothstep(.15,1.,r+n*.35-.15))*(1.-smoothstep(.55,1.,r))*vA*.40); }";
/** Foam that stays on the water for a moment: wakes, rings of a splash, the boil above a shark. */
/** aK 0: a strip of wake. 1: a ring that spreads. 2: water that boils. 3: water that parts around a rock or a float, for as long as it stands there. */
export const FOAM_V = "attribute vec4 aP,aQ; attribute float aK; uniform float uT; varying vec2 vQ; varying vec3 vW; varying vec2 vA; void main(){ bool on=aK>2.5; float k=on?0.:clamp((uT-aQ.z)/aQ.w,0.,1.); vA=vec2(k>=1.||aQ.w<=0.?0.:k,aK); float g=on?1.:aK<.5?1.+k*1.5:.25+pow(k,.55); vec2 l=vec2(position.x*aQ.x*g,position.z*(aK<.5||on?aQ.y:aQ.x*g)+(on?aQ.y*.68:0.)); float c=cos(aP.w),s=sin(aP.w); vQ=vec2(position.x,position.z); vec3 p=vec3(l.x*c+l.y*s,.10,-l.x*s+l.y*c)+aP.xyz; vW=p; vec4 m=viewMatrix*vec4(p,1.); float d=length(m.xyz); m.xyz*=1.-min(.5,(on?.5:2.2)/d); gl_Position=(k>=1.||aQ.w<=0.||(on&&d>900.))?vec4(9.):projectionMatrix*m; }";
export const FOAM_F = HEAD + "uniform sampler2D tC; varying vec2 vQ,vA; varying vec3 vW; void main(){ float a,r=length(vQ); vec2 q=vW.xz; if(vA.y>2.5) q=vec2(vQ.x*3.,vQ.y*7.-uT*2.6); float la=mix(texture2D(tC,q/4.3).g,texture2D(tC,q.yx/11.).g,.4); if(vA.y<.5){ float e=1.-abs(vQ.x); a=smoothstep(.0,.35,e)*(.55+.45*smoothstep(.25,.95,abs(vQ.x)+.1))*(1.-smoothstep(.6,1.,abs(vQ.y))); } else if(vA.y<1.5) a=smoothstep(1.,.84,r)*smoothstep(.45-.3*vA.x,.9,r)+(1.-smoothstep(.0,.8,r))*.7*(1.-vA.x); else if(vA.y<2.5) a=(1.-smoothstep(.25,1.,r))*(.74+.26*sin(r*13.-uT*11.)); else { float b=(vQ.y+.68)/1.68,w=abs(vQ.x); vec2 o=vec2(vQ.x*1.7,(vQ.y+.68)*3.4); a=(1.-smoothstep(.55,1.15,length(o)))*.75; a=max(a,(1.-smoothstep(.0,.34,abs(w-(.34+.36*b))))*smoothstep(0.,.12,b)*(1.-b)*.72); a=max(a,(1.-smoothstep(0.,.5,w))*smoothstep(0.,.1,b)*(1.-b)*(1.-b)*.55); a*=1.-smoothstep(.86,1.,max(w,abs(vQ.y))); } float fo=clamp((a*(1.-vA.x*.55)+la-1.)*2.2,0.,1.)*(1.-vA.x)*smoothstep(0.,.06,a); vec3 c=vec3(.82,.86,.88)*(uE*.19+vec3(.41,.58,.77)); gl_FragColor=vec4(enc(aerial(c,vW)),fo*.92); }";
/** A shark: grey above, pale below, wet; its body bends from side to side, most at the tail. */
export const SHARK_V = "attribute vec2 aC; uniform float uT; uniform vec2 uWag; varying vec3 vW,vN; varying vec2 vC; varying float vZ; void main(){ vec3 p=position; vZ=p.z; float b=clamp((2.6-p.z)/6.4,0.,1.); float a=uWag.x*b*b*sin(uT*uWag.y-p.z*.7); float da=uWag.x*(2.*b*(-1./6.4)*sin(uT*uWag.y-p.z*.7)-.7*b*b*cos(uT*uWag.y-p.z*.7)); p.x+=a; vec3 n=normalize(vec3(normal.x,normal.y,normal.z-normal.x*da)); vC=aC; vec4 w=modelMatrix*vec4(p,1.); vW=w.xyz; vN=mat3(modelMatrix)*n; gl_Position=projectionMatrix*viewMatrix*w; }";
export const SHARK_F = HEAD + "varying vec3 vW,vN; varying vec2 vC; varying float vZ; void main(){ vec3 n=normalize(vN),v=normalize(uCam-vW); if(!gl_FrontFacing) n=-n; float m=texture2D(tF,vec2(vZ,vC.x*3.)*.31).r; vec3 al=mix(vec3(.40,.40,.37),vec3(.070,.078,.080),smoothstep(-.30,.12,vC.x+(m-.5)*.26)); al*=.62+.76*m; if(vC.y>.5&&vC.y<1.5){ float g=0.; for(int i=0;i<5;i++) g=max(g,1.-smoothstep(.012,.035,abs(vZ-(1.62-float(i)*.13)-vC.x*.08))); al*=1.-.7*g*smoothstep(.65,.45,abs(vC.x)); } if(vC.y>1.5&&vC.y<2.5) al=vec3(.006); if(vC.y>2.5&&vC.y<3.5) al=vec3(.10,.020,.018); if(vC.y>3.5) al=vec3(.75,.72,.62); vec3 c=al*(uE*max(dot(n,uSun)*.9+.1,0.)/PI_+amb(n,.95)/PI_*1.6); float F=.02+.16*pow(1.-max(dot(n,v),0.),4.); c+=soft(normalize(reflect(-v,n)*vec3(1.,.4,1.)+vec3(0.,.6,0.)))*F*.6+min(ggx(n,v,.42),3.)*.022*uE; gl_FragColor=vec4(enc(aerial(c,vW)),1.); }";
/** The part of a shark that is under water, painted where the eye sees it through the surface. It takes the depth of the surface, so planes, rocks and banks in front still hide it; the water takes its colour away with every metre. */
export const DEEP_V = "attribute vec2 aC; uniform float uT,uW; uniform vec3 uCam; uniform vec2 uWag; varying vec3 vW,vN; varying vec2 vC; varying float vZ,vD; void main(){ vec3 p=position; vZ=p.z; float b=clamp((2.6-p.z)/6.4,0.,1.); p.x+=uWag.x*b*b*sin(uT*uWag.y-p.z*.7); vC=aC; vec4 w=modelMatrix*vec4(p,1.); vD=uW-w.y; float d=max(vD,0.); w.xz+=vec2(sin(uT*3.1+w.z*1.9),sin(uT*2.7+w.x*2.3))*.09*min(d,1.6); w.y=uW-vD*.76; vW=w.xyz; vN=mat3(modelMatrix)*normal; vec3 e=w.xyz-uCam; float k=min(1.,(uCam.y-uW)/max(.05,uCam.y-w.y)),l=length(e)*k; vec4 s=projectionMatrix*viewMatrix*vec4(uCam+e*k*(1.-min(.4,(.9+l*.012)/l)),1.); gl_Position=projectionMatrix*viewMatrix*w; float z=s.z/s.w; gl_Position.z=(z+(gl_Position.z/gl_Position.w-z)*.03)*gl_Position.w; }";
export const DEEP_F = HEAD + "uniform vec3 uSca,uSig; varying vec3 vW,vN; varying vec2 vC; varying float vZ,vD; uniform sampler2D tC; void main(){ if(vD<-.02) discard; vec3 v=normalize(uCam-vW),n=normalize(vN); if(!gl_FrontFacing) n=-n; float m=texture2D(tF,vec2(vZ,vC.x*3.)*.31).r,sh=texture2D(tS,luv(vW.xz)).r,d=max(vD,0.),pth=d*(1.+1./max(.35,v.y+.3)); vec3 al=mix(vec3(.30,.31,.28),vec3(.030,.036,.038),smoothstep(-.30,.12,vC.x+(m-.5)*.26)); float ca=min(texture2D(tC,vW.xz/8.3+vec2(.013,.021)*uT).r,texture2D(tC,vW.zx/9.7+vec2(-.018,.011)*uT).r); vec3 lit=uE*sh*(max(n.y,0.)*.75+.12)*(.75+2.2*ca*ca)/PI_+vec3(.5625,.825,1.2)*(.5+.5*n.y); vec3 c=mix(uSca*(uE*sh*uSun.y/PI_+vec3(.45,.66,.96))*1.75,al*lit,exp(-pth*uSig*.8)); float F=pow(1.-max(v.y,0.),5.); gl_FragColor=vec4(enc(aerial(c,vW)),(1.-F)*exp(-max(0.,pth-1.5)*.10)*smoothstep(-.02,.10,vD)*.93); }";
export const DOME_V = "varying vec3 d; void main(){ d=position; vec4 p=projectionMatrix*mat4(mat3(viewMatrix))*vec4(position*1000.,1.); gl_Position=p.xyww; }";
export const DOME_F = HEAD + "varying vec3 d; void main(){ vec3 r=normalize(d); vec3 c=sky(vec3(r.x,max(r.y,0.),r.z)); float mu=dot(r,uSun); c+=uE*(smoothstep(.99985,.99996,mu)*300.+pow(max(mu,0.),700.)*2.); gl_FragColor=vec4(enc(min(c,vec3(400.))),1.); }";
/** Things with their own colour at each point: boats, a lighthouse, pylons, balloons, trees. */
export const PROP_V = `attribute vec3 color; ${V} varying vec3 vN,vC; varying float vG;
#ifdef INST
attribute vec4 aP; attribute float aG;
#endif
void main(){ vec3 p=position,n=normal; vG=0.;
#ifdef INST
 float c=cos(aP.w),s=sin(aP.w); p=vec3(p.x*c+p.z*s,p.y,-p.x*s+p.z*c)+aP.xyz; n=vec3(n.x*c+n.z*s,n.y,-n.x*s+n.z*c); vG=aG;
#endif
 vW=p; vN=n; vC=color; gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }`;
export const PROP_F = HEAD + V + "varying vec3 vN,vC; varying float vG; void main(){ vec3 n=normalize(vN); if(!gl_FrontFacing) n=-n; vec3 v=normalize(uCam-vW); float sh=1.; vec3 c=vC*vC; c*=.88+.24*texture2D(tF,vec2(vW.x+vW.z,vW.y)*.11).r; float nl=max(dot(n,uSun)*.85+.15,0.); vec3 col=c*(uE*nl*sh/PI_+amb(n,.9)/PI_*1.6)+c*uE*.03; col+=ggx(n,v,.55)*.05*uE; col+=c*vG*2.6; gl_FragColor=vec4(enc(aerial(col,vW)),1.); }";
export const TREE_V = `attribute vec4 aP; attribute float aS; ${V} varying vec3 vN; varying vec3 vC; void main(){ float c=cos(aS*40.),s=sin(aS*40.); vec3 p=position; p=vec3(p.x*c+p.z*s,p.y,-p.x*s+p.z*c); vN=normalize(p+vec3(0.,.2,0.)); vW=p*vec3(aP.w,aP.w*(.75+.5*aS),aP.w)+aP.xyz; vC=mix(vec3(.030,.050,.016),vec3(.085,.105,.032),aS)*(.55+.45*position.y); gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.); }`;
export const TREE_F = HEAD + V + "varying vec3 vN,vC; void main(){ float sh=texture2D(tS,luv(vW.xz)).r; vec3 q=vW/7.; vec3 w=abs(vN); w/=w.x+w.y+w.z; float f=texture2D(tF,q.zy).b*w.x+texture2D(tF,q.xz).b*w.y+texture2D(tF,q.xy).b*w.z, g=texture2D(tF,q.xz*.31+q.y*.2).g; if(w.y<.55&&f<.16) discard; vec3 n=normalize(vN+(f-.5)*vec3(1.3,.9,-1.1)+(texture2D(tRoN,vW.xy/3.).rgb-.5)*1.2); vec3 col=vC*(.35+1.25*f)*(.7+.6*g)*(uE*(max(dot(n,uSun),0.)*.85+.12)*sh/PI_+amb(n,.75)/PI_*1.4); gl_FragColor=vec4(enc(aerial(col,vW)),1.); }";
/** Near trees: leaf clusters on cards around the crown, lit as one round crown; aL: 0 leaves, 1 palm frond, 2 trunk, 3 palm trunk; aO is how open to the sky it is. */
export const LEAF_V = `attribute vec4 aP; attribute float aS; attribute vec3 aL; attribute vec3 normal2; ${V} varying vec3 vN,vC; varying vec4 vL; void main(){ float c=cos(aS*40.),s=sin(aS*40.); vec3 p=position; float wi=sin(uT*1.7+aS*30.+p.y*2.)*.022*max(0.,p.y); p.x+=wi; p=vec3(p.x*c+p.z*s,p.y,-p.x*s+p.z*c); vec3 n=normal2; vN=vec3(n.x*c+n.z*s,n.y,-n.x*s+n.z*c); vW=p*vec3(aP.w,aP.w*(.8+.4*aS),aP.w)+aP.xyz; vL=vec4(uv,aL.x,aL.y); vC=mix(vec3(.036,.062,.016),vec3(.100,.118,.034),fract(aS*7.3+aL.z)); if(aL.x>1.5) vC=vec3(.115,.090,.066); gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.); }`.replace("attribute vec4 aP", "uniform float uT; attribute vec4 aP");
export const LEAF_F = HEAD + V + "uniform sampler2D tL; varying vec3 vN,vC; varying vec4 vL; void main(){ float sh=texture2D(tS,luv(vW.xz)).r,t=.6; if(vL.z<1.5){ vec3 l=texture2D(tL,vL.xy).rgb; if(l.g<.42) discard; t=l.r; } else t=.35+.4*texture2D(tF,vL.xy*vec2(1.,4.)).b; vec3 n=normalize(vN),v=normalize(uCam-vW); float d=dot(n,uSun),thin=vL.z<1.5?1.:0.; vec3 al=vC*(.40+1.55*t); vec3 c=al*(uE*(max(d,0.)*.80+thin*.20*max(0.,dot(-v,uSun)*.5+.6))*sh*mix(.35,1.,vL.w)/PI_+amb(n,vL.w)/PI_*1.35); c+=thin*sh*uE*.010*pow(max(0.,dot(reflect(-v,n),uSun)),6.)*t; gl_FragColor=vec4(enc(aerial(c,vW)),1.); }";
