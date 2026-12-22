/* Obra 3D de «Así se hace tu capítulo» (Vida de Contratistas).
 * Una grúa torre levanta cuatro pisos, uno por paso. Fuente de js/podcast-obra3d.js:
 * se empaqueta con esbuild + three (ver el encabezado del archivo publicado). */
import { Scene, PerspectiveCamera, WebGLRenderer, Color, Fog, HemisphereLight, DirectionalLight, PointLight, Group, Mesh, InstancedMesh,
  BoxGeometry, CylinderGeometry, SphereGeometry, PlaneGeometry, MeshStandardMaterial, MeshBasicMaterial, CanvasTexture, TextureLoader, Object3D,
  Vector3, ACESFilmicToneMapping, SRGBColorSpace, DoubleSide, PCFShadowMap } from 'three';

const FONDO = 0x17130f, NARANJO = 0xfc6902, AMARILLO = 0xf2b01e;
const caja = new BoxGeometry(1, 1, 1);
const suave = (x) => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x); };
const tramo = (x, a, b) => suave((x - a) / (b - a));
const mezcla = (a, b, t) => a + (b - a) * t;

export function montar(lienzo, { logo, movil }) {
  const r = new WebGLRenderer({ canvas: lienzo, antialias: true, powerPreference: 'high-performance' });
  r.toneMapping = ACESFilmicToneMapping; r.toneMappingExposure = 1.15; r.outputColorSpace = SRGBColorSpace;
  r.shadowMap.enabled = !movil; r.shadowMap.type = PCFShadowMap;
  const esc = new Scene(); esc.background = new Color(FONDO); esc.fog = new Fog(FONDO, 30, 78);
  const cam = new PerspectiveCamera(34, 1, 0.1, 200);

  const m = (color, o) => new MeshStandardMaterial(Object.assign({ color, roughness: 0.78, metalness: 0.05 }, o));
  const HORMIGON = m(0xb9b2a6), HORMIGON2 = m(0x8d867b), ACERO = m(AMARILLO, { roughness: 0.5, metalness: 0.25 }), OSCURO = m(0x24201c), MADERA = m(0x9a5a2c),
    LUZ = new MeshBasicMaterial({ color: 0xffb066 }), NAR = new MeshBasicMaterial({ color: NARANJO }), VIDRIO = new MeshBasicMaterial({ color: 0xffc98a, transparent: true, opacity: 0.16, side: DoubleSide, depthWrite: false });
  const bloque = (g, mat, x, y, z, w, h, d) => { const k = new Mesh(caja, mat); k.position.set(x, y, z); k.scale.set(w, h, d); k.castShadow = k.receiveShadow = !movil; g.add(k); return k; };

  // Luces: noche de faena, con foco cálido desde arriba y el naranjo del set adentro.
  esc.add(new HemisphereLight(0x9fb2d0, 0x3a2412, 1.25));
  const foco = new DirectionalLight(0xffd9ac, 2.6); foco.position.set(9, 18, 12); foco.castShadow = !movil;
  Object.assign(foco.shadow.camera, { left: -14, right: 14, top: 16, bottom: -6 }); foco.shadow.mapSize.set(1024, 1024); foco.shadow.bias = -0.0008; foco.shadow.normalBias = 0.04; esc.add(foco);
  const contra = new DirectionalLight(0xff8a3c, 0.75); contra.position.set(-12, 6, -10); esc.add(contra);

  // Terreno y ciudad de fondo.
  const suelo = new Mesh(new PlaneGeometry(200, 200), m(0x1f1b18, { roughness: 1 })); suelo.rotation.x = -Math.PI / 2; suelo.receiveShadow = true; esc.add(suelo);
  bloque(esc, HORMIGON2, 0, 0.08, 0, 8.4, 0.16, 6.4);
  const ventanas = (() => {
    const c = document.createElement('canvas'); c.width = 64; c.height = 128; const x = c.getContext('2d');
    x.fillStyle = '#1d1a18'; x.fillRect(0, 0, 64, 128);
    for (let i = 0; i < 7; i++) for (let j = 0; j < 15; j++) { const a = (i * 37 + j * 91 + i * j * 13) % 11; x.fillStyle = a < 2 ? '#ffb45e' : a < 4 ? '#6b4a2a' : '#262220'; x.fillRect(4 + i * 8.4, 5 + j * 8.2, 4.6, 4.4); }
    const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; return t;
  })();
  const N = 46, ciudad = new InstancedMesh(caja, new MeshStandardMaterial({ map: ventanas, emissive: 0xffffff, emissiveMap: ventanas, emissiveIntensity: 0.55, roughness: 1 }), N), o = new Object3D();
  for (let i = 0; i < N; i++) {
    const a = -3.6 + (i / N) * 3.1, d = 27 + ((i * 7) % 5) * 5, h = 5 + ((i * 53) % 13);
    o.position.set(Math.cos(a) * d, h / 2, Math.sin(a) * d); o.scale.set(3 + (i % 3), h, 3 + ((i * 5) % 3)); o.rotation.y = -a; o.updateMatrix(); ciudad.setMatrixAt(i, o.matrix);
  }
  esc.add(ciudad);

  // --- Celosía: barras finas en una sola malla instanciada ---
  function celosia(largo, ancho, paso) {
    const L = [], e = ancho / 2, n = Math.round(largo / paso);
    [[-e, -e], [e, -e], [-e, e], [e, e]].forEach(([x, z]) => L.push([[x, 0, z], [x, largo, z]]));
    for (let i = 0; i < n; i++) {
      const y = i * paso, s = i % 2 ? 1 : -1;
      [[[-e * s, -e], [e * s, -e]], [[-e * s, e], [e * s, e]], [[-e, -e * s], [-e, e * s]], [[e, -e * s], [e, e * s]]].forEach(([p, q]) => L.push([[p[0], y, p[1]], [q[0], y + paso, q[1]]]));
      L.push([[-e, y, -e], [e, y, -e]], [[-e, y, e], [e, y, e]], [[-e, y, -e], [-e, y, e]], [[e, y, -e], [e, y, e]]);
    }
    const g = new InstancedMesh(caja, ACERO, L.length), a = new Vector3(), b = new Vector3(), arriba = new Vector3(0, 1, 0);
    L.forEach(([p, q], i) => { a.set(...p); b.set(...q); const k = i < 4 ? 0.11 : 0.055; o.position.copy(a).add(b).multiplyScalar(0.5); o.scale.set(k, a.distanceTo(b), k); o.quaternion.setFromUnitVectors(arriba, b.sub(a).normalize()); o.updateMatrix(); g.setMatrixAt(i, o.matrix); });
    o.quaternion.identity(); g.castShadow = !movil; return g;
  }

  // --- Grúa torre ---
  const C = new Vector3(-6.2, 0, -3.4), ALTO = 14.2, grua = new Group(), giro = new Group();
  grua.position.copy(C); esc.add(grua); bloque(grua, HORMIGON2, 0, 0.35, 0, 2.6, 0.7, 2.6); grua.add(celosia(ALTO, 0.95, 0.95));
  giro.position.y = ALTO; grua.add(giro);
  bloque(giro, ACERO, 0, 0.2, 0, 1.3, 0.4, 1.3); bloque(giro, OSCURO, 0.95, -0.1, 0.75, 1, 1.25, 0.9); bloque(giro, LUZ, 1.46, 0.05, 0.75, 0.03, 0.62, 0.7);
  const pluma = celosia(15, 0.7, 0.9); pluma.rotation.z = -Math.PI / 2; pluma.position.y = 0.75; giro.add(pluma);
  const contrapluma = celosia(5, 0.7, 0.9); contrapluma.rotation.z = Math.PI / 2; contrapluma.position.y = 0.75; giro.add(contrapluma);
  bloque(giro, HORMIGON2, -4.4, 0.1, 0, 1.2, 1.5, 0.9);
  const cuspide = celosia(3, 0.5, 0.75); cuspide.position.y = 1; giro.add(cuspide);
  const tirante = (x) => { const L = Math.hypot(x, 2.9), k = bloque(giro, OSCURO, x / 2, 2.5, 0, L, 0.05, 0.05); k.rotation.z = Math.atan2(-2.9, Math.abs(x)) * Math.sign(x); }; tirante(10.5); tirante(-4.4);
  const baliza = new Mesh(new SphereGeometry(0.14, 12, 8), new MeshBasicMaterial({ color: 0xff3b1f })); baliza.position.y = 4.15; giro.add(baliza);
  // Bandera chilena en la cúspide, como en el logo.
  const bandera = new Group(); bandera.position.set(0, 4.2, 0); giro.add(bandera);
  bloque(bandera, OSCURO, 0, 0.65, 0, 0.05, 1.3, 0.05); const pl = (c, x, y, w, h) => bloque(bandera, new MeshBasicMaterial({ color: c }), x, y, 0, w, h, 0.03);
  pl(0xffffff, 0.85, 1.1, 1.0, 0.36); pl(0x1c3f94, 0.2, 1.1, 0.34, 0.36); pl(0xd52b1e, 0.69, 0.74, 1.32, 0.36);
  const carro = bloque(giro, OSCURO, 6, 0.25, 0, 0.8, 0.25, 0.8), cable = bloque(esc, OSCURO, 0, 0, 0, 0.05, 1, 0.05), gancho = new Group(); esc.add(gancho);
  bloque(gancho, ACERO, 0, 0.25, 0, 0.42, 0.5, 0.3);
  const estrobos = [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(() => bloque(esc, OSCURO, 0, 0, 0, 0.035, 1, 0.035));

  // --- Pisos: losa, pilares y lo que pasa en cada paso ---
  const W = 6.6, D = 4.6, H = 2.15, luces = [];
  function piso(i) {
    const g = new Group();
    bloque(g, HORMIGON, 0, 0.11, 0, W, 0.22, D); bloque(g, HORMIGON2, 0, 1.15, -D / 2 + 0.1, W - 0.3, H - 0.3, 0.12);
    [-1, 1].forEach((x) => [-1, 1].forEach((z) => bloque(g, HORMIGON, x * (W / 2 - 0.2), H / 2 + 0.1, z * (D / 2 - 0.2), 0.3, H - 0.2, 0.3)));
    bloque(g, NAR, 0, 0.11, D / 2 + 0.012, W, 0.05, 0.02); // canto naranjo de la losa
    bloque(g, LUZ, 0, H - 0.05, 0, 3.4, 0.05, 0.12);
    const vid = new Mesh(new PlaneGeometry(W - 0.6, H - 0.3), VIDRIO); vid.position.set(0, H / 2 + 0.1, -D / 2 + 0.2); g.add(vid);
    const l = new PointLight(i === 2 ? NARANJO : 0xffa65c, 0, 9, 1.6); l.position.set(0, 1.6, 0.8); g.add(l); luces.push(l);
    return g;
  }
  const persona = (g, x, z, polera, casco) => {
    const c = new Mesh(new CylinderGeometry(0.2, 0.28, 0.75, 14), m(polera)); c.position.set(x, 0.85, z); g.add(c);
    const k = new Mesh(new SphereGeometry(0.17, 16, 12), m(0xc98d63)); k.position.set(x, 1.4, z); g.add(k);
    const s = new Mesh(new SphereGeometry(0.2, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), m(casco || 0x1b1512)); s.position.set(x, 1.43, z); g.add(s);
  };
  const microfono = (g, x, z) => { bloque(g, OSCURO, x, 1.02, z, 0.05, 0.4, 0.05); const c = new Mesh(new CylinderGeometry(0.09, 0.09, 0.32, 12), m(0x111111)); c.rotation.z = 1.1; c.position.set(x, 1.26, z); g.add(c); };
  const P = [0, 1, 2, 3].map(piso), ondas = [];
  // 1. Tu voz: barras que suben y bajan, y una persona con casco.
  for (let k = 0; k < 15; k++) ondas.push(bloque(P[0], NAR, -0.9 + k * 0.24, 1.1, -0.6, 0.13, 0.5, 0.13));
  persona(P[0], -2.2, 0.6, 0xf28a1c, 0xf4f1ea);
  // 2. La fecha: un calendario con el día marcado y un escritorio.
  for (let a = 0; a < 7; a++) for (let b = 0; b < 4; b++) bloque(P[1], a === 4 && b === 2 ? NAR : HORMIGON, -0.3 + a * 0.42, 1.72 - b * 0.36, -D / 2 + 0.24, 0.35, 0.29, 0.06);
  bloque(P[1], MADERA, -2, 0.75, 0.3, 1.5, 0.08, 0.8); bloque(P[1], OSCURO, -2, 0.48, 0.3, 1.2, 0.5, 0.5); persona(P[1], -2, -0.55, 0x2f5f8f);
  // 3. El set: mesa, dos micrófonos, Felipe y el invitado, y la pantalla con el logo.
  bloque(P[2], MADERA, 0, 0.86, 0.45, 2.9, 0.1, 1.1); bloque(P[2], OSCURO, 0, 0.5, 0.45, 2.2, 0.65, 0.5);
  persona(P[2], -1.95, 0.45, 0x3f6db0, 0xf4f1ea); persona(P[2], 1.95, 0.45, 0x15130f); microfono(P[2], -1, 0.45); microfono(P[2], 1, 0.45);
  bloque(P[2], OSCURO, -0.9, 1.35, -D / 2 + 0.24, 2.9, 1.5, 0.1);
  new TextureLoader().load(logo, (t) => { t.colorSpace = SRGBColorSpace; const k = new Mesh(new PlaneGeometry(1.42, 1.42), new MeshBasicMaterial({ map: t, transparent: true })); k.position.set(-0.9, 1.35, -D / 2 + 0.31); P[2].add(k); sucio = true; });
  // 4. Se publica: letrero de reproducción en la azotea.
  bloque(P[3], OSCURO, 0, H + 1.25, -0.6, 4.4, 2.2, 0.25); const marco = bloque(P[3], NAR, 0, H + 1.25, -0.47, 4.05, 1.86, 0.03);
  const tri = new Mesh(new CylinderGeometry(0.62, 0.62, 0.06, 3), new MeshBasicMaterial({ color: 0xffffff })); tri.rotation.set(Math.PI / 2, Math.PI / 2, 0); tri.position.set(0.08, H + 1.25, -0.41); P[3].add(tri);
  [-1.6, 1.6].forEach((x) => bloque(P[3], ACERO, x, H + 0.1, -0.6, 0.12, 0.5, 0.12)); bloque(P[3], HORMIGON, 0, H + 0.06, 0, W, 0.18, D);
  persona(P[3], -1.4, 0.5, 0xf28a1c, 0xf2b01e); persona(P[3], 0, 0.7, 0x3f6db0, 0xf4f1ea); persona(P[3], 1.4, 0.5, 0x5c7a3a, 0xf4f1ea);
  P.forEach((g) => esc.add(g));

  // Acopio a la derecha → la pluma levanta, gira y baja sobre el edificio.
  const polar = (x, z) => ({ a: Math.atan2(z - C.z, x - C.x), d: Math.hypot(x - C.x, z - C.z) }), A0 = polar(4.8, 6.2), A1 = polar(0, 0), v = new Vector3(), w = new Vector3();
  let meta = 0, act = 0, sucio = true, vivo = false, id = 0, antes = 0;

  function colocar(p) {
    const i = Math.min(3, Math.floor(p)), t = Math.min(1, p - i);
    P.forEach((g, k) => { g.visible = k < i || k === i; if (k < i) g.position.set(0, 0.16 + k * H, 0); luces[k].intensity = k < i ? 9 : 0; });
    const sube = tramo(t, 0.02, 0.36), gira = tramo(t, 0.26, 0.68), baja = tramo(t, 0.66, 0.95), suelta = tramo(t, 0.955, 1), final = 0.16 + i * H;
    const ang = mezcla(A0.a, A1.a, gira), d = mezcla(A0.d, A1.d, gira), alto = Math.max(final + 1.6, 4.4);
    const y = baja > 0 ? mezcla(alto, final, baja) : mezcla(0.05, alto, sube);
    P[i].position.set(C.x + Math.cos(ang) * d, y, C.z + Math.sin(ang) * d); luces[i].intensity = 9 * tramo(t, 0.86, 1);
    giro.rotation.y = -ang; carro.position.x = d;
    const cima = y + (i === 3 ? H + 2.6 : H + 0.05), gy = Math.min(ALTO - 0.5, cima + 1.15 + suelta * 1.2);
    gancho.position.set(P[i].position.x, gy, P[i].position.z);
    const tope = ALTO + 0.2; cable.position.set(gancho.position.x, (tope + gy + 0.4) / 2, gancho.position.z); cable.scale.y = Math.max(0.01, tope - gy - 0.4);
    estrobos.forEach((s, k) => {
      s.visible = suelta < 0.5; const q = [[-1, -1], [1, -1], [-1, 1], [1, 1]][k], ax = i === 3 ? 2 : W / 2 - 0.3, az = i === 3 ? 0.1 : D / 2 - 0.3, dz = i === 3 ? -0.6 : 0;
      v.copy(gancho.position); w.set(P[i].position.x + q[0] * ax, cima, P[i].position.z + q[1] * az + dz); s.position.copy(v).add(w).multiplyScalar(0.5); s.scale.y = v.distanceTo(w); s.quaternion.setFromUnitVectors(Object3D.DEFAULT_UP, w.sub(v).normalize());
    });
  }
  function camara(p, tiempo) {
    const ancho = cam.aspect > 1, k = p / 4, fin = tramo(k, 0.94, 1), a = mezcla(0.42, 0.72, k) + Math.sin(tiempo / 5200) * 0.018, dist = (ancho ? mezcla(25, 23, k) : mezcla(33, 32, k)) + fin * 9; // al terminar se aleja y se ve la grúa con su bandera
    const mira = mezcla(4.6, 6.2, k) + fin * 2.6;
    cam.position.set(Math.sin(a) * dist, mezcla(5.4, 8.4, k), Math.cos(a) * dist);
    cam.lookAt(ancho ? -0.5 : -0.4, mira, 0);
    // En pantallas anchas la obra va a la derecha del texto; en el celular, arriba.
    const an = lienzo.clientWidth, al = lienzo.clientHeight;
    if (ancho) cam.setViewOffset(an, al, -an * 0.17, 0, an, al); else cam.setViewOffset(an, al, 0, al * 0.13, an, al);
  }
  function medir() {
    const an = lienzo.clientWidth, al = lienzo.clientHeight; if (!an || !al) return;
    r.setPixelRatio(Math.min(devicePixelRatio || 1, 2)); r.setSize(an, al, false); cam.aspect = an / al; cam.updateProjectionMatrix(); sucio = true;
  }
  function pinta(tiempo) {
    const dt = Math.min(120, Math.max(8, tiempo - antes)); antes = tiempo; act += (meta - act) * (1 - Math.exp(-dt / 110)); if (Math.abs(meta - act) < 0.0005) act = meta;
    colocar(act); camara(act, tiempo);
    ondas.forEach((k, i) => { const h = 0.25 + Math.abs(Math.sin(tiempo / 260 + i * 0.9) * Math.cos(tiempo / 410 + i * 0.5)) * 1.05; k.scale.y = h; k.position.y = 1.1; });
    baliza.visible = tiempo % 1600 < 900;
    r.render(esc, cam); sucio = false;
  }
  const ciclo = (t) => { if (!vivo) return; pinta(t); id = requestAnimationFrame(ciclo); };
  medir(); addEventListener('resize', medir);
  return {
    avance(p) { meta = Math.min(3.9999, Math.max(0, p)); },
    fijar(p) { meta = act = Math.min(3.9999, p); medir(); pinta(400); },
    ver(si) { if (si === vivo) return; vivo = si; cancelAnimationFrame(id); if (si) { medir(); id = requestAnimationFrame(ciclo); } }
  };
}
