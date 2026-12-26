import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import LocomotiveScroll from 'locomotive-scroll';
import * as G from './glsl.js';
import { sound } from './sound.js';
gsap.registerPlugin(ScrollTrigger);
const $ = s => document.querySelector(s), S = G.S, Q = new URLSearchParams(location.search);
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches, small = Math.min(screen.width, screen.height) < 600;
const V = (x, y, z) => new THREE.Vector3(x * S, z * S, -y * S);      // room units (z up) -> metres (y up)

const audio = sound($('#snd'), $('#gate'));
// ---------- renderer
const renderer = new THREE.WebGLRenderer({ canvas: $('#view'), antialias: false, alpha: false, powerPreference: 'high-performance', stencil: false, depth: false });
renderer.toneMapping = THREE.NoToneMapping; renderer.info.autoReset = false;
const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(60, 1, .03, 60); cam.layers.enable(1);
const time = { value: 0 }, envAt = { value: V(-.6, .3, 1.7) };
const lost = () => { $('#view').style.background = 'url(poster.webp) center/cover'; };
$('#view').addEventListener('webglcontextlost', e => { e.preventDefault(); location.reload(); }, { once: true });

// ---------- files
const TL = new THREE.TextureLoader(), aniso = Math.min(16, renderer.capabilities.getMaxAnisotropy());
const tex = (f, o = {}) => TL.loadAsync('a/' + f).then(t => { t.flipY = o.flip ?? false; t.colorSpace = o.data ? THREE.NoColorSpace : THREE.SRGBColorSpace; t.wrapS = t.wrapT = o.wrap ?? THREE.ClampToEdgeWrapping; t.anisotropy = o.data ? 1 : aniso; if (o.nomip) { t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; } return t; });
const draco = new DRACOLoader().setDecoderPath('draco/'), gltf = new GLTFLoader().setDRACOLoader(draco), R = THREE.RepeatWrapping, MR = THREE.MirroredRepeatWrapping;
const LMS = ['floor', 'shell', 'big', 'near', 'far', 'cloth', 'paint', 'far_plant'], sfx = small ? '_s' : '';
const load = async o => Object.fromEntries(await Promise.all(Object.entries(o).map(async ([k, p]) => [k, await p])));
const T = await load({
  room: gltf.loadAsync('a/room.glb'), mor: gltf.loadAsync('a/mor.glb'), look: fetch('a/look.bin').then(r => r.arrayBuffer()), mats: fetch('a/mats.json').then(r => r.json()), path: fetch('a/path.json').then(r => r.json()),
  pichwai: tex(`pichwai${sfx}.webp`), back: tex('back.webp'), pine: tex('pine.webp', { wrap: R }), mandala: tex('mandala.webp'), curtain: tex('curtain.webp', { wrap: R }),
  ...Object.fromEntries([1, 2, 3, 4, 5, 6, 7, 8, 9].map(i => ['q' + i, tex(`q${i}.webp`, { wrap: MR })])),
  ...Object.fromEntries(LMS.map(n => ['lm_' + n, tex(`lm_${n}.webp`, { data: 1, nomip: 1 })])),
  clouds: tex(`clouds${sfx}.webp`, { flip: true }), skyline: tex(`skyline${sfx}.webp`, { flip: true }), wire: tex('wire.png', { wrap: R }),
  mor_body: tex('mor_body.webp'), mor_wing: tex('mor_wing.webp'), mor_train: tex('mor_train.webp')
}).catch(e => { lost(); $('#veil')?.remove(); throw e; });
T.clouds.wrapS = R;

// ---------- materials: Blender's evening light is in the light maps, reflections come from the room itself
const cache = new Map();
function material(name, group) {
  const key = name + group; if (cache.has(key)) return cache.get(key);
  const d = T.mats[name] ?? { col: [.8, .8, .8], rough: .6, metal: 0, coat: 0 }, tx = d.tex && T[d.tex.split('.')[0]], soft = group.startsWith('soft'), cloth = group === 'cloth', glass = name === 'acry';
  const m = new THREE.MeshStandardMaterial({ color: tx ? 0xffffff : new THREE.Color(...d.col), map: tx || null, metalness: d.metal, roughness: d.coat > .3 ? Math.min(d.rough, .16) : Math.max(.05, d.rough - d.coat * .3), side: cloth || ['plastic', 'blue', 'green'].includes(name) || group.startsWith('far') ? THREE.DoubleSide : THREE.FrontSide });
  if (glass) { m.transparent = true; m.opacity = .13; m.roughness = .04; m.depthWrite = false; }
  const n = d.noise ?? [0, 0, 0], orange = name === 'orange', plant = group === 'far_plant';
  m.onBeforeCompile = s => {
    s.uniforms.time = time; s.uniforms.envAt = envAt; s.uniforms.nz = { value: new THREE.Vector3(Math.min(n[0] * 1.6, 900), name === 'plastic' ? 0 : n[1], n[2]) }; if (!soft) s.uniforms.lmT = { value: T['lm_' + group] };
    s.vertexShader = `varying vec3 vWp;${soft ? 'attribute vec3 color;varying vec3 vLight;' : 'attribute vec2 uv1;varying vec2 vLuv;'}${G.sway}\n` + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      ${soft ? 'vLight=color*color*8.;' : 'vLuv=uv1;'}vWp=(modelMatrix*vec4(transformed,1.)).xyz;
      ${cloth ? `transformed=swayCloth(transformed,${(3.45 * S).toFixed(3)},${(2.3 * S).toFixed(3)},.105,${(-2.34 * S).toFixed(3)},${(-1.85 * S).toFixed(3)});` : ''}
      ${orange ? `transformed=swayCloth(transformed,${(2.78 * S).toFixed(3)},${(1.2 * S).toFixed(3)},.07,-9.,-8.);` : ''}
      ${plant ? `{float a=clamp((transformed.y-.72)*1.5,0.,1.);transformed.x+=a*(sin(time*1.1+transformed.y*3.)*.010+sin(time*2.7+transformed.x*40.)*.004);transformed.z+=a*sin(time*1.4+transformed.x*9.)*.008;}` : ''}`);
    s.fragmentShader = `varying vec3 vWp;uniform vec3 envAt,nz;${soft ? 'varying vec3 vLight;' : 'varying vec2 vLuv;uniform sampler2D lmT;'}${G.noise}${G.lm}${G.tile}\n` + s.fragmentShader
      .replace('#include <envmap_physical_pars_fragment>', G.envPars)
      .replace('#include <map_fragment>', `#include <map_fragment>
        ${name === 'tile' ? 'diffuseColor.rgb=tileCol(vWp).rgb;' : ''}
        ${name === 'paint' ? 'diffuseColor.rgb=max(vec3(0.),mix(vec3(dot(diffuseColor.rgb,vec3(.2126,.7152,.0722))),diffuseColor.rgb,1.06));' : ''}
        if(nz.z>0.){float v=fbm(vWp*2.2+3.);diffuseColor.rgb*=mix(1.-nz.z,1.+nz.z*.4,smoothstep(.3,.7,v));}
        {vec3 q=vWp*nz.x;float w=length(fwidth(q));if(nz.y>=.15)diffuseColor.rgb*=1.+(n3(q)-.5)*nz.y*.55*(1.-smoothstep(.5,1.6,w));}`)
      .replace('#include <lights_fragment_maps>', `
        vec3 lit=${soft ? 'vLight' : 'lmDecode(texture2D(lmT,vLuv).rgb)'};irradiance+=lit*PI;
        float occ=clamp(dot(lit,vec3(.3,.5,.2))*1.6+.06+metalnessFactor*.45,0.,1.);
        radiance+=getIBLRadiance(geometryViewDir,geometryNormal,material.roughness)*occ;`)
      .replace('#include <aomap_fragment>', name === 'paint' ? 'reflectedLight.indirectSpecular*=.35;' : '');
  };
  m.customProgramCacheKey = () => [name === 'tile' || name === 'paint' ? name : '', soft, cloth, orange, plant].join('|');
  cache.set(key, m); return m;
}
const room = T.room.scene;
room.traverse(o => {
  if (!o.isMesh) return; let g = o; while (g && !LMS.includes(g.name) && !g.name.startsWith('soft')) g = g.parent;
  const group = g?.name ?? 'near', name = o.material.name; o.frustumCulled = group !== 'cloth'; o.matrixAutoUpdate = false;
  if (name === 'mirror') { o.visible = false; return; }
  o.material = material(name, group); if (name === 'acry') o.renderOrder = 5;
});
room.updateMatrixWorld(true); scene.add(room);

// ---------- floor: polished tiles that mirror the room
const half = new THREE.Vector2(innerWidth, innerHeight).multiplyScalar(.6).floor();
const floorGeo = new THREE.PlaneGeometry(3.45 * S, 4.34 * S), floor = new Reflector(floorGeo, {
  textureWidth: half.x, textureHeight: half.y, multisample: 0, clipBias: 0, shader: {
    name: 'floor', uniforms: { color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null }, lmT: { value: T.lm_floor } },
    vertexShader: `uniform mat4 textureMatrix;varying vec4 r;varying vec3 w;varying vec2 u;void main(){u=vec2(uv.x,1.-uv.y);r=textureMatrix*vec4(position,1.);w=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `uniform sampler2D tDiffuse,lmT;varying vec4 r;varying vec3 w;varying vec2 u;${G.noise}${G.lm}${G.tile}
      void main(){vec4 t=tileCol(w);vec3 v=cameraPosition-w;float D=length(v),c=v.y/D;vec3 l=lmDecode(texture2D(lmT,u).rgb);
        vec2 q=r.xy/r.w+(vec2(n3(w*9.),n3(w*9.+5.))-.5)*.004;vec3 m=vec3(0.);float k=0.;
        for(int i=0;i<8;i++){float a=float(i)*2.4,b=sqrt((float(i)+.5)/8.);vec2 o=vec2(cos(a)*.6,sin(a)*1.5)*b*.0065;m+=min(textureLod(tDiffuse,q+o,1.2).rgb,vec3(7.));k+=1.;}
        float F=(.10+.90*pow(1.-c,5.))*(1.-.8*t.a);gl_FragColor=vec4(t.rgb*l*(1.-F)+m/k*F,1.);}` }
});
floor.rotation.x = -Math.PI / 2; floor.position.copy(V(-1.275, .97, 0)); floor.layers.set(1); scene.add(floor);
{ const t = floor.getRenderTarget().texture; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; }
// a mirror picture shows no second mirror: half the work
const plain = m => { const f = m.getReflectionCamera.bind(m); m.getReflectionCamera = c => { const k = f(c); k.layers.set(0); return k; }; }; plain(floor);
room.traverse(o => { if (o.isMesh && o.material.map === null && cache.get('tilefloor') === o.material) { o.position.y -= .004; o.updateMatrix(); o.updateMatrixWorld(true); } });
const mirror = new Reflector(new THREE.PlaneGeometry(.37 * S, 1.78 * S), { textureWidth: Math.floor(half.x * .7), textureHeight: Math.floor(half.y * .9), multisample: 4, shader: {
  name: 'mirror', uniforms: { color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null } },
  vertexShader: 'uniform mat4 textureMatrix;varying vec4 r;void main(){r=textureMatrix*vec4(position,1.);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
  fragmentShader: 'uniform sampler2D tDiffuse;varying vec4 r;void main(){gl_FragColor=vec4(texture2DProj(tDiffuse,r).rgb*vec3(.86,.89,.88),1.);}' } });
mirror.position.copy(V(-.0485, 2.545, 1.94)); mirror.rotation.y = -Math.PI / 2; mirror.layers.set(1); plain(mirror); scene.add(mirror);

// ---------- evening sky, drifting clouds, trees and roofs
const sky = new THREE.Mesh(new THREE.PlaneGeometry(110 * S, 60 * S), new THREE.ShaderMaterial({
  depthWrite: false, uniforms: { clouds: { value: T.clouds }, line: { value: T.skyline }, time }, vertexShader: `varying vec2 p;void main(){vec4 w=modelMatrix*vec4(position,1.);p=w.xy/${S};gl_Position=projectionMatrix*viewMatrix*w;}`,
  fragmentShader: `uniform sampler2D clouds,line;uniform float time;varying vec2 p;
    vec3 L(vec3 c){return pow(c,vec3(2.2));}
    void main(){float h=clamp((p.y-1.05)/36.,0.,1.);vec3 c=mix(vec3(1.,.80,.60),vec3(1.,.70,.60),smoothstep(0.,.07,h));c=mix(c,vec3(.985,.60,.62),smoothstep(.05,.18,h));c=mix(c,vec3(.93,.53,.69),smoothstep(.14,.36,h));c=mix(c,vec3(.76,.52,.75),smoothstep(.32,.62,h));c=mix(c,vec3(.60,.50,.77),smoothstep(.6,1.,h));
      c=L(c)*.95;vec2 s=(p-vec2(5.9,15.7))/vec2(16.,11.);c+=vec3(.55,.24,.10)*exp(-dot(s,s));
      vec2 u=vec2((p.x+45.)/75.,(p.y-1.05)/32.9);vec4 a=texture2D(clouds,vec2(u.x+time*.0011,u.y)),b=texture2D(clouds,vec2(u.x*1.45+.37+time*.0021,u.y*1.45+.02));
      float in1=step(0.,u.y)*(1.-smoothstep(.9,1.,u.y)),in2=smoothstep(0.,.05,u.y)*(1.-smoothstep(.55,.68,u.y));
      c=mix(c,L(b.rgb)*1.0,b.a*.55*in2);c=mix(c,L(a.rgb)*1.12,a.a*in1);
      vec4 t=texture2D(line,vec2((p.x+45.)/75.,(p.y+10.)/15.83));float below=step(p.y,-10.);c=mix(c,L(t.rgb)*.8,(p.y<5.8?t.a:0.));c=mix(c,vec3(.12,.09,.09),below);c=max(vec3(0.),mix(vec3(dot(c,vec3(.2126,.7152,.0722))),c,1.45))*1.75;gl_FragColor=vec4(c,1.);}`.replaceAll('L(a.rgb)', 'a.rgb').replaceAll('L(b.rgb)', 'b.rgb').replaceAll('L(t.rgb)', 't.rgb') }));
sky.position.copy(V(-7.5, 30, 14)); sky.renderOrder = -10; sky.frustumCulled = false; scene.add(sky);

// chicken wire in front of the balcony
{ const w = 2.57, h = 2.03, a = .028, cw = a * Math.sqrt(3), ch = 3 * a; T.wire.repeat.set(w / cw, h / ch); T.wire.anisotropy = aniso;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w * S, h * S), new THREE.MeshBasicMaterial({ map: T.wire, color: new THREE.Color(.42, .33, .30), transparent: true, depthWrite: false, side: THREE.DoubleSide })); m.position.copy(V(-1.265, 4.314, 2.015)); m.renderOrder = 3; scene.add(m); }

// ---------- peacocks crossing the sky
//             from             to           size  m/s  flaps/s start
const ROUTES = [[[-13, 11, 3.6], [6, 9.5, 4.9], 1.25, 1.45, 1.35, .30], [[-17, 16, 5.0], [8, 14.5, 7.2], 1.35, 1.6, 1.25, .62], [[8, 13, 4.2], [-15, 14.5, 5.6], 1.3, 1.5, 1.3, .15], [[-18, 21, 9.4], [9, 19, 8.6], 1.4, 1.8, 1.2, .85], [[9, 18, 7.6], [-19, 20, 10.2], 1.4, 1.7, 1.2, .5], [[-12, 9, 2.7], [4, 8.2, 3.6], 1.1, 1.35, 1.4, .92]];
const birds = ROUTES.slice(0, small ? 4 : 6).map(([a, b, size, v, fl, t0], i) => {
  const g = new THREE.Group(), flap = { value: 0 }, inner = T.mor.scene.clone(true); g.add(inner); a = V(...a); b = V(...b);
  inner.traverse(o => { if (!o.isMesh) return; const n = o.material.name, wing = o.name.includes('wing') || o.parent.name.includes('wing'), train = n === 'mor_train'; o.frustumCulled = false; o.renderOrder = 1;
    o.material = new THREE.MeshBasicMaterial({ map: T[n], side: THREE.DoubleSide, alphaTest: n === 'mor_body' ? 0 : .35, color: new THREE.Color(.92, .74, .66), alphaToCoverage: n !== 'mor_body' });
    o.material.onBeforeCompile = s => { s.uniforms.flap = flap; s.uniforms.time = time; s.vertexShader = 'uniform float flap,time;varying float vS;\n' + s.vertexShader.replace('#include <begin_vertex>', `vec3 transformed=position;vS=1.;
      ${wing ? `float ax=abs(position.x)-.045,q=ax/.76,an=.16+.66*sin(flap-q*.95)+.18*q*sin(flap-1.4);float s=sign(position.x);transformed.x=s*(.045+ax*cos(an));transformed.y+=ax*sin(an);vS=.86+.22*cos(flap-q);` : ''}
      ${train ? 'float q=clamp(position.z/1.7,0.,1.);transformed.y+=q*q*.09*sin(flap-q*3.4);transformed.x+=q*q*.07*sin(time*.9-q*2.);' : ''}`);
      s.fragmentShader = 'varying float vS;\n' + s.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.rgb*=vS;'); };
    o.material.customProgramCacheKey = () => 'mor' + wing + train; });
  g.scale.setScalar(size); g.lookAt(a.clone().sub(b)); scene.add(g); const L = a.distanceTo(b);
  return t => { const k = (t * v / L + t0) % 1, w = t * fl * 6.283 + i * 1.9; g.position.lerpVectors(a, b, k); g.position.y += Math.sin(w - 1.5) * .05 * size + Math.sin(k * 9 + i) * .25; flap.value = w; };
});

// ---------- reflections: the room seen from its middle
floor.visible = mirror.visible = false;
{ const ct = new THREE.WebGLCubeRenderTarget(512, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }), cc = new THREE.CubeCamera(.05, 60, ct); cc.position.copy(envAt.value); scene.add(cc);
  const pm = new THREE.PMREMGenerator(renderer), first = pm.fromScene(new THREE.Scene()); scene.environment = first.texture; cc.update(renderer, scene); scene.environment = pm.fromCubemap(ct.texture).texture; cc.update(renderer, scene); const e = pm.fromCubemap(ct.texture); scene.environment.dispose?.(); scene.environment = e.texture; scene.remove(cc); ct.dispose(); }
floor.visible = mirror.visible = true; renderer.setRenderTarget(null);

// ---------- picture: scene -> Blender's film look
const fsG = new THREE.BufferGeometry(); fsG.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
const fsS = new THREE.Scene(), fsC = new THREE.Camera(), fsM = new THREE.Mesh(fsG); fsM.frustumCulled = false; fsS.add(fsM);
const pass = (u, f) => new THREE.ShaderMaterial({ uniforms: u, depthTest: false, depthWrite: false, vertexShader: 'varying vec2 v;void main(){v=position.xy*.5+.5;gl_Position=vec4(position.xy,0.,1.);}', fragmentShader: 'varying vec2 v;' + f });
const draw = (m, t) => { fsM.material = m; renderer.setRenderTarget(t); renderer.render(fsS, fsC); };
const main = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 });
const look3 = new THREE.Data3DTexture(new Uint16Array(T.look), 33, 33, 33); look3.format = THREE.RGBAFormat; look3.type = THREE.HalfFloatType; look3.minFilter = look3.magFilter = THREE.LinearFilter; look3.unpackAlignment = 1; look3.needsUpdate = true;
const film = pass({ t: { value: main.texture }, look: { value: look3 } }, `uniform sampler2D t;uniform highp sampler3D look;
  void main(){vec3 c=clamp((log2(max(texture2D(t,v).rgb,vec3(1e-6)))+10.)/16.,0.,1.);c=texture(look,c*(32./33.)+.5/33.).rgb;
    float n=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));gl_FragColor=vec4(c+(n-.5)/255.,1.);}`);

// sharpness adapts to the machine: up to 3840 pixels wide while the picture stays fluid
let scale = small ? Math.min(devicePixelRatio, 2) : Math.min(2, Math.max(devicePixelRatio, 1.5)), top = 0;
const fixed = Q.get('px') && +Q.get('px');
function size() {
  const w = innerWidth, h = innerHeight; top = Math.min(small ? 2.5 : Math.max(2, devicePixelRatio), 3840 / w, 2400 / h); const k = fixed || Math.min(scale, top), W = Math.round(w * k), H = Math.round(h * k);
  renderer.setPixelRatio(1); renderer.setSize(W, H, false); main.samples = W * H > 4e6 ? 2 : 4; main.setSize(W, H);
  cam.aspect = w / h; floor.getRenderTarget().setSize(Math.round(Math.min(W * .5, 1280)), Math.round(Math.min(H * .5, 1280)));
}
addEventListener('resize', size); size();

// ---------- scrolling moves the camera
const P = T.path, NP = P.length - 1, state = { f: 0 }, bar = $('#bar i');
const at = f => { f = Math.min(Math.max(f, 0), NP); const i = Math.min(Math.floor(f), NP - 1), t = f - i, a = P[Math.max(i - 1, 0)], b = P[i], c = P[i + 1], d = P[Math.min(i + 2, NP)]; return b.map((_, k) => b[k] + .5 * t * (c[k] - a[k] + t * (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k] + t * (3 * (b[k] - c[k]) + d[k] - a[k])))); };
new LocomotiveScroll({ lenisOptions: { lerp: calm ? 1 : .075, wheelMultiplier: .9, smoothWheel: !calm }, scrollCallback: () => ScrollTrigger.update() });
gsap.to(state, { f: NP, ease: 'none', scrollTrigger: { trigger: '#track', start: 'top top', end: 'bottom bottom', scrub: true, onUpdate: s => { gsap.set(bar, { scaleX: s.progress }); if (s.progress > .004) hint(false); } } });
// "Scroll karo": shown as soon as the room opens, until the visitor scrolls. The camera takes a short step forward and back, to show that the room moves
const peek = { f: 0 }; let step, seen = false;
function hint(v) {
  if (v) { if (state.f > .5) return; gsap.to('#cue', { autoAlpha: 1, y: 0, duration: .5, ease: 'power2.out' }); if (!calm) step = gsap.timeline({ delay: .5, repeat: 1, repeatDelay: 3 }).to(peek, { f: 17, duration: 1.1, ease: 'sine.inOut' }).to(peek, { f: 0, duration: 1.1, ease: 'sine.inOut' }); }
  else if (!seen) { seen = true; step?.kill(); gsap.to(peek, { f: 0, duration: .8, ease: 'sine.out' }); gsap.to('#cue', { autoAlpha: 0, y: 14, duration: .5, overwrite: true }); }
}
const mouse = { x: 0, y: 0 }; if (!calm) addEventListener('pointermove', e => { if (e.pointerType === 'mouse') gsap.to(mouse, { x: e.clientX / innerWidth - .5, y: e.clientY / innerHeight - .5, duration: 1.4, ease: 'power2.out' }); });

const look = new THREE.Vector3(), side = new THREE.Vector3(); let shown = 0, ms = 16, last = 0, wait = 90, freeze = Q.get('t');
function render(t) {
  time.value = freeze ? +freeze : calm ? 0 : t; birds.forEach(b => b(calm ? 5 : time.value + 20)); const goal = Math.min(state.f + peek.f, NP); shown += (goal - shown) * (calm ? 1 : .3);
  const p = at(shown), a = cam.aspect; cam.position.copy(V(p[0], p[1], p[2])); look.copy(V(p[3], p[4], p[5])); side.subVectors(look, cam.position); const D = side.length();
  cam.up.set(0, 1, 0); cam.lookAt(look); cam.translateX(mouse.x * .035 * Math.min(D, 1)); cam.translateY(-mouse.y * .025 * Math.min(D, 1)); cam.lookAt(look);
  const vf = 450 / p[6] * (a > 16 / 9 ? 16 / 9 / a : a < 1 ? 1.16 : 1); cam.fov = Math.atan(vf) * 360 / Math.PI; cam.updateProjectionMatrix(); cam.updateMatrixWorld();
  renderer.info.reset(); renderer.setRenderTarget(main); renderer.render(scene, cam);
  draw(film, null);
}
let ceil = 9, moved = 0, slow = 0; gsap.ticker.lagSmoothing(0);
render(0); renderer.getContext().finish?.(); audio.entered.then(intro);
gsap.ticker.add(t => {
  if (Math.abs(state.f + peek.f - shown) > .01) moved = t; render(t); const d = Math.min((t - last) * 1000, 100); last = t; ms += (d - ms) * .04;
  if (fixed || --wait > 0 || document.hidden) return;
  if (ms > 18.3 && scale > (small ? 1.5 : 1.2)) { scale = Math.max(small ? 1.5 : 1.2, Math.min(scale, top) * .9); size(); wait = 100; ms = 16.7; ceil = scale; slow = t; }
  else if (ceil < 9 && t - slow > 20 && t - moved > 2.5) { ceil = Math.min(9, ceil * 1.12); slow = t; }      // a short load elsewhere must not leave the picture soft
  else if (ms < 17.2 && t - moved > 2.5 && scale < Math.min(top, ceil)) { scale = Math.min(top, ceil, scale * 1.12); size(); wait = 150; }
});
function intro() {
  gsap.to('#veil', { opacity: 0, duration: calm ? .3 : 2.6, ease: 'power2.inOut', onComplete: () => $('#veil').remove() });
  hint(true);
}
window.__room = { state, ready: true, scene, renderer, get shown() { return shown; }, get ms() { return ms; }, get px() { return [main.width, main.height, main.samples]; }, get info() { return { ...renderer.info.render, ...renderer.info.memory }; }, get audio() { return audio.state; } };
