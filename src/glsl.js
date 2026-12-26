import { ShaderChunk } from 'three';
export const S = .655;                                   // metres per room unit (camera height of the main photo)
export const noise = `
float h31(vec3 p){p=fract(p*.1031);p+=dot(p,p.zyx+31.32);return fract((p.x+p.y)*p.z);}
float n3(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(mix(h31(i),h31(i+vec3(1,0,0)),f.x),mix(h31(i+vec3(0,1,0)),h31(i+vec3(1,1,0)),f.x),f.y),mix(mix(h31(i+vec3(0,0,1)),h31(i+vec3(1,0,1)),f.x),mix(h31(i+vec3(0,1,1)),h31(i+vec3(1,1,1)),f.x),f.y),f.z);}
float fbm(vec3 p){return n3(p)*.5+n3(p*2.03+7.)*.27+n3(p*4.1+3.)*.15+n3(p*8.3)*.08;}`;
export const lm = `vec3 lmDecode(vec3 e){vec3 c=pow(min(e,vec3(.993)),vec3(2.2));return c/(1.-c);}`;
// marbled 60 cm tiles with thin grey joints; p in metres (x right, z towards the viewer)
export const tile = `
vec4 tileCol(vec3 p){vec2 q=vec2(p.x/${S}+1.18,-p.z/${S}-.697)/.915;vec2 f=abs(fract(q)-.5),w=fwidth(q);vec2 d=(.5-f)*${(.915 * S).toFixed(4)};vec2 a=w*${(.915 * S).toFixed(4)};
  float line=max(1.-smoothstep(.0009,.0011+a.x,d.x),1.-smoothstep(.0009,.0011+a.y,d.y))*min(1.,.0022/max(max(a.x,a.y),.0011)+.25);
  vec3 id=vec3(floor(q),0.);float m=fbm(p*vec3(5.,5.,5.)+id*3.7+1.6*fbm(p*3.+id));
  vec3 c=mix(vec3(.597,.558,.485),vec3(.651,.610,.533),smoothstep(.36,.66,m));c*=.985+.03*h31(id+2.);return vec4(mix(c,vec3(.156,.144,.122),line),line);}`;
// the room as a box, so that reflections sit where they belong
const env = ShaderChunk.envmap_physical_pars_fragment.replace('reflectVec = transformDirectionByInverseViewMatrix( reflectVec, viewMatrix );',
  `reflectVec = transformDirectionByInverseViewMatrix( reflectVec, viewMatrix );
   {vec3 lo=vec3(-3.,0.,-3.2)*${S},hi=vec3(.45,4.42,1.2)*${S};vec3 wp=clamp(vWp,lo+.01,hi-.01);vec3 a=(hi-wp)/reflectVec,b=(lo-wp)/reflectVec,m=max(a,b);reflectVec=normalize(wp+reflectVec*min(m.x,min(m.y,m.z))-envAt);}`);
if (env === ShaderChunk.envmap_physical_pars_fragment) console.error('reflection patch did not fit this three version');
export const envPars = env;
export const sway = `
uniform float time;
vec3 swayCloth(vec3 p,float top,float len,float amp,float x0,float x1){float a=pow(clamp((top-p.y)/len,0.,1.),1.35)*smoothstep(x0,x1,p.x);
  float g=.5+.32*sin(time*.31)+.18*sin(time*.77+1.3);
  float w=sin(time*1.15+p.x*3.2-p.y*2.1)*.5+sin(time*1.9+p.x*6.5-p.y*3.4+1.)*.22+sin(time*3.1+p.x*11.-p.y*5.)*.07;
  p.z+=amp*a*(g*.9+w*(.35+g));p.x+=amp*a*.42*(sin(time*.8-p.y*2.6)*.7+g*.6);p.y+=amp*a*a*g*.16;return p;}`;
